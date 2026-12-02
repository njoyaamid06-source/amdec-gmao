#!/bin/bash
# Restaure une sauvegarde dans la base (REMPLACE toutes les données actuelles).
#   ./scripts/restore.sh backups/gmao-2026-12-02_0300.sql.gz
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -eq 1 ] && [ -f "$1" ] || { echo "Usage : $0 fichier.sql.gz"; exit 1; }
read -r -p "Cela REMPLACE les données actuelles. Taper OUI pour continuer : " ok
[ "$ok" = "OUI" ] || { echo "Annulé."; exit 1; }
DC="docker compose -f docker-compose.prod.yml"
$DC stop backend
$DC exec -T db psql -U postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS gmao WITH (FORCE)" -c "CREATE DATABASE gmao"
# le schéma recrée les rôles/droits ; le dump recharge les données
gunzip -c "$1" | $DC exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d gmao
$DC start backend
echo "Restauration terminée."
