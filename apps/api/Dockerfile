# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/app/apps/api
WORKDIR /app

# Install the upstream scanners and their runtime dependencies.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl unzip git perl libnet-ssleay-perl libio-socket-ssl-perl libxml-writer-perl nmap \
    && git clone --depth 1 https://github.com/sullo/nikto.git /opt/nikto \
    && git clone --depth 1 https://github.com/sqlmapproject/sqlmap.git /opt/sqlmap \
    && ln -s /opt/sqlmap/sqlmap.py /usr/local/bin/sqlmap \
    && NUCLEI_VERSION=3.4.10 \
    && ARCH=$(dpkg --print-architecture) \
    && case "$ARCH" in amd64) NUCLEI_ARCH=linux_amd64 ;; arm64) NUCLEI_ARCH=linux_arm64 ;; *) echo "Unsupported architecture: $ARCH" && exit 1 ;; esac \
    && curl -fsSL "https://github.com/projectdiscovery/nuclei/releases/download/v${NUCLEI_VERSION}/nuclei_${NUCLEI_VERSION}_${NUCLEI_ARCH}.zip" -o /tmp/nuclei.zip \
    && unzip -q /tmp/nuclei.zip nuclei -d /usr/local/bin \
    && chmod 0755 /usr/local/bin/nuclei \
    && rm /tmp/nuclei.zip \
    && nuclei -version \
    && mkdir -p /opt/nuclei-templates \
    && nuclei -update-templates -ud /opt/nuclei-templates \
    && TEMPLATE_COUNT=$(find /opt/nuclei-templates -type f \( -name '*.yaml' -o -name '*.yml' \) | wc -l) \
    && test "$TEMPLATE_COUNT" -gt 0 \
    && chmod -R a+rX /opt/nuclei-templates \
    && nuclei -validate -t /opt/nuclei-templates \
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
RUN useradd --system --create-home --home-dir /home/app --shell /usr/sbin/nologin app \
    && mkdir -p /home/app/.config \
    && chown -R app:app /home/app
ENV HOME=/home/app XDG_CONFIG_HOME=/home/app/.config
USER app
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
