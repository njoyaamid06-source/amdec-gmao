#!/bin/bash
# Sauvegarde de la base AMDEC. À lancer depuis le dossier du projet, sur le serveur.
#   ./scripts/backup.sh            -> crée backups/gmao-AAAA-MM-JJ_HHMM.sql.gz et supprime celles de plus de 14 jours
# Planification (cron, tous les jours à 3 h) :  0 3 * * * cd /opt/amdec && ./scripts/backup.sh >> backups/backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
FILE="backups/gmao-$(date +%F_%H%M).sql.gz"
docker compose -f docker-compose.prod.yml exec -T db pg_dump -U postgres --no-owner gmao | gzip > "$FILE"
# une sauvegarde vide ou minuscule = problème
if [ "$(stat -c %s "$FILE")" -lt 2000 ]; then echo "ERREUR : sauvegarde suspecte ($FILE)"; exit 1; fi
find backups -name 'gmao-*.sql.gz' -mtime +14 -delete
echo "$(date -Is) OK $FILE ($(du -h "$FILE" | cut -f1))"
