#!/usr/bin/env bash
# Zaxira nusxa: baza har kuni (14 kun saqlanadi), fayllar (rasmlar, skanlar) har kuni (3 kun saqlanadi).
# Tiklash: deploy/restore.md
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=/opt/backups
DAY=$(date +%F)
mkdir -p $OUT
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > $OUT/db-$DAY.dump
docker compose -f docker-compose.prod.yml exec -T backend tar czf - -C /app media > $OUT/media-$DAY.tgz
find $OUT -name 'db-*.dump' -mtime +14 -delete
find $OUT -name 'media-*.tgz' -mtime +3 -delete
echo "$(date '+%F %T') ok: $(du -sh $OUT/db-$DAY.dump | cut -f1) baza, $(du -sh $OUT/media-$DAY.tgz | cut -f1) fayllar"
