import structlog
from fastapi import FastAPI, Response
from sqlalchemy import text

from core.config import get_settings
from database.session import get_engine
from services.ai_agents import router as ai_agents_router
from services.nikto import router as nikto_router
from services.nmap import router as nmap_router
from services.nuclei import router as nuclei_router
from services.recon import router as recon_router
from services.sqlmap import router as sqlmap_router

VERSION = "0.1.0"
log = structlog.get_logger()

settings = get_settings()
production = settings.app_env == "production"

app = FastAPI(
    title="Cheenu's Workspace API",
    version=VERSION,
    docs_url=None if production else "/api/docs",
    redoc_url=None,
    openapi_url=None if production else "/api/openapi.json",
)
app.include_router(nikto_router)
app.include_router(nuclei_router)
app.include_router(nmap_router)
app.include_router(recon_router)
app.include_router(sqlmap_router)

# The AI prototype is intentionally local-development only until authentication,
# durable jobs, and per-user isolation are implemented.
if not production:
    app.include_router(ai_agents_router)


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
        log.warning("database_unreachable", error=type(error).__name__)
        response.status_code = 503
        return {"database": "unreachable"}
    return {"database": "ok"}
