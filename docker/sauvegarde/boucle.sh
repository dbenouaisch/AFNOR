#!/bin/sh
# Lance une sauvegarde chaque jour à SAUVEGARDE_HEURE_UTC (défaut 2), sans cron. Un échec est écrit dans les journaux
# du conteneur (visible par la supervision) et la boucle continue.
set -u
HEURE="${SAUVEGARDE_HEURE_UTC:-2}"
DERNIER=""
echo "Sauvegardes planifiées chaque jour à ${HEURE}h UTC."
while true; do
  JOUR=$(date -u +%Y%m%d)
  if [ "$(date -u +%-H)" -ge "$HEURE" ] && [ "$JOUR" != "$DERNIER" ]; then
    if /usr/local/bin/sauvegarder.sh; then DERNIER="$JOUR"; touch /tmp/derniere-sauvegarde-ok
    else echo "ECHEC de la sauvegarde du $JOUR, nouvel essai dans 15 minutes." >&2; sleep 900; continue; fi
  fi
  sleep 60
done
