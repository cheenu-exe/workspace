import asyncio
import ipaddress
import os
import re
import shutil
import socket
import tempfile
import uuid
from datetime import UTC, datetime
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/tools/nikto", tags=["nikto"])
JOBS: dict[str, dict] = {}
LOCK = asyncio.Semaphore(1)
MAX_OUTPUT = 1_000_000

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

    allowlist = {
        item.strip().lower().rstrip(".")
        for item in os.getenv("NIKTO_ALLOWED_HOSTS", "").split(",")
        if item.strip()
    }
    if not allowlist:
        raise HTTPException(
            503,
            "Nikto is disabled. Configure NIKTO_ALLOWED_HOSTS with exact authorized hostnames.",
        )
    if host not in allowlist:
        raise HTTPException(
            403,
            "Target hostname is not in the Nikto exact-host allowlist.",
        )

    blocked = DEFAULT_BLOCKED_HOSTS
    if host in blocked or any(host.endswith(suffix) for suffix in BLOCKED_SUFFIXES):
        raise HTTPException(403, "This hostname is blocked by the Nikto target blocklist.")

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
            raise HTTPException(403, "This destination is blocked by the Nikto target blocklist.")
    except socket.gaierror:
        raise HTTPException(400, "Target hostname could not be resolved.") from None
    except ValueError:
        raise HTTPException(400, "Target hostname resolved to an invalid IP address.") from None

    return value.strip()


def parse_findings(output: str) -> list[dict]:
    findings = []
    for line in output.splitlines():
        if not re.match(r"^\+\s", line):
            continue
        text = line[2:].strip()
        if not text or text.startswith("Target IP:") or text.startswith("Target Hostname:"):
            continue

        high_risk = re.search(
            r"\b(CVE-\d{4}-\d+|OSVDB-\d+|SQL injection|remote code execution)\b",
            text,
            re.I,
        )
        medium_risk = re.search(
            r"\b(outdated|directory listing|backup|default file|misconfigur)\b",
            text,
            re.I,
        )
        severity = "high" if high_risk else "medium" if medium_risk else "info"
        findings.append({"severity": severity, "title": text[:500]})

    return findings[:500]


async def run_scan(job_id: str, target: str, timeout: int):
    job = JOBS[job_id]
    async with LOCK:
        job["status"] = "running"
        job["started_at"] = datetime.now(UTC).isoformat()
        binary = shutil.which("nikto")
        if not binary:
            job.update(
                status="failed",
                error="Nikto executable is not installed on this API image.",
            )
            return

        try:
            with tempfile.TemporaryDirectory(prefix="nikto-") as report_dir:
                report_base = os.path.join(report_dir, "report")
                command = [
                    binary,
                    "-host",
                    target,
                    "-nointeractive",
                    "-maxtime",
                    f"{timeout}s",
                    "-output",
                    report_base,
                    "-Format",
                    "htm",
                ]
                process = await asyncio.create_subprocess_exec(
                    *command,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.STDOUT,
                )
                raw, _ = await asyncio.wait_for(
                    process.communicate(),
                    timeout=timeout + 15,
                )
                output = raw[:MAX_OUTPUT].decode("utf-8", errors="replace")
                report_path = next(
                    (
                        path
                        for path in (f"{report_base}.htm", f"{report_base}.html")
                        if os.path.isfile(path)
                    ),
                    None,
                )
                html_report = ""
                if report_path:
                    with open(report_path, encoding="utf-8", errors="replace") as report:
                        html_report = report.read(MAX_OUTPUT)
                job.update(
                    status="completed" if process.returncode == 0 else "failed",
                    output=output,
                    html_report=html_report,
                    findings=parse_findings(output),
                    exit_code=process.returncode,
                )
                if process.returncode != 0:
                    job["error"] = "Nikto exited with a non-zero status."
                elif not html_report:
                    job.update(status="failed", error="Nikto did not create its HTML report.")
        except TimeoutError:
            try:
                process.kill()
                await process.wait()
            except Exception:
                pass
            job.update(status="timed_out", error="Scan exceeded its execution timeout.")
        except Exception as exc:
            job.update(status="failed", error=f"Scan failed: {type(exc).__name__}")


@router.post("/scans", status_code=202)
async def create_scan(request: ScanRequest):
    target = validate_target(request.target)
    active_jobs = sum(1 for job in JOBS.values() if job["status"] in {"queued", "running"})
    if active_jobs >= 2:
        raise HTTPException(
            429,
            "The scan queue is full. Try again after the active scan finishes.",
        )

    job_id = str(uuid.uuid4())
    JOBS[job_id] = {
        "id": job_id,
        "target": target,
        "status": "queued",
        "created_at": datetime.now(UTC).isoformat(),
        "findings": [],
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
            "Scan job not found. Render restarts clear in-memory scan jobs.",
        )
    return job


@router.get("/scans/{job_id}/report")
async def get_report(job_id: str, format: str = "json"):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Scan job not found.")
    if format == "json":
        return job
    if format == "txt":
        from fastapi.responses import PlainTextResponse

        headers = {"Content-Disposition": f'attachment; filename="nikto-{job_id}.txt"'}
        return PlainTextResponse(job.get("output", ""), headers=headers)
    if format == "html":
        from fastapi.responses import HTMLResponse

        if not job.get("html_report"):
            raise HTTPException(404, "HTML report is not available for this scan.")
        headers = {"Content-Disposition": f'attachment; filename="nikto-{job_id}.html"'}
        return HTMLResponse(job["html_report"], headers=headers)
    raise HTTPException(400, "Supported report formats: json, txt, html.")
