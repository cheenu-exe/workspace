import asyncio
import ipaddress
import json
import os
import shutil
import socket
import uuid
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/tools/nuclei", tags=["nuclei"])
JOBS: dict[str, dict] = {}
LOCK = asyncio.Semaphore(1)
MAX_OUTPUT = 1_000_000
TEMPLATE_DIR = Path("/opt/nuclei-templates")

DEFAULT_BLOCKED_HOSTS = {
    "localhost",
    "metadata",
    "metadata.google.internal",
    "instance-data",
    "instance-data.ec2.internal",
    "metadata.azure.internal",
    "metadata.tencentyun.com",
}
BLOCKED_SUFFIXES = (".localhost", ".local", ".internal")


class ScanRequest(BaseModel):
    target: str = Field(min_length=8, max_length=2048)
    timeout: int = Field(default=180, ge=30, le=300)


def blocked_hosts() -> set[str]:
    return DEFAULT_BLOCKED_HOSTS | {
        item.strip().lower().rstrip(".")
        for item in os.getenv("NUCLEI_BLOCKED_HOSTS", "").split(",")
        if item.strip()
    }


def validate_target(value: str) -> str:
    try:
        parsed = urlsplit(value.strip())
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            raise ValueError
        if parsed.username or parsed.password or parsed.fragment:
            raise ValueError
        host = parsed.hostname.rstrip(".").lower()
        port = parsed.port
        if port and not 1 <= port <= 65535:
            raise ValueError
    except ValueError:
        raise HTTPException(
            400,
            "Enter a valid HTTP or HTTPS URL without credentials or fragments.",
        ) from None

    blocked = blocked_hosts()
    if host in blocked or any(host.endswith(suffix) for suffix in BLOCKED_SUFFIXES):
        raise HTTPException(403, "This hostname is blocked by the Nuclei target blocklist.")

    try:
        destination_port = port or (443 if parsed.scheme == "https" else 80)
        addresses = {
            item[4][0]
            for item in socket.getaddrinfo(
                host,
                destination_port,
                type=socket.SOCK_STREAM,
            )
        }
        if not addresses:
            raise HTTPException(400, "Target hostname did not resolve to an IP address.")
        resolved = {ipaddress.ip_address(address) for address in addresses}
        if any(not address.is_global for address in resolved):
            raise HTTPException(
                403,
                "Targets resolving to private, local, reserved, or link-local IP "
                "addresses are blocked.",
            )
        if any(str(address) in blocked for address in resolved):
            raise HTTPException(403, "This destination is blocked by the Nuclei target blocklist.")
    except socket.gaierror:
        raise HTTPException(400, "Target hostname could not be resolved.") from None
    except ValueError:
        raise HTTPException(400, "Target hostname resolved to an invalid IP address.") from None

    return value.strip()


def parse_findings(output: str) -> list[dict]:
    findings = []
    for line in output.splitlines():
        try:
            item = json.loads(line)
        except json.JSONDecodeError:
            continue
        info = item.get("info") or {}
        findings.append(
            {
                "severity": str(info.get("severity") or "info").lower(),
                "name": str(info.get("name") or item.get("template-id") or "Nuclei finding")[:300],
                "template_id": str(item.get("template-id") or "")[:200],
                "matched_at": str(item.get("matched-at") or item.get("host") or "")[:2048],
                "description": str(info.get("description") or "")[:1000],
            }
        )
        if len(findings) >= 500:
            break
    return findings


def build_command(binary: str, target: str) -> list[str]:
    return [
        binary,
        "-u",
        target,
        "-t",
        "/opt/nuclei-templates",
        "-jsonl",
        "-silent",
        "-no-interactsh",
        "-disable-update-check",
        "-duc",
        "-restrict-local-network-access",
        "-severity",
        "info,low,medium,high,critical",
        "-tags",
        "cve,misconfig,exposure,tech",
        "-exclude-tags",
        "dos,fuzz,headless,code",
        "-rl",
        "2",
        "-c",
        "2",
        "-timeout",
        "5",
        "-retries",
        "1",
    ]


async def run_scan(job_id: str, target: str, timeout: int):
    job = JOBS[job_id]
    async with LOCK:
        job["status"] = "running"
        job["started_at"] = datetime.now(UTC).isoformat()
        binary = shutil.which("nuclei")
        if not binary:
            job.update(
                status="failed",
                error="Nuclei executable is not installed on this API image.",
            )
            return

        process = None
        try:
            template_files = list(TEMPLATE_DIR.rglob("*.yaml")) + list(
                TEMPLATE_DIR.rglob("*.yml")
            )
            if not TEMPLATE_DIR.is_dir() or not template_files:
                job.update(
                    status="failed",
                    error=(
                        "Nuclei templates are missing or unreadable: "
                        f"{TEMPLATE_DIR} (found {len(template_files)} YAML files)."
                    ),
                    output="",
                    exit_code=None,
                )
                return
            command = build_command(binary, target)
            process = await asyncio.create_subprocess_exec(
                *command,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                env={
                    **os.environ,
                    "HOME": "/home/app",
                    "XDG_CONFIG_HOME": "/home/app/.config",
                },
            )
            raw, _ = await asyncio.wait_for(
                process.communicate(),
                timeout=timeout + 15,
            )
            output = raw[:MAX_OUTPUT].decode("utf-8", errors="replace")
            findings = parse_findings(output)
            job.update(
                status="completed" if process.returncode == 0 else "failed",
                output=output,
                findings=findings,
                finding_count=len(findings),
                exit_code=process.returncode,
            )
            if process.returncode != 0:
                job["error"] = "Nuclei exited with a non-zero status."
        except TimeoutError:
            if process:
                process.kill()
                await process.wait()
            job.update(
                status="timed_out",
                error="Scan exceeded its execution timeout.",
            )
        except Exception as exc:
            job.update(
                status="failed",
                error=f"Scan failed: {type(exc).__name__}",
            )


@router.post("/scans", status_code=202)
async def create_scan(request: ScanRequest):
    target = validate_target(request.target)
    active_jobs = sum(job["status"] in {"queued", "running"} for job in JOBS.values())
    if active_jobs >= 2:
        raise HTTPException(
            429,
            "The scan queue is full. Try again after an active scan finishes.",
        )
    job_id = str(uuid.uuid4())
    JOBS[job_id] = {
        "id": job_id,
        "target": target,
        "status": "queued",
        "created_at": datetime.now(UTC).isoformat(),
        "findings": [],
        "finding_count": 0,
        "output": "",
    }
    asyncio.create_task(run_scan(job_id, target, request.timeout))
    return {"id": job_id, "status": "queued"}


@router.get("/scans/{job_id}")
async def get_scan(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(
            404,
            "Scan job not found. API restarts clear in-memory scan jobs.",
        )
    return job


@router.get("/scans/{job_id}/report")
async def get_report(job_id: str, format: str = "json"):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Scan job not found.")
    if job["status"] != "completed":
        raise HTTPException(
            409,
            "The scan has not completed successfully.",
        )

    from fastapi.responses import Response

    if format == "json":
        report = {key: value for key, value in job.items() if key != "output"}
        return Response(
            json.dumps(report, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="nuclei-{job_id}.json"'},
        )
    if format == "txt":
        from fastapi.responses import PlainTextResponse

        return PlainTextResponse(
            job.get("output", ""),
            headers={"Content-Disposition": f'attachment; filename="nuclei-{job_id}.txt"'},
        )
    raise HTTPException(400, "Supported report formats: json, txt.")
