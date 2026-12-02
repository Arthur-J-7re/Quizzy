#!/bin/sh
# Sauvegarde quotidienne de la base (cron). Garde 14 jours.
# Restauration : voir docs/DEPLOIEMENT.md
set -eu
cd "$(dirname "$0")/.."
DIR=/srv/backups
mkdir -p "$DIR"
FILE="$DIR/quizzy-$(date +%F).gz"
docker compose -f docker-compose.prod.yml exec -T mongo sh -c \
  'mongodump -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db quizzy --archive --gzip' > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
find "$DIR" -name 'quizzy-*.gz' -mtime +14 -delete
