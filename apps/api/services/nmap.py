import asyncio
import ipaddress
import re
import shutil
import socket
import uuid
import xml.etree.ElementTree as ET
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/tools/nmap", tags=["nmap"])
JOBS: dict[str, dict] = {}
LOCK = asyncio.Semaphore(1)
MAX_XML = 2_000_000

PROFILES = {
    "quick": ["-T3", "-F"],
    "standard": ["-T3", "-p", "1-1000"],
    "service": ["-T3", "-sV", "--version-light", "-F"],
    "full": ["-T3", "-p-"],
}


class ScanRequest(BaseModel):
    target: str = Field(min_length=1, max_length=253)
    profile: str = Field(default="quick", pattern="^(quick|standard|service|full)$")
    timeout: int = Field(default=180, ge=30, le=300)


def validate_target(value: str) -> str:
    target = value.strip().rstrip(".")
    if not target or any(char in target for char in "/\\\\@?# "):
        raise HTTPException(
            400,
            "Enter one hostname or IP address. CIDR ranges and URLs are not supported.",
        )

    try:
        address = ipaddress.ip_address(target.strip("[]"))
        addresses = {address}
    except ValueError:
        if len(target) > 253 or not re.fullmatch(
            r"(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?))*",
            target,
        ):
            raise HTTPException(400, "Enter a valid hostname or IP address.") from None
        blocked = {"localhost", "metadata", "metadata.google.internal", "instance-data"}
        if target.lower() in blocked or target.lower().endswith(
            (".localhost", ".local", ".internal")
        ):
            raise HTTPException(403, "This target is blocked.") from None
        try:
            resolved = socket.getaddrinfo(target, None, type=socket.SOCK_STREAM)
            addresses = {ipaddress.ip_address(item[4][0]) for item in resolved}
        except (socket.gaierror, ValueError):
            raise HTTPException(400, "Target hostname could not be resolved.") from None

    if not addresses:
        raise HTTPException(400, "Target did not resolve to an IP address.")
    if any(not address.is_global for address in addresses):
        raise HTTPException(
            403,
            "Private, local, reserved, and link-local destinations are blocked.",
        )
    return target


def parse_xml(raw: str) -> list[dict]:
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []
    hosts = []
    for host in root.findall("host"):
        address = next(
            (
                item.get("addr", "")
                for item in host.findall("address")
                if item.get("addrtype") in {"ipv4", "ipv6"}
            ),
            "",
        )
        ports = []
        for port in host.findall("./ports/port"):
            state = port.find("state")
            if state is None or state.get("state") != "open":
                continue
            service = port.find("service")
            ports.append(
                {
                    "port": int(port.get("portid", "0")),
                    "protocol": port.get("protocol", "tcp"),
                    "service": service.get("name", "unknown") if service is not None else "unknown",
                    "product": service.get("product", "") if service is not None else "",
                    "version": service.get("version", "") if service is not None else "",
                }
            )
        hosts.append({"address": address, "ports": ports})
    return hosts


async def run_scan(job_id: str, target: str, profile: str, timeout: int):
    job = JOBS[job_id]
    async with LOCK:
        job["status"] = "running"
        job["started_at"] = datetime.now(UTC).isoformat()
        binary = shutil.which("nmap")
        if not binary:
            job.update(status="failed", error="Nmap executable is not installed on this API image.")
            return
        process = None
        try:
            command = [binary, "-Pn", *PROFILES[profile], "-oX", "-", target]
            process = await asyncio.create_subprocess_exec(
                *command,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            raw, stderr = await asyncio.wait_for(process.communicate(), timeout=timeout)
            xml = raw[:MAX_XML].decode("utf-8", errors="replace")
            hosts = parse_xml(xml)
            job.update(
                status="completed" if process.returncode == 0 else "failed",
                output=stderr[:200_000].decode("utf-8", errors="replace"),
                xml=xml,
                hosts=hosts,
                open_ports=sum(len(host["ports"]) for host in hosts),
                exit_code=process.returncode,
            )
            if process.returncode != 0:
                job["error"] = "Nmap exited with a non-zero status."
        except TimeoutError:
            if process:
                process.kill()
                await process.wait()
            job.update(status="timed_out", error="Scan exceeded its execution timeout.")
        except Exception as exc:
            job.update(status="failed", error=f"Scan failed: {type(exc).__name__}")


@router.post("/scans", status_code=202)
async def create_scan(request: ScanRequest):
    target = validate_target(request.target)
    active = sum(job["status"] in {"queued", "running"} for job in JOBS.values())
    if active >= 1:
        raise HTTPException(
            429,
            "The Nmap runner is busy. Try again when the active scan finishes.",
        )
    job_id = str(uuid.uuid4())
    JOBS[job_id] = {
        "id": job_id,
        "target": target,
        "profile": request.profile,
        "status": "queued",
        "created_at": datetime.now(UTC).isoformat(),
        "hosts": [],
        "open_ports": 0,
        "output": "",
    }
    asyncio.create_task(run_scan(job_id, target, request.profile, request.timeout))
    return {"id": job_id, "status": "queued"}


@router.get("/scans/{job_id}")
async def get_scan(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Scan job not found. Render restarts clear in-memory scan jobs.")
    return {key: value for key, value in job.items() if key != "xml"}


@router.get("/scans/{job_id}/report")
async def get_report(job_id: str, format: str = "json"):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Scan job not found.")
    if job["status"] != "completed":
        raise HTTPException(409, "The scan has not completed successfully.")
    if format == "json":
        import json

        content = json.dumps({key: value for key, value in job.items() if key != "xml"}, indent=2)
        return Response(
            content,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="nmap-{job_id}.json"'},
        )
    if format == "xml" and job.get("xml"):
        return Response(
            job["xml"],
            media_type="application/xml",
            headers={"Content-Disposition": f'attachment; filename="nmap-{job_id}.xml"'},
        )
    raise HTTPException(400, "Unsupported report format.")
