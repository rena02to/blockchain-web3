FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PORT=8000

ARG ENVIRONMENT=production

RUN apt-get update && apt-get install -y --no-install-recommends \
    gettext \
    libmagic1 \
    postgresql-client \
    libpango-1.0-0 \
    libpangoft2-1.0-0 \
    libharfbuzz-subset0 \
    libjpeg-dev \
    libopenjp2-7-dev \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

RUN adduser --disabled-password --gecos "" djangouser
WORKDIR /app

COPY requirements/ requirements/

RUN pip install --no-cache-dir --upgrade \
    pip --root-user-action=ignore && \
    pip install --no-cache-dir -r requirements.txt --root-user-action=ignore

COPY . .
RUN chown -R djangouser:djangouser /app

RUN chmod +x /app/entrypoint.sh

USER djangouser

CMD ["./entrypoint.sh"]