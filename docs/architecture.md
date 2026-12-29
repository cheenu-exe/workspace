# Architecture

Spec: the V3.0 build instructions. The V2.0 Product Blueprint they refer to has not
been provided, so nothing here has been checked against it.

## Shape

    Browser ──> Vercel (Next.js) ──/api/* rewrite──> Render (FastAPI) ──> Supabase Postgres
       │                                                    │
       └──── signed URL upload/download ──> Supabase Storage <┘

## Decisions

| Decision | Reason |
| --- | --- |
| Browser calls `/api/*` on the Vercel domain only | First-party `HttpOnly` cookies, no CORS |
| WebAuthn RP ID = the exact production hostname | `vercel.app` is a public suffix. Passkeys will not work on preview URLs. **Changing domain later means re-enrolling**, so choose it before Phase 3 |
| CSRF: `SameSite` cookies plus `Origin` check (Phase 3) | Same-origin design makes this sufficient |
| File bytes go browser → Storage by signed URL (Phase 5) | Avoids proxy body limits and Render's 512 MB memory |
| Supabase **session pooler** (port 5432) | Direct connections are IPv6-only on the free plan |
| RLS enabled, no policies, on every table | Blocks Supabase's Data API; a test enforces it |
| Migrations run at container start | Free Render has no shell or one-off jobs. Safe for one instance only |
| `/api/health` skips the database | A database outage must not restart-loop the API |
| Render in Singapore; put Supabase there too | Keeps API and database close |
| TypeScript 6.0, not 7 | Next's lint tooling requires `<6.1` |
| `alembic.ini`, `pyproject.toml` at root; Docker context is root | Migrations and toolkits live outside `apps/api` |
| Folders (`auth/`, `registry/`, `toolkits/` …) appear with their phase | No empty placeholders |

## Free-tier constraints

- Render: sleeps after 15 idle minutes (about 1 minute to wake), ephemeral disk,
  512 MB RAM, may restart at any time, no background worker. Jobs will run in-process
  with timeouts; interrupted ones get marked failed. They are not durable.
- Supabase: pauses after about a week of low activity, 500 MB database, 1 GB storage,
  50 MB per upload, **no automatic backups**.
- Vercel Hobby: non-commercial use; the proxy waits at most 120 s for a first byte.

## Where the spec and hosting disagree

- **Backups and Recovery** (§6): nothing is automatic on free tiers. Phase 6 needs an
  explicit export. Do not store dumps as artifacts of a public repository's CI.
- **Resource metrics** (§6): only what the API process can read about itself.
- **Dockable panels** (§5): React Resizable Panels resizes but does not dock. Phase 2
  must either add a docking library or limit this to resize and collapse.
- **Untrusted files** (§9): no nested containers, so parsers share the API process.
  Phase 5 needs size limits and a killable subprocess per parse.

## Environment variables

| Name | Where | Phase |
| --- | --- | --- |
| `APP_ENV`, `DATABASE_URL` | Render | 1 |
| `API_ORIGIN` (Render URL, read at build time) | Vercel | 1 |
| `RP_ID`, `APP_ORIGIN`, `ENROLLMENT_TOKEN`, `SESSION_SECRET` | Render | 3 |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET` | Render | 5 |

Names for later phases are provisional. None of these may use a `NEXT_PUBLIC_` prefix.

## Roadmap

1. Foundation — baseline CI passed; production connectivity still requires verification
2. Shell, navigation, themes, responsive layout — partial; see [implementation checkpoint](roadmap-status.md)
3. Passkeys, sessions, recovery codes, rate limiting, audit log
4. Tool registry and manifest-driven forms
5. Utilities, jobs, file handling
6. Reports, activity, system status, settings
7. Deployment to Vercel, Render, Supabase
8. Security, accessibility and end-to-end QA
