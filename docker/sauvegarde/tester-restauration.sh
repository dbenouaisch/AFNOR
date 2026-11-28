#!/bin/sh
# Test de bout en bout : sauvegarde la base de développement, la restaure dans une base temporaire, compare les
# nombres de lignes de chaque table, puis supprime la base temporaire. À lancer après le démarrage de la base de
# développement :  docker/sauvegarde/tester-restauration.sh
# Chaque mois en production : même procédure avec la dernière sauvegarde (voir docs/exploitation.md).
set -eu
RACINE=$(cd "$(dirname "$0")/../.." && pwd)
RESEAU=$(docker inspect cockpit-nf518-dev-db-1 --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')
IMAGE=cockpit-sauvegarde-test
docker build -q -t "$IMAGE" "$RACINE/docker/sauvegarde" >/dev/null
DOSSIER=$(mktemp -d)
trap 'rm -rf "$DOSSIER"; docker run --rm --network "$RESEAU" -e PGHOST=db -e PGUSER=cockpit -e PGPASSWORD=cockpit --entrypoint psql "$IMAGE" -d postgres -c "DROP DATABASE IF EXISTS cockpit_restauration_test" >/dev/null 2>&1 || true' EXIT
CLE="cle-de-test-de-sauvegarde-32-caracteres-minimum"
run() { EP="$1"; shift; docker run --rm --network "$RESEAU" -v "$DOSSIER:/sauvegardes" -e PGHOST=db -e PGUSER=cockpit -e PGPASSWORD=cockpit -e PGDATABASE=cockpit -e SAUVEGARDE_CLE="$CLE" --entrypoint "$EP" "$IMAGE" "$@"; }

echo "1/4 Sauvegarde…"
run /usr/local/bin/sauvegarder.sh
FICHIER=$(ls "$DOSSIER"/*.dump.enc | head -1)
echo "2/4 Le fichier est chiffré (aucune table lisible)…"
if grep -a -q "CREATE TABLE" "$FICHIER"; then echo "ECHEC : contenu lisible" >&2; exit 1; fi
echo "3/4 Restauration dans une base vide…"
run /usr/local/bin/restaurer.sh "/sauvegardes/$(basename "$FICHIER")" cockpit_restauration_test
echo "4/4 Comparaison des nombres de lignes…"
COMPTE='SELECT table_name FROM information_schema.tables WHERE table_schema='"'public'"' ORDER BY 1'
TABLES=$(run psql -d cockpit -tAc "$COMPTE")
SQL=""
for t in $TABLES; do SQL="$SQL SELECT '$t', count(*) FROM \"$t\" UNION ALL"; done
SQL="${SQL% UNION ALL} ORDER BY 1;"
A=$(run psql -d cockpit -tAc "$SQL")
B=$(run psql -d cockpit_restauration_test -tAc "$SQL")
if [ "$A" = "$B" ]; then echo "OK : $(echo "$TABLES" | wc -l | tr -d ' ') tables identiques."; else echo "ECHEC : différences" >&2; echo "$A" > /tmp/a.txt; echo "$B" > /tmp/b.txt; diff /tmp/a.txt /tmp/b.txt >&2 || true; exit 1; fi
echo "5 Refus d'écraser une base non vide…"
if run /usr/local/bin/restaurer.sh "/sauvegardes/$(basename "$FICHIER")" cockpit_restauration_test 2>/dev/null; then echo "ECHEC : écrasement accepté" >&2; exit 1; else echo "OK : refusé."; fi
