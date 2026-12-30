import asyncio
import ipaddress
import json
import os
import shutil
import socket
import uuid
from datetime import UTC, datetime
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/tools/nuclei", tags=["nuclei"])
JOBS: dict[str, dict] = {}
LOCK = asyncio.Semaphore(1)
MAX_OUTPUT = 1_000_000


class ScanRequest(BaseModel):
    target: str = Field(min_length=8, max_length=2048)
    timeout: int = Field(default=180, ge=30, le=300)


def allowed_hosts() -> set[str]:
    configured_hosts = os.getenv("NUCLEI_ALLOWED_HOSTS", "")
    return {
        host.strip().lower().rstrip(".")
        for host in configured_hosts.split(",")
        if host.strip()
    }


def validate_target(value: str) -> str:
    try:
        parsed = urlsplit(value.strip())
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username
            or parsed.password
            or parsed.fragment
        ):
            raise ValueError
        host = parsed.hostname.rstrip(".").lower()
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError:
        raise HTTPException(
            400,
            "Enter a valid HTTP(S) URL without credentials or fragments.",
        ) from None

    allowlist = allowed_hosts()
    if not allowlist:
        raise HTTPException(
            503,
            "Nuclei is disabled. Configure NUCLEI_ALLOWED_HOSTS with exact authorized hostnames.",
        )
    if host not in allowlist:
        raise HTTPException(
            403,
            "Target hostname is not in the Nuclei exact-host allowlist.",
        )
    blocked_hosts = {
        "localhost",
        "metadata",
        "metadata.google.internal",
        "instance-data",
    }
    if host in blocked_hosts or host.endswith(
        (".localhost", ".local", ".internal")
    ):
        raise HTTPException(403, "This hostname is blocked.")

    try:
        addresses = {
            ipaddress.ip_address(result[4][0])
            for result in socket.getaddrinfo(
                host,
                port,
                type=socket.SOCK_STREAM,
            )
        }
    except (socket.gaierror, ValueError):
        raise HTTPException(
            400,
            "Target hostname could not be resolved.",
        ) from None
    if not addresses or any(not address.is_global for address in addresses):
        raise HTTPException(
            403,
            "Targets resolving to private, local, reserved, or link-local IP "
            "addresses are blocked.",
        )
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
                "name": str(
                    info.get("name") or item.get("template-id") or "Nuclei finding"
                )[:300],
                "template_id": str(item.get("template-id") or "")[:200],
                "matched_at": str(
                    item.get("matched-at") or item.get("host") or ""
                )[:2048],
                "description": str(info.get("description") or "")[:1000],
            }
        )
        if len(findings) >= 500:
            break
    return findings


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
            host = urlsplit(target).hostname or ""
            command = [
                binary,
                "-u",
                target,
                "-jsonl",
                "-silent",
                "-no-interactsh",
                "-disable-update-check",
                "-duc",
                "-restrict-local-network-access",
                "-allow",
                host,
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
            process = await asyncio.create_subprocess_exec(
                *command,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
            )
            raw, _ = await asyncio.wait_for(
                process.communicate(),
                timeout=timeout,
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
    active_jobs = sum(
        job["status"] in {"queued", "running"} for job in JOBS.values()
    )
    if active_jobs >= 1:
        raise HTTPException(
            429,
            "The Nuclei runner is busy. Try again when the active scan finishes.",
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
            headers={
                "Content-Disposition": f'attachment; filename="nuclei-{job_id}.json"'
            },
        )
    if format == "txt":
        from fastapi.responses import PlainTextResponse

        return PlainTextResponse(
            job.get("output", ""),
            headers={
                "Content-Disposition": f'attachment; filename="nuclei-{job_id}.txt"'
            },
        )
    raise HTTPException(400, "Supported report formats: json, txt.")
