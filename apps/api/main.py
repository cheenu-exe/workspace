import structlog
from fastapi import FastAPI, Response
from sqlalchemy import text

from core.config import get_settings
from database.session import get_engine

VERSION = "0.1.0"
log = structlog.get_logger()

settings = get_settings()
production = settings.app_env == "production"

# No CORS middleware on purpose: the browser only reaches this API through the
# frontend's same-origin /api rewrite, so cross-origin access stays denied.
app = FastAPI(
    title="Cheenu's Workspace API",
    version=VERSION,
    docs_url=None if production else "/api/docs",
    redoc_url=None,
    openapi_url=None if production else "/api/openapi.json",
)


@app.get("/api/health")
def health() -> dict[str, str]:
    """Liveness. Render polls this, so it must not depend on the database."""
    return {"status": "ok", "version": VERSION}


@app.get("/api/health/ready")
def ready(response: Response) -> dict[str, str]:
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception as error:
        # Log only the type: connection errors can echo the host and username.
        log.warning("database_unreachable", error=type(error).__name__)
        response.status_code = 503
        return {"database": "unreachable"}
    return {"database": "ok"}
