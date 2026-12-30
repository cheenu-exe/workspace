# Toolkit-first workspace

The toolkit catalog is managed through reviewed source-code changes in
`apps/web/lib/tool-catalog.ts`. It starts empty; new tools are added individually.
The app no longer contains a tool registration or edit form. Existing valid
browser registrations remain visible and cannot override code-managed entries.
Categories, search, work panels and saved results remain available.

The executable options are fixed, browser-local utilities: SHA-256 text digest,
JSON formatting, offline HTTP URL inspection and text statistics. Reference records
are non-executable. Registration never installs software. There is no shell,
binary-path execution, target scanning, arbitrary command template or remote
process runner. These are deliberate scope boundaries, not implemented features.

Legacy tool records and run metadata are stored in browser localStorage; only explicitly
saved outputs are persisted. Input text is not persisted. Storage is capped and
validated on read. Browser-local storage is not account isolation or shared-device
security; do not store sensitive data. Cross-computer sync, authentication, production
storage, and account-scoped persistence are not implemented. Backend health checks
remain accessible under Settings.

The existing Vercel/Render/PostgreSQL foundation and database migrations are unchanged.


# Nikto integration

Nikto is registered as a dedicated Web Security tool. The workspace submits a scan job to the existing FastAPI service, polls job state, displays parsed observations and raw output, and downloads JSON or plain-text reports.

## Hosted runner configuration

The API Docker image installs the Nikto package. Before scans can run, configure NIKTO_ALLOWED_HOSTS on the existing Render API service as a comma-separated list of exact, authorized public hostnames (no scheme, path, or wildcard), for example lab.example.org,staging.example.org. An empty allowlist disables scan creation. The runner rejects targets outside the list and hostnames resolving to non-public IP addresses. Render cannot reach private LAN hosts unless a separate network path is deliberately established; this implementation does not provide one.

Do not add broad wildcard domains or third-party targets. Only list systems for which you have explicit authorization. The endpoint is not user-authenticated yet, so the hostname allowlist is a critical access boundary. Keep the allowlist narrow.

## API

- POST /api/tools/nikto/scans — accepts a target URL and timeout (30–300 seconds), then returns a queued job ID.
- GET /api/tools/nikto/scans/{id} — returns status, observations, and raw output.
- GET /api/tools/nikto/scans/{id}/report?format=json|txt — downloads a report.

One scan runs at a time, a maximum of two queued/running jobs is accepted, and output is capped. The job registry is in memory: Render restarts or instance replacement lose active jobs and reports. This is not durable report storage. Nikto observations are heuristically grouped as high, medium, or info for display; they are not CVSS scores or confirmed vulnerability verdicts.

## Deployment

Changes are on feature/nikto-workspace; they do not deploy to the Render service until merged into the configured main branch. After merge, configure the allowlist in Render and allow the Docker image to rebuild. Verify the API health endpoint, then test only an allowlisted authorized host.


# Nuclei integration

Nuclei is registered as a dedicated Web Security tool. It runs a bounded template scan, parses JSONL findings, and exposes JSON and raw JSONL report downloads.

## Hosted runner configuration

The API Docker image installs the pinned Nuclei v3.4.10 release. Scanning is disabled unless the Render API service has NUCLEI_ALLOWED_HOSTS configured as a comma-separated list of exact public hostnames (no scheme, path, wildcard, or subdomain matching). Example: nuclei-lab.example.org. Only add systems you own or are explicitly authorized to test. The endpoint is not user-authenticated, so the exact-host allowlist is a critical access boundary. Do not configure a broad allowlist.

The runner rejects targets outside that allowlist and hostnames that resolve to non-public IP addresses. It restricts Nuclei to the requested host, disables Interactsh, excludes selected high-impact template tags, and applies low concurrency and request-rate limits. DNS validation is performed before launch; it is not a substitute for network-level egress filtering or connection-time IP pinning. The scanner uses an in-memory job registry, so restarts lose active jobs and reports.

## API

- POST /api/tools/nuclei/scans — accepts a target URL and timeout (30–300 seconds).
- GET /api/tools/nuclei/scans/{id} — returns job status and parsed findings.
- GET /api/tools/nuclei/scans/{id}/report?format=json|txt — downloads parsed JSON or raw JSONL output.

Nuclei findings are template matches, not automatically confirmed exploitable vulnerabilities. Review each result and validate it safely before remediation decisions.
