#!/usr/bin/env bash
# Yangilash: GitHub'dan oxirgi kod → qayta yig'ish → ishga tushirish (migratsiyalar o'zi bajariladi).
# GitHub Actions har push'da shuni chaqiradi. Qo'lda: bash /opt/test-platforma/deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
docker compose -f docker-compose.prod.yml up -d --build --remove-orphans
docker image prune -f >/dev/null
docker compose -f docker-compose.prod.yml ps
