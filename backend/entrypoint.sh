#!/bin/sh
set -e

python manage.py migrate
if [ "${BLOCK_TRADE_DEMO_ARBITER:-0}" = "1" ]; then
    python manage.py seed_demo_arbiter --startup
fi
exec python manage.py runserver "0.0.0.0:${BACKEND_PORT:-8000}" --noreload
