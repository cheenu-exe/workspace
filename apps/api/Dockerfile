# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/app/apps/api
WORKDIR /app

# Nikto is not available in the configured Debian trixie package sources.
# Install the upstream project and its Perl TLS dependencies instead.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl tar git perl libnet-ssleay-perl libio-socket-ssl-perl libxml-writer-perl nmap \
    && git clone --depth 1 https://github.com/sullo/nikto.git /opt/nikto \
    && git clone --depth 1 https://github.com/sqlmapproject/sqlmap.git /opt/sqlmap \
    && ln -s /opt/sqlmap/sqlmap.py /usr/local/bin/sqlmap \\\n    && NUCLEI_VERSION=3.4.10 \\\n    && ARCH=$(dpkg --print-architecture) \\\n    && case "$ARCH" in amd64) NUCLEI_ARCH=linux_amd64 ;; arm64) NUCLEI_ARCH=linux_arm64 ;; *) echo "Unsupported architecture: $ARCH" && exit 1 ;; esac \\\n    && curl -fsSL "https://github.com/projectdiscovery/nuclei/releases/download/v${NUCLEI_VERSION}/nuclei_${NUCLEI_VERSION}_${NUCLEI_ARCH}.zip" -o /tmp/nuclei.zip \\\n    && python -c "import zipfile; zipfile.ZipFile('/tmp/nuclei.zip').extract('nuclei', '/usr/local/bin')" \\\n    && chmod 0755 /usr/local/bin/nuclei \\\n    && rm /tmp/nuclei.zip \\\n    && nuclei -version \\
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
