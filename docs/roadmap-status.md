# Implementation checkpoint

Baseline main: a79579a3ffdb817564d82838327f8c072837efb2.
GitHub Actions run [52574090367](https://github.com/cheenu-exe/workspace/actions/runs/52574090367)
reported success for API (including migrations, schema tests, Docker build), web and
secret scanning. Vercel commit status reported success. These are baseline checks,
not proof of current production connectivity.

## Phase checklist

| Phase | State | Evidence / remaining work |
| --- | --- | --- |
| 1. Foundation | Local/CI baseline established; production verification pending | FastAPI, Next.js, Postgres models, initial migration, CI, Docker, Render config and proxy exist. Verify real production frontend, backend and DB readiness. |
| 2. Shell | Partial | Existing responsive navigation, collapsible sidebar, theme, search and overview. This change adds honest service health, manual refresh, a native modal search, real appearance settings and improved labels. Remaining: browser accessibility and responsive QA; functional modules are not delivered by navigation. |
| 3. Authentication | Not implemented | Models exist for credentials, sessions and recovery codes. Implement WebAuthn challenge lifecycle, enrollment authorization, session and recovery APIs, abuse protection and tests before exposing private data. |
| 4. Tool registry | Browser-local registry implemented; account sync pending | Tool and tool-version models exist. Introduce reviewed manifests, schema validation and a narrowly scoped, safe utility interface. No arbitrary shell execution. |
| 5. Utilities, jobs and files | Fixed browser-local utilities implemented; server execution not provided | Job and artifact models exist; no execution service, worker, storage API, file validation or cleanup yet. |
| 6. Reports and management | Local history and explicit saved outputs implemented | Models and health endpoints are foundations only. No operational history, reports or persistent server-side settings APIs. |
| 7. Production deployment | Partial | Render blueprint and Vercel status exist. Verify production origins, Supabase project/RLS/storage and tested backup/restore strategy. |
| 8. Security/accessibility QA | Not complete | Baseline test checks exist. Full acceptance tests, browser QA, dependency review and deployment smoke tests remain. |

## This milestone

- Validate the readiness response before displaying healthy status; malformed
  successful responses no longer count as healthy.
- Display backend and database states independently from the same API request.
- Manual refresh replaces interval polling to avoid keeping a sleeping free
  service awake. No direct Render link in the browser interface.
- Native command dialog supports keyboard focus containment and close behavior;
  Enter selects the first matching navigation item.
- Browser-persisted theme settings have a real light/dark selector; storage
  failures leave the preference usable in memory.
- No database migration, paid infrastructure or production environment changes.

## Verification

Local environment: Node 24 and Python 3.12 (CI uses the declared Node 22 and Python
3.13 versions). Frontend type check, six Vitest assertions and production build
passed. Backend Ruff lint/format and two database-independent health tests passed.
No local PostgreSQL or Docker executable was available; database integration and
Docker results above are from the baseline CI, not a fresh local run.

Production health has not been reverified. Do not treat the application as private
or production-ready yet: authentication is still absent. Verify production via the
first-party frontend health path and confirm the expected Supabase project before
deploying data-bearing features.

## Toolkit-first navigation

See [toolkit scope](toolkit-scope.md) for the manual registry, checked operations, browser-local persistence, and limitations.


## Nikto milestone (feature/nikto-workspace)

- Added a dedicated Nikto workspace under Web Security with target entry, runtime selection, status polling, parsed observations, raw output, and JSON/text report downloads.
- Extended the existing FastAPI service with a bounded asynchronous Nikto runner and installed the Nikto package in the existing API Docker image.
- The runner requires an exact hostname allowlist, rejects hosts resolving to non-public IPs, uses a fixed argument vector (no shell), caps runtime/output, and limits concurrent queued/running jobs.
- Job state and reports are currently in memory and are lost on Render restart. The API is not user-authenticated; keep the allowlist narrow. Private LAN targets are not reachable from Render by default.
- Added initial validation/parser tests. CI and production deployment have not yet verified this branch. Merge to main is required before Render auto-deploys.


## Nikto report workbench (frontend)

- Added a Reports area to the workspace navigation with JSON/TXT import, locally persisted report list, searchable/severity-filtered findings, raw report view, split/stacked layouts, and JSON/TXT exports.
- Added offline text/JSON parser tests and a clearly marked synthetic fixture based only on reserved example domains/IPs; no production scan results are fabricated.
- Reused existing Ember/Cobalt/Sage theme tokens, shared workspace button styles and responsive CSS. No dependencies added.
- Scan runner/API files are unchanged by this report workbench milestone.
- GitHub Actions web typecheck passed; the first frontend test run caught a legacy reference-error message regression, now restored. Latest CI rerun is pending. Browser QA and production readiness remain unverified.
