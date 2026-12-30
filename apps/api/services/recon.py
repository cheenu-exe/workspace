import asyncio
import ipaddress
import re
import socket
import uuid
from collections import deque
from datetime import UTC, datetime
from urllib.parse import urljoin, urlsplit

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/tools/recon", tags=["recon"])
JOBS: dict[str, dict] = {}
LOCK = asyncio.Semaphore(2)
MAX_BODY = 1_000_000
BLOCKED = {"localhost", "metadata", "metadata.google.internal", "instance-data"}
BLOCKED_SUFFIXES = (".localhost", ".local", ".internal")


class ReconRequest(BaseModel):
    target: str = Field(min_length=1, max_length=2048)
    mode: str = Field(pattern="^(dns|httpx|whatweb|katana)$")
    depth: int = Field(default=2, ge=1, le=4)
    max_urls: int = Field(default=40, ge=5, le=100)
    timeout: int = Field(default=30, ge=5, le=60)


def validate_host(host: str) -> str:
    host = host.rstrip(".").lower()
    if not host or host in BLOCKED or host.endswith(BLOCKED_SUFFIXES):
        raise HTTPException(403, "Local and metadata targets are blocked.")
    try:
        ip = ipaddress.ip_address(host)
        addresses = {ip}
    except ValueError:
        if len(host) > 253 or not re.fullmatch(
            r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*",
            host,
        ):
            raise HTTPException(400, "Enter a valid public hostname or IP.") from None
        try:
            addresses = {
                ipaddress.ip_address(item[4][0])
                for item in socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
            }
        except (socket.gaierror, ValueError):
            raise HTTPException(400, "Target hostname did not resolve.") from None
    if not addresses or any(not item.is_global for item in addresses):
        raise HTTPException(403, "Private, local, reserved and link-local targets are blocked.")
    return host


def target_url(value: str) -> tuple[str, str]:
    raw = value.strip()
    parsed = urlsplit(raw if "://" in raw else "https://" + raw)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.hostname
        or parsed.username
        or parsed.password
    ):
        raise HTTPException(400, "Enter a valid HTTP or HTTPS URL without credentials.")
    validate_host(parsed.hostname)
    return parsed.geturl(), parsed.hostname


async def dns_lookup(host: str) -> dict:
    records = {}
    for kind, family in (("A", socket.AF_INET), ("AAAA", socket.AF_INET6)):
        try:
            records[kind] = sorted(
                {item[4][0] for item in socket.getaddrinfo(host, None, family, socket.SOCK_STREAM)}
            )
        except socket.gaierror:
            records[kind] = []
    # DNS-over-HTTPS provides record types not exposed by the system resolver.
    async with httpx.AsyncClient(timeout=8, follow_redirects=False) as client:
        for kind in ("MX", "NS", "TXT", "SOA", "CNAME", "SRV"):
            try:
                response = await client.get(
                    "https://dns.google/resolve",
                    params={"name": host, "type": kind},
                    headers={"accept": "application/dns-json"},
                )
                response.raise_for_status()
                payload = response.json()
                records[kind] = [
                    {"name": row.get("name"), "data": row.get("data"), "ttl": row.get("TTL")}
                    for row in payload.get("Answer", [])
                ]
            except (httpx.HTTPError, ValueError):
                records[kind] = []
    return {"hostname": host, "records": records}


def fingerprint(headers: dict, body: str) -> list[str]:
    haystack = body[:MAX_BODY].lower()
    found = []
    server = headers.get("server")
    powered = headers.get("x-powered-by")
    if server:
        found.append(f"Web server: {server}")
    if powered:
        found.append(f"Platform: {powered}")
    signatures = {
        "WordPress": ("wp-content", "wp-includes"),
        "Drupal": ("drupal.settings", "/sites/default/"),
        "Joomla": ("/media/system/js/", "joomla"),
        "Next.js": ("__next_data__", "/_next/static/"),
        "React": ("reactroot", "react-dom"),
        "Vue.js": ("__vue__", "vue.runtime"),
        "Laravel": ("laravel_session",),
        "Django": ("csrfmiddlewaretoken",),
        "Cloudflare": ("cf-ray",),
    }
    for name, markers in signatures.items():
        if any(marker in haystack for marker in markers) or (
            name == "Cloudflare" and "cf-ray" in headers
        ):
            found.append(name)
    return sorted(set(found))


