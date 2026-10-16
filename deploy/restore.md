# Zaxira nusxadan tiklash

```bash
cd /opt/test-platforma
C="docker compose -f docker-compose.prod.yml"
$C stop backend bot
# Baza
$C exec -T db sh -c 'dropdb -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
$C exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < /opt/backups/db-YYYY-MM-DD.dump
# Fayllar
$C run --rm --no-deps -T --entrypoint sh backend -c 'rm -rf /app/media/* && tar xzf - -C /app' < /opt/backups/media-YYYY-MM-DD.tgz
$C up -d
```
