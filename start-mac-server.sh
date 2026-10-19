#!/bin/bash
# Mac'ni test serveri qilish: platforma doimiy https manzilda (Tailscale Funnel) ochiladi.
#   ./start-mac-server.sh <tashkilot-manzili> <funnel-manzil>
#   masalan: ./start-mac-server.sh ilm81910 macbook-pro.tail1a2b3c.ts.net
# To'xtatish: Ctrl+C. Ishlab turganda Mac uxlamaydi.
set -e
TENANT=${1:?"Tashkilot manzilini yozing (masalan ilm81910)"}
HOST=${2:?"Funnel manzilini yozing (masalan macbook-pro.tail1a2b3c.ts.net)"}
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
mkdir -p logs
[ -f .secret_key ] || openssl rand -hex 32 > .secret_key

export POSTGRES_USER=${POSTGRES_USER:-$(whoami)}
export POSTGRES_PORT=${POSTGRES_PORT:-5433}
export DJANGO_DEBUG=0
export DJANGO_SECRET_KEY="$(cat .secret_key)"
export TUNNEL_TENANT="$TENANT"
export PUBLIC_URL_TEMPLATE="https://$HOST"   # Telegram botdagi havolalar shu manzilga

source backend/.venv/bin/activate
cd backend
echo "==> Migratsiyalar"
python manage.py migrate_schemas --noinput >/dev/null
echo "==> Server (gunicorn)"
gunicorn config.wsgi:application --bind 127.0.0.1:8000 --workers 3 --threads 2 --timeout 180 \
  >> "$ROOT/logs/backend.log" 2>&1 &
PIDS="$!"
echo "==> Telegram bot"
python manage.py run_bot >> "$ROOT/logs/bot.log" 2>&1 &
PIDS="$PIDS $!"
cd "$ROOT/web"
echo "==> Veb-panel yig'ilmoqda"
npx vite build > "$ROOT/logs/web-build.log" 2>&1
npx vite preview --port 4173 --strictPort >> "$ROOT/logs/web.log" 2>&1 &
PIDS="$PIDS $!"

stop() { echo; echo "To'xtatilmoqda..."; kill $PIDS 2>/dev/null; exit 0; }
trap stop INT TERM
caffeinate -dims -w $$ &

sleep 3
echo
echo "================================================================"
echo " Tayyor!  Internetdan:  https://$HOST   (tashkilot: $TENANT)"
echo "          Bu Mac'da egasi paneli:  http://localhost:4173"
echo " Loglar: $ROOT/logs/   ·   To'xtatish: Ctrl+C"
echo "================================================================"
wait
