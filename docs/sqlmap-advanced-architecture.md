# SQLmap Advanced Workspace Architecture

## Goals

Support authorized SQL injection assessments from three execution locations:

- Hosted runner: Render API for public, explicitly authorized targets.
- Linux agent: Debian lab host for private networks and Docker lab targets.
- Windows agent: workstation-local targets and applications.

The web UI is a control plane. Scanner agents are execution planes. The hosted API must never attempt to route directly into a user's private LAN.

## Execution modes

### Hosted

- Target must be HTTP(S), parameterized, public-routable, and pass the existing DNS/IP validation.
- Keep the existing bounded preflight.
- Run SQLmap inside the hosted runner with a per-job output directory.
- Advanced enumeration is gated by explicit authorization and target scope.

### Private agents

Agents initiate outbound HTTPS connections to the Workspace API. No inbound port forwarding or public exposure of the lab host is required.

Each agent has:
- A unique agent ID and revocable credential.
- A platform label (linux or windows), version, and heartbeat.
- A locally configured target scope (CIDRs, DNS suffixes, and/or exact URLs).
- A local SQLmap executable and isolated per-job output directory.
- A strict job allowlist and maximum runtime / output limits.

The API dispatches jobs only to an online agent whose registered scope matches the requested target. The agent independently validates the target before execution. Credentials must be stored in the OS secret store or protected environment configuration, never committed to Git.

## Job lifecycle

1. User chooses Hosted, Linux Agent, or Windows Agent.
2. UI submits target, test profile, and explicit authorization acknowledgement.
3. API validates the target and resolves the execution location.
4. Private jobs are leased to one matching agent using a short-lived job token.
5. Agent performs connectivity preflight and reports structured status.
6. Agent executes the selected SQLmap profile.
7. Agent streams bounded progress and uploads the final report.
8. API stores job metadata and bounded results; UI renders findings and enumeration data.
9. Job lease and credentials expire or can be revoked.

Agent communication should use authenticated HTTPS, short-lived job tokens, replay protection, request signing or mTLS, and heartbeat-based lease expiry. Never expose a generic remote command endpoint.

## SQLmap profiles

Expose the full SQLmap test matrix as explicit, reviewed profiles:

- Level: 1–5.
- Risk: 1–3.
- Techniques: B (Boolean), E (Error), U (UNION), S (Stacked), T (Time), Q (Inline).
- Threads: capped by deployment policy.
- Runtime: bounded by server policy.

Higher levels and risk settings require an explicit advanced-scan confirmation. Destructive or out-of-scope SQLmap features (OS shell, file read/write, OS command execution, privilege escalation, password cracking) remain disabled.

## Database enumeration UI

Present enumeration as separate, user-triggered stages:

1. Identify DBMS and current database.
2. List databases.
3. List tables for a selected database.
4. List columns for a selected table.
5. Preview a bounded number of rows from a selected table.

Record preview is opt-in, capped by a server-side row limit, and must redact likely credential and secret columns by default (password, passwd, hash, token, secret, api_key, session, cookie, private_key). Exports must retain redaction unless the user explicitly confirms an authorized unredacted export. Never run a full database dump automatically after vulnerability detection.

## API and data model

Recommended resources:

- `POST /api/tools/sqlmap/agents/enroll`
- `POST /api/tools/sqlmap/agents/heartbeat`
- `POST /api/tools/sqlmap/agents/claim`
- `POST /api/tools/sqlmap/agents/jobs/{job_id}/events`
- `POST /api/tools/sqlmap/agents/jobs/{job_id}/complete`
- `POST /api/tools/sqlmap/scans`
- `GET /api/tools/sqlmap/scans/{job_id}`
- `POST /api/tools/sqlmap/scans/{job_id}/enumeration`

Persist agents, credentials (hashed), target scopes, jobs, job leases, events, and enumeration metadata in the database. The current in-memory `JOBS` dictionary is not suitable for multi-instance or restart-safe agent orchestration.

## Deployment sequence

1. Add persistent agent/job models, migrations, authentication, and API tests.
2. Implement Linux and Windows outbound agent clients with identical protocol behavior.
3. Add UI agent registration/status and execution-location selection.
4. Add advanced SQLmap profile controls and safe enumeration endpoints.
5. Add report parsing, redaction, bounded previews, and export.
6. Run integration tests against an isolated DVWA/Juice Shop deployment owned by the operator.
7. Deploy the API, then enroll and verify each agent independently.

## Acceptance criteria

- A private target is never sent to the hosted runner.
- An agent cannot execute a target outside its configured scope.
- Revoked/offline agents cannot claim jobs.
- Duplicate or expired job leases are rejected.
- SQLmap arguments are constructed from validated enums, never raw user-supplied shell strings.
- Row preview and output sizes are bounded server-side.
- Secret-like columns are redacted by default.
- CI covers Linux and Windows agent protocol tests and API authorization tests.
