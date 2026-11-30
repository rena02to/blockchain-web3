#!/bin/sh
set -e

python manage.py migrate
exec python manage.py runserver "0.0.0.0:${BACKEND_PORT:-8000}" --noreload
