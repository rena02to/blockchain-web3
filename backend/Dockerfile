FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

RUN useradd --system --create-home django
COPY --chown=django:django . .
RUN sed -i 's/\r$//' entrypoint.sh && install -d -o django -g django /app/media
USER django

EXPOSE 8000
ENTRYPOINT ["/bin/sh", "/app/entrypoint.sh"]