async def fetch_page(client: httpx.AsyncClient, url: str) -> dict:
    parsed = urlsplit(url)
    validate_host(parsed.hostname or "")
    response = await client.get(url)
    content_type = response.headers.get("content-type", "")
    body = (
        response.text[:MAX_BODY]
        if "text" in content_type or "html" in content_type or not content_type
        else ""
    )
    title_match = re.search(r"<title[^>]*>(.*?)</title>", body, re.I | re.S)
    return {
        "url": str(response.url),
        "status": response.status_code,
        "title": re.sub(r"\s+", " ", title_match.group(1)).strip()[:300] if title_match else "",
        "content_type": content_type,
        "server": response.headers.get("server", ""),
        "headers": dict(response.headers),
        "technologies": fingerprint(dict(response.headers), body),
        "body": body,
    }


async def run_job(job_id: str, request: ReconRequest, host: str):
    job = JOBS[job_id]
    async with LOCK:
        job["status"] = "running"
        job["started_at"] = datetime.now(UTC).isoformat()
        try:
            if request.mode == "dns":
                result = await dns_lookup(host)
            else:
                url, _ = target_url(request.target)
                async with httpx.AsyncClient(
                    timeout=request.timeout,
                    follow_redirects=False,
                    max_redirects=8,
                    headers={"User-Agent": "CheenusWorkspace-Recon/1.0"},
                ) as client:
                    if request.mode == "httpx":
                        page = await fetch_page(client, url)
                        result = {key: value for key, value in page.items() if key != "body"}
                    elif request.mode == "whatweb":
                        page = await fetch_page(client, url)
                        result = {
                            "url": page["url"],
                            "status": page["status"],
                            "title": page["title"],
                            "technologies": page["technologies"],
                            "server": page["server"],
                            "headers": page["headers"],
                        }
                    else:
                        queue = deque([(url, 0)])
                        seen = set()
                        pages = []
                        origin = urlsplit(url)
                        while queue and len(seen) < request.max_urls:
                            current, level = queue.popleft()
                            if current in seen or level > request.depth:
                                continue
                            parsed = urlsplit(current)
                            if (
                                parsed.scheme not in {"http", "https"}
                                or parsed.hostname != origin.hostname
                            ):
                                continue
                            seen.add(current)
                            try:
                                page = await fetch_page(client, current)
                            except (httpx.HTTPError, HTTPException):
                                continue
                            pages.append(
                                {key: value for key, value in page.items() if key != "body"}
                            )
                            if level < request.depth and "html" in page["content_type"]:
                                links = re.findall(
                                    r"""(?:href|src)\s*=\s*["']([^"'#]+)""",
                                    page["body"],
                                    re.I,
                                )
                                for link in links:
                                    candidate = urljoin(page["url"], link)
                                    if urlsplit(candidate).hostname == origin.hostname:
                                        queue.append((candidate, level + 1))
                        result = {"root": url, "pages_crawled": len(pages), "pages": pages}
            job.update(status="completed", result=result, finished_at=datetime.now(UTC).isoformat())
        except (httpx.HTTPError, TimeoutError) as exc:
            job.update(status="failed", error=f"Request failed: {type(exc).__name__}")
        except HTTPException as exc:
            job.update(status="failed", error=exc.detail)
        except Exception as exc:
            job.update(status="failed", error=f"Scan failed: {type(exc).__name__}")


@router.post("/scans", status_code=202)
async def create_scan(request: ReconRequest):
    if request.mode == "dns":
        raw = request.target.strip()
        parsed_host = urlsplit(raw if "://" in raw else "//" + raw).hostname
        if not parsed_host:
            raise HTTPException(400, "Enter a hostname.")
        host = validate_host(parsed_host)
    else:
        _, host = target_url(request.target)
    active = sum(job["status"] in {"queued", "running"} for job in JOBS.values())
    if active >= 2:
        raise HTTPException(429, "Recon scan queue is full. Retry after a scan finishes.")
    job_id = str(uuid.uuid4())
    JOBS[job_id] = {
        "id": job_id,
        "mode": request.mode,
        "target": request.target,
        "status": "queued",
        "created_at": datetime.now(UTC).isoformat(),
    }
    asyncio.create_task(run_job(job_id, request, host))
    return {"id": job_id, "status": "queued"}


@router.get("/scans/{job_id}")
async def get_scan(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Scan job not found. Render restarts clear in-memory scan jobs.")
    return job
