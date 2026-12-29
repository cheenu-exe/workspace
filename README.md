# Cheenu's Workspace

Private, single-user cloud workspace for running reviewed software utilities.

**Status: Foundation and workspace shell; authentication is not implemented.**
The toolkit supports manually registered reference records and fixed browser-local utilities.
See [toolkit scope](docs/toolkit-scope.md). The only backend endpoints are health checks. Do not use this deployment for private
data yet. See [architecture](docs/architecture.md) and [implementation checkpoint](docs/roadmap-status.md).

## Local development

Needs Python 3.13, Node 22 and Docker (or your own Postgres 13+).

```sh
cp .env.example .env
docker compose up -d db

python -m venv .venv && . .venv/bin/activate
pip install -r apps/api/requirements-dev.txt
alembic upgrade head
uvicorn main:app --app-dir apps/api --reload      # http://127.0.0.1:8000
```

```sh
cd apps/web
npm ci
npm run dev                                       # http://localhost:3000
```

## Checks

```sh
ruff check . && ruff format --check . && alembic check && pytest
cd apps/web && npm run typecheck && npm test && npm run build
```

Tests need a migrated database in `DATABASE_URL`. Use a local one, never production.
