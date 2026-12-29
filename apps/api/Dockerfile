# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/app/apps/api
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends nikto ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY apps/api/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY alembic.ini ./
COPY migrations ./migrations
COPY apps/api ./apps/api
RUN useradd --system app
USER app
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
