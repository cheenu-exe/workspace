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
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/tools/sqlmap", tags=["sqlmap"])
JOBS: dict[str, dict] = {}
LOCK = asyncio.Semaphore(1)
MAX_OUTPUT = 1_000_000
PREFLIGHT_TIMEOUT = 8.0
BLOCKED_HOSTS = {"localhost", "metadata", "metadata.google.internal", "instance-data"}
BLOCKED_SUFFIXES = (".localhost", ".local", ".internal")


class SqlmapRequest(BaseModel):
    target: str = Field(min_length=12, max_length=2048)
    timeout: int = Field(default=120, ge=30, le=300)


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
            "Enter an HTTP(S) URL with at least one query parameter "
            "and no credentials or fragment.",
        ) from None

    host = parsed.hostname.rstrip(".").lower()
    if host in BLOCKED_HOSTS or host.endswith(BLOCKED_SUFFIXES):
        raise HTTPException(403, "Local and metadata targets are blocked.")
    try:
        answers = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        addresses = {ipaddress.ip_address(item[4][0]) for item in answers}
    except (socket.gaierror, ValueError):
        raise HTTPException(400, "Target hostname did not resolve to a valid IP.") from None
    if not addresses or any(not address.is_global for address in addresses):
        raise HTTPException(403, "Private, local, reserved and link-local targets are blocked.")
    blocked = {
        item.strip().lower()
        for item in os.getenv("SQLMAP_BLOCKED_HOSTS", "").split(",")
        if item.strip()
    }
    if host in blocked:
        raise HTTPException(403, "Target is blocked by the SQLmap host blocklist.")
    return raw


def preflight_target(target: str) -> dict:
    """Make one bounded GET without following redirects before starting SQLmap."""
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


def parse_output(output: str) -> list[dict]:
    findings = []
    for line in output.splitlines():
        clean = line.strip()
        if not clean:
            continue
        lowered = clean.lower()
        if (
            "is vulnerable" in lowered
            or "appears to be" in lowered
            or ("parameter:" in lowered and "injectable" in lowered)
        ):
            severity = "high" if "injectable" in lowered or "vulnerable" in lowered else "info"
            findings.append({"severity": severity, "title": clean[:600]})
        elif "testing " in lowered and ("parameter" in lowered or "payload" in lowered):
            findings.append({"severity": "info", "title": clean[:600]})
    unique = []
    seen = set()
    for item in findings:
        if item["title"] not in seen:
            seen.add(item["title"])
            unique.append(item)
    return unique[:250]


async def run_scan(job_id: str, target: str, timeout: int):
    job = JOBS[job_id]
    async with LOCK:
        job["status"] = "running"
        job["started_at"] = datetime.now(UTC).isoformat()
        binary = shutil.which("sqlmap")
        if not binary:
            job.update(
                status="failed",
                error="SQLmap executable is not installed on this API image.",
                finished_at=datetime.now(UTC).isoformat(),
            )
            return

        try:
            preflight = await asyncio.to_thread(preflight_target, target)
            job["preflight"] = preflight
        except TargetUnreachableError as exc:
            message = str(exc)
            job.update(
                status="failed",
                error=message,
                output=f"[PREFLIGHT] {message}\nSQLmap was not started.",
                finished_at=datetime.now(UTC).isoformat(),
            )
            return

        output_dir = tempfile.mkdtemp(prefix=f"sqlmap-{job_id}-", dir="/tmp")
        command = [
            binary,
            "-u",
            target,
            f"--output-dir={output_dir}",
            "--batch",
            "--smart",
            "--risk=1",
            "--level=1",
            "--threads=1",
            "--timeout=20",
            "--retries=2",
            "--technique=BEUSTQ",
            "--flush-session",
            "--disable-coloring",
        ]
        try:
            process = await asyncio.create_subprocess_exec(
                *command,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                cwd="/tmp",
            )
            raw, _ = await asyncio.wait_for(process.communicate(), timeout=timeout)
            output = raw[:MAX_OUTPUT].decode("utf-8", errors="replace")
            findings = parse_output(output)
            vulnerable = any(item["severity"] == "high" for item in findings)
            job.update(
                status="completed" if process.returncode == 0 else "failed",
                output=output,
                findings=findings,
                vulnerable=vulnerable,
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
        raise HTTPException(429, "SQLmap is limited to one active scan. Retry after it finishes.")
    job_id = str(uuid.uuid4())
    JOBS[job_id] = {
        "id": job_id,
        "target": target,
        "status": "queued",
        "created_at": datetime.now(UTC).isoformat(),
        "findings": [],
        "output": "",
        "profile": "Passive-safe defaults: risk 1, level 1, one thread",
    }
    asyncio.create_task(run_scan(job_id, target, request.timeout))
    return {"id": job_id, "status": "queued"}


@router.get("/scans/{job_id}")
async def get_scan(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Scan job not found. Render restarts clear in-memory scan jobs.")
    return job
