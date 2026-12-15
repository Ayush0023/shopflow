# One image with the Django API, the admin panel and the built React app.
# Build: docker build -t shopflow .
# Run alone (SQLite, jobs run inline): docker run -p 8000:8000 shopflow
# Full setup with Redis, Celery worker/beat and Postgres: docker compose up --build

FROM node:22-slim AS frontend
WORKDIR /fe
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    FRONTEND_DIST=/app/frontend DATA_DIR=/app/data MEDIA_ROOT=/app/data/media PORT=8000 \
    DJANGO_DEBUG=false DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,0.0.0.0
WORKDIR /app
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt
COPY backend/ ./
COPY --from=frontend /fe/dist ./frontend
RUN python manage.py collectstatic --noinput \
    && useradd -m -u 1000 app && mkdir -p /app/data/media && chown -R app /app
USER app
EXPOSE 8000
# Applies migrations and loads the sample shop (safe to repeat), then starts gunicorn.
CMD ["sh", "-c", "python manage.py migrate --noinput && python manage.py seed_demo && gunicorn config.wsgi --bind 0.0.0.0:${PORT} --workers 2 --access-logfile -"]
