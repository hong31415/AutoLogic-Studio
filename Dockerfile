FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    SUBDFA_FRONTEND_HOST=0.0.0.0 \
    SUBDFA_ENV_FILE=/app/backend/data/.env \
    NO_PROXY=127.0.0.1,localhost

WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends libstdc++6 libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 studio
COPY backend/requirements.txt backend/
RUN python -m pip install --no-cache-dir -r backend/requirements.txt

COPY start.py ./
COPY frontend/ frontend/
COPY backend/ backend/
RUN mkdir -p backend/data backend/logicrag_runtime/user_dfa \
    && chown -R studio:studio backend/data backend/logicrag_runtime

USER studio
EXPOSE 8790
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 \
    CMD ["python", "-c", "import json,sys,urllib.request as u; sys.exit(not json.load(u.urlopen('http://127.0.0.1:8790/api/v1/health',timeout=4))['ok'])"]
CMD ["python", "start.py"]
