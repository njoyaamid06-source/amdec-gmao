#!/bin/bash
# Exécuté UNE fois, à la création de la base : donne au rôle applicatif (gmao_app) le mot de passe du serveur
# au lieu du mot de passe de développement écrit dans schema.sql.
set -e
: "${GMAO_APP_PASSWORD:?GMAO_APP_PASSWORD manquant dans .env}"
psql -v ON_ERROR_STOP=1 -v pw="$GMAO_APP_PASSWORD" -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
ALTER ROLE gmao_app PASSWORD :'pw';
SQL
