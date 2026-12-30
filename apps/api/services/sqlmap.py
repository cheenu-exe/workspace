import asyncio
import ipaddress
import os
import shutil
import socket
import tempfile
import time
import uuid
from datetime import UTC, datetime
from urllib.parse import parse_qsl, urlsplit

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator

router = APIRouter(prefix="/api/tools/sqlmap", tags=["sqlmap"])
JOBS: dict[str, dict] = {}
LOCK = asyncio.Semaphore(1)
MAX_OUTPUT = 1_000_000
PREFLIGHT_TIMEOUT = 8.0
MAX_PREVIEW_ROWS = 50
BLOCKED_HOSTS = {"localhost", "metadata", "metadata.google.internal", "instance-data"}
BLOCKED_SUFFIXES = (".localhost", ".local", ".internal")
TECHNIQUES = {"B", "E", "U", "S", "T", "Q"}


class SqlmapRequest(BaseModel):
    target: str = Field(min_length=12, max_length=2048)
    timeout: int = Field(default=120, ge=30, le=300)
    level: int = Field(default=1, ge=1, le=5)
    risk: int = Field(default=1, ge=1, le=3)
    techniques: str = Field(default="BEUSTQ", min_length=1, max_length=6)
    enumeration: str = Field(default="detect", pattern="^(detect|dbs|tables|columns|preview)$")
    database: str | None = Field(default=None, max_length=128)
    table: str | None = Field(default=None, max_length=128)
    preview_rows: int = Field(default=20, ge=1, le=MAX_PREVIEW_ROWS)
    authorized: bool = False

    @model_validator(mode="after")
    def validate_scope(self):
        if not self.authorized:
            raise ValueError("Confirm that you are authorized to test this target.")
        if (
            len(set(self.techniques)) != len(self.techniques)
            or not set(self.techniques) <= TECHNIQUES
        ):
            raise ValueError("Techniques may contain only unique B, E, U, S, T and Q values.")
        if self.enumeration in {"tables", "columns", "preview"} and not self.database:
            raise ValueError("A database name is required for this enumeration stage.")
        if self.enumeration in {"columns", "preview"} and not self.table:
            raise ValueError("A table name is required for this enumeration stage.")
        return self


class TargetUnreachableError(Exception):
    pass


def validate_target(value: str) -> str:
    raw = value.strip()
    try:
        parsed = urlsplit(raw)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            raise ValueError
        if parsed.username or parsed.password or parsed.fragment or not parsed.query:
            raise ValueError
        if not parse_qsl(parsed.query, keep_blank_values=True):
            raise ValueError
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError:
        raise HTTPException(
            400,
            "Enter an HTTP(S) URL with a query parameter and no credentials or fragment.",
        ) from None

    host = parsed.hostname.rstrip(".").lower()
    if host in BLOCKED_HOSTS or host.endswith(BLOCKED_SUFFIXES):
        raise HTTPException(403, "Local and metadata targets are blocked in hosted mode.")
    try:
        answers = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        addresses = {ipaddress.ip_address(item[4][0]) for item in answers}
    except (socket.gaierror, ValueError):
        raise HTTPException(400, "Target hostname did not resolve to a valid IP.") from None
    if not addresses or any(not address.is_global for address in addresses):
        raise HTTPException(
            403, "Private, local, reserved and link-local targets require a private agent."
        )
    blocked = {
        item.strip().lower()
        for item in os.getenv("SQLMAP_BLOCKED_HOSTS", "").split(",")
        if item.strip()
    }
    if host in blocked:
        raise HTTPException(403, "Target is blocked by the SQLmap host blocklist.")
    return raw


def preflight_target(target: str) -> dict:
    started = time.monotonic()
    try:
        response = httpx.get(
            target,
            timeout=PREFLIGHT_TIMEOUT,
            follow_redirects=False,
            headers={"User-Agent": "Workspace-SQLmap-Preflight/1.0"},
        )
    except httpx.TimeoutException as exc:
        raise TargetUnreachableError(
            f"Target connection timed out during the {PREFLIGHT_TIMEOUT:g}s preflight."
        ) from exc
    except httpx.RequestError as exc:
        raise TargetUnreachableError(
            "Target could not be reached from the scanner during preflight."
        ) from exc
    return {
        "http_status": response.status_code,
        "latency_ms": round((time.monotonic() - started) * 1000),
        "redirect_followed": False,
    }


