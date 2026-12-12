# One image: the web app is built first, then served by the API process.
FROM node:20-bookworm-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
# Replaced with the real BASE_PATH when the container starts (app/frontend.py).
ENV VITE_BASE_PATH=/__BASE_PATH__/
RUN npm run build

FROM python:3.12-slim
WORKDIR /app/backend
COPY backend/requirements.txt .
# Some packages (timezonefinder) have no ready wheel for arm64: a compiler is installed for
# the build and removed in the same layer.
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc libc6-dev \
 && pip install --no-cache-dir -r requirements.txt \
 && apt-get purge -y --auto-remove gcc libc6-dev \
 && rm -rf /var/lib/apt/lists/*
COPY backend/app app
COPY backend/migrations migrations
COPY VERSION VERSION
COPY --from=web /web/dist /app/web

ENV PYTHONUNBUFFERED=1 \
    DATA_PATH=/data \
    FRONTEND_DIR=/app/web
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=10s --retries=3 --start-period=30s \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health/ready')"]
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
