# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/app/apps/api
WORKDIR /app

# Nikto is not available in the configured Debian trixie package sources.
# Install the upstream project and its Perl TLS dependencies instead.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates git perl libnet-ssleay-perl libio-socket-ssl-perl libxml-writer-perl nmap \
    && git clone --depth 1 https://github.com/sullo/nikto.git /opt/nikto \
    && git clone --depth 1 https://github.com/sqlmapproject/sqlmap.git /opt/sqlmap \
    && ln -s /opt/sqlmap/sqlmap.py /usr/local/bin/sqlmap \
    && ln -s /opt/nikto/program/nikto.pl /usr/local/bin/nikto \
    && chmod +x /opt/nikto/program/nikto.pl \
    && perl /opt/nikto/program/nikto.pl -Version \
    && python /opt/sqlmap/sqlmap.py --version \
    && apt-get purge -y --auto-remove git \
    && rm -rf /var/lib/apt/lists/*

COPY apps/api/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY alembic.ini ./
COPY migrations ./migrations
COPY apps/api ./apps/api
RUN useradd --system app
USER app
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
