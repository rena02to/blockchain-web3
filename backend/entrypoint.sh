#!/bin/sh
set -e

until pg_isready -h "$DB_HOST" -p "$DB_PORT"; do
  echo "Waiting database..."
  sleep 1
done

python manage.py migrate
python manage.py collectstatic --noinput

exec gunicorn core.asgi:application -k uvicorn.workers.UvicornWorker --workers 2 --bind 0.0.0.0:"$BACKEND_PORT" --timeout 60