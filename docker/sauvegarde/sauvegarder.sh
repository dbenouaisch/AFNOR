#!/bin/sh
# Sauvegarde logique de PostgreSQL : pg_dump (format custom, compressé), chiffré AES-256 (openssl, PBKDF2).
# Variables : PGHOST PGUSER PGPASSWORD PGDATABASE, SAUVEGARDE_CLE (phrase secrète, 32 caractères minimum),
#   SAUVEGARDE_DOSSIER (défaut /sauvegardes), SAUVEGARDE_JOURS (défaut 30),
#   SAUVEGARDE_COPIE_CMD (facultatif : commande lancée avec le chemin du fichier, pour la copie hors du serveur,
#   par ex. « rclone copyto » adapté ; si elle échoue, la sauvegarde est signalée en échec).
set -eu
: "${SAUVEGARDE_CLE:?SAUVEGARDE_CLE est obligatoire}"
[ "${#SAUVEGARDE_CLE}" -ge 32 ] || { echo "SAUVEGARDE_CLE doit contenir au moins 32 caractères" >&2; exit 1; }
DOSSIER="${SAUVEGARDE_DOSSIER:-/sauvegardes}"
JOURS="${SAUVEGARDE_JOURS:-30}"
mkdir -p "$DOSSIER"
FICHIER="$DOSSIER/cockpit-$(date -u +%Y%m%d-%H%M%S).dump.enc"

# Écriture dans un fichier temporaire puis renommage : jamais de sauvegarde à moitié écrite sous le bon nom.
pg_dump --format=custom --no-owner --no-privileges "${PGDATABASE:-cockpit}" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:SAUVEGARDE_CLE -out "$FICHIER.partiel"
mv "$FICHIER.partiel" "$FICHIER"
TAILLE=$(wc -c < "$FICHIER")
[ "$TAILLE" -gt 1024 ] || { echo "Sauvegarde anormalement petite ($TAILLE octets)" >&2; rm -f "$FICHIER"; exit 1; }

if [ -n "${SAUVEGARDE_COPIE_CMD:-}" ]; then
  # shellcheck disable=SC2086
  $SAUVEGARDE_COPIE_CMD "$FICHIER"
fi

# Rotation : on garde SAUVEGARDE_JOURS jours.
find "$DOSSIER" -name 'cockpit-*.dump.enc' -mtime "+$JOURS" -delete
echo "Sauvegarde terminée : $FICHIER ($TAILLE octets)"
