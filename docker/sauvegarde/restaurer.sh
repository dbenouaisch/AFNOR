#!/bin/sh
# Restauration : déchiffre une sauvegarde et la recharge dans une base VIDE.
# Usage : restaurer.sh <fichier.dump.enc> <nom_de_la_base_cible>
# La base cible est créée si elle n'existe pas ; si elle contient déjà des tables, le script refuse (jamais d'écrasement).
# Pour restaurer en production : arrêter l'application, restaurer dans une base neuve, vérifier, puis la basculer.
set -eu
FICHIER="${1:?Usage : restaurer.sh <fichier.dump.enc> <base_cible>}"
CIBLE="${2:?Usage : restaurer.sh <fichier.dump.enc> <base_cible>}"
: "${SAUVEGARDE_CLE:?SAUVEGARDE_CLE est obligatoire}"
echo "$CIBLE" | grep -Eq '^[a-z_][a-z0-9_]*$' || { echo "Nom de base invalide" >&2; exit 1; }

psql -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$CIBLE'" | grep -q 1 \
  || createdb "$CIBLE"
EXISTANTES=$(psql -d "$CIBLE" -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
[ "$EXISTANTES" = "0" ] || { echo "La base $CIBLE n'est pas vide : restauration refusée." >&2; exit 1; }

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:SAUVEGARDE_CLE -in "$FICHIER" \
  | pg_restore --no-owner --no-privileges --exit-on-error -d "$CIBLE"
echo "Restauration terminée dans la base $CIBLE."
