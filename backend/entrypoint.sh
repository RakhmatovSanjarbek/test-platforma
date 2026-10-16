#!/bin/sh
# Konteyner ishga tushganda: bazani kutish, migratsiyalar, egasi akkaunti, server.
# Boshqa buyruq berilsa (masalan bot: python manage.py run_bot) — bazani kutib, faqat shu buyruq bajariladi.
set -e

echo "PostgreSQL kutilmoqda..."
python - <<'PY'
import os, time, psycopg
for _ in range(60):
    try:
        psycopg.connect(host=os.environ.get("POSTGRES_HOST", "db"), user=os.environ.get("POSTGRES_USER", "postgres"),
                        password=os.environ.get("POSTGRES_PASSWORD", ""), dbname=os.environ.get("POSTGRES_DB", "testplatforma")).close()
        break
    except Exception:
        time.sleep(1)
else:
    raise SystemExit("PostgreSQL ga ulanib bo'lmadi")
PY

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

python manage.py migrate_schemas --shared --noinput
python manage.py migrate_schemas --noinput
python manage.py bootstrap --owner-username "${OWNER_USERNAME:-owner}" --owner-password "${OWNER_PASSWORD}"

if [ "${DJANGO_DEBUG:-1}" = "1" ]; then
  exec python manage.py runserver 0.0.0.0:8000
else
  # timeout: diplomlar (PPTX) va ZIP arxivlar uzoqroq tayyorlanishi mumkin
  exec gunicorn config.wsgi:application --bind 0.0.0.0:8000 \
    --workers "${GUNICORN_WORKERS:-3}" --threads 2 --timeout 180 \
    --access-logfile - --error-logfile -
fi