def build_command(binary: str, target: str, output_dir: str, request: SqlmapRequest) -> list[str]:
    command = [
        binary,
        "-u",
        target,
        f"--output-dir={output_dir}",
        "--batch",
        "--smart",
        f"--risk={request.risk}",
        f"--level={request.level}",
        "--threads=1",
        "--timeout=20",
        "--retries=2",
        f"--technique={request.techniques}",
        "--flush-session",
        "--disable-coloring",
    ]
    if request.enumeration == "dbs":
        command.append("--dbs")
    elif request.enumeration == "tables":
        command.extend(["-D", request.database, "--tables"])
    elif request.enumeration == "columns":
        command.extend(["-D", request.database, "-T", request.table, "--columns"])
    elif request.enumeration == "preview":
        command.extend(
            [
                "-D",
                request.database,
                "-T",
                request.table,
                "--dump",
                "--start=1",
                f"--stop={request.preview_rows}",
            ]
        )
    return command


def parse_output(output: str) -> list[dict]:
    findings = []
    for line in output.splitlines():
        clean = line.strip()
        lowered = clean.lower()
        if not clean:
            continue
        if (
            "is vulnerable" in lowered
            or "appears to be" in lowered
            or ("parameter:" in lowered and "injectable" in lowered)
        ):
            findings.append({"severity": "high", "title": clean[:600]})
        elif any(
            marker in lowered
            for marker in (
                "available databases",
                "fetching tables",
                "fetching columns",
                "dumping table",
            )
        ):
            findings.append({"severity": "info", "title": clean[:600]})
        elif "testing " in lowered and ("parameter" in lowered or "payload" in lowered):
            findings.append({"severity": "info", "title": clean[:600]})
    unique, seen = [], set()
    for item in findings:
        if item["title"] not in seen:
            seen.add(item["title"])
            unique.append(item)
    return unique[:250]


async def run_scan(job_id: str, request: SqlmapRequest, target: str):
    job = JOBS[job_id]
    async with LOCK:
        job["status"] = "running"
        job["started_at"] = datetime.now(UTC).isoformat()
        binary = shutil.which("sqlmap")
        if not binary:
            job.update(
                status="failed",
                error="SQLmap executable is not installed.",
                finished_at=datetime.now(UTC).isoformat(),
            )
            return
        try:
            job["preflight"] = await asyncio.to_thread(preflight_target, target)
        except TargetUnreachableError as exc:
            message = str(exc)
            job.update(
                status="failed",
                error=message,
                output=f"[PREFLIGHT] {message}\\nSQLmap was not started.",
                finished_at=datetime.now(UTC).isoformat(),
            )
            return

        output_dir = tempfile.mkdtemp(prefix=f"sqlmap-{job_id}-", dir="/tmp")
        command = build_command(binary, target, output_dir, request)
        try:
            process = await asyncio.create_subprocess_exec(
                *command,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                cwd="/tmp",
            )
            raw, _ = await asyncio.wait_for(process.communicate(), timeout=request.timeout)
            output = raw[:MAX_OUTPUT].decode("utf-8", errors="replace")
            findings = parse_output(output)
            job.update(
                status="completed" if process.returncode == 0 else "failed",
                output=output,
                findings=findings,
                vulnerable=any(x["severity"] == "high" for x in findings),
                exit_code=process.returncode,
                finished_at=datetime.now(UTC).isoformat(),
            )
            if process.returncode != 0:
                job["error"] = "SQLmap exited with a non-zero status. Review scanner output."
        except TimeoutError:
            try:
                process.kill()
                await process.wait()
            except Exception:
                pass
            job.update(
                status="timed_out",
                error="Scan exceeded its execution timeout.",
                finished_at=datetime.now(UTC).isoformat(),
            )
        except Exception as exc:
            job.update(
                status="failed",
                error=f"Scan failed: {type(exc).__name__}",
                finished_at=datetime.now(UTC).isoformat(),
            )


@router.post("/scans", status_code=202)
async def create_scan(request: SqlmapRequest):
    target = validate_target(request.target)
    active = sum(job["status"] in {"queued", "running"} for job in JOBS.values())
    if active >= 1:
        raise HTTPException(429, "SQLmap is limited to one active scan.")
    job_id = str(uuid.uuid4())
    profile = {
        "level": request.level,
        "risk": request.risk,
        "techniques": request.techniques,
        "enumeration": request.enumeration,
        "database": request.database,
        "table": request.table,
        "preview_rows": request.preview_rows if request.enumeration == "preview" else None,
    }
    JOBS[job_id] = {
        "id": job_id,
        "target": target,
        "status": "queued",
        "created_at": datetime.now(UTC).isoformat(),
        "findings": [],
        "output": "",
        "profile": profile,
        "execution": "hosted",
    }
    asyncio.create_task(run_scan(job_id, request, target))
    return {"id": job_id, "status": "queued"}


@router.get("/scans/{job_id}")
async def get_scan(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Scan job not found. Render restarts clear in-memory scan jobs.")
    return job
