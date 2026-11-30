#!/usr/bin/env bash
# Exploitation des installations par client : une installation = un projet Docker Compose isolé
# (cockpit-<instance>) et un dossier ~/cockpit-instances/<instance>/ qui contient son instance.env (droits 600).
#
#   scripts/instance.sh creer <instance> [--sans-filevault]
#   scripts/instance.sh deployer <instance>
#   scripts/instance.sh admin <instance> <e-mail> <prénom> <nom>
#   scripts/instance.sh sauvegarder <instance>
#   scripts/instance.sh reinitialiser <instance>
#   scripts/instance.sh etat
#
# <instance> = <client>-<dev|test|prod>, ex. ideal-test.
# Variables : COCKPIT_INSTANCES (défaut ~/cockpit-instances), COCKPIT_DEPOT (défaut : ce dépôt),
# COCKPIT_BRANCHE (défaut : prod pour une instance -prod, test pour -dev et -test),
# DRY_RUN=1 (affiche les commandes git/docker au lieu de les lancer),
# COCKPIT_FILEVAULT_CMD (commande de contrôle du chiffrement du disque, défaut « fdesetup status » sur macOS).
#
# Garde-fous : chaque commande docker porte -p cockpit-<instance> et --env-file de cette seule instance ;
# l'instance.env doit avoir CLIENT_ID et ENVIRONNEMENT cohérents avec le nom et des droits 600.
set -euo pipefail

INSTANCES="${COCKPIT_INSTANCES:-$HOME/cockpit-instances}"
DEPOT="${COCKPIT_DEPOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)}"
BRANCHE_IMPOSEE="${COCKPIT_BRANCHE:-}"
DRY_RUN="${DRY_RUN:-0}"
MOTIF_NOM='^[a-z][a-z0-9-]{1,29}-(dev|test|prod)$'

erreur() {
  echo "Erreur : $*" >&2
  exit 1
}

usage() {
  sed -n '5,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

# Lance une commande, ou l'affiche seulement en DRY_RUN.
# Toute autre valeur que 0 ou 1 est refusée : une faute de frappe ne doit pas lancer de vraies commandes.
case "$DRY_RUN" in
  0 | 1) ;;
  *)
    echo "Erreur : DRY_RUN doit valoir 0 ou 1 (reçu « $DRY_RUN »)." >&2
    exit 1
    ;;
esac

lancer() {
  if [ "$DRY_RUN" = "1" ]; then
    printf '[dry-run]'
    printf ' %q' "$@"
    printf '\n'
  else
    "$@"
  fi
}

valider_nom() {
  [[ "${1:-}" =~ $MOTIF_NOM ]] ||
    erreur "nom d'instance invalide : « ${1:-} » (attendu <client>-<dev|test|prod>, ex. ideal-test)."
}

# Le dossier des instances ne doit être ni dans le dépôt ni dans un dossier synchronisé (Google Drive…).
verifier_dossier_instances() {
  case "$INSTANCES" in
    /*) ;;
    *) erreur "COCKPIT_INSTANCES doit être un chemin absolu : $INSTANCES" ;;
  esac
  local parent="$INSTANCES"
  while [ ! -d "$parent" ]; do parent="$(dirname "$parent")"; done
  local reel
  reel="$(cd "$parent" && pwd -P)${INSTANCES#"$parent"}"
  case "$reel/" in
    "$DEPOT"/*) erreur "le dossier des instances ne doit pas être dans le dépôt : $INSTANCES" ;;
  esac
  case "$reel/" in
    */Library/CloudStorage/* | */Library/Mobile\ Documents/* | */Google\ Drive/* | */Dropbox/* | */OneDrive*/*)
      erreur "le dossier des instances ne doit pas être dans un dossier synchronisé : $INSTANCES" ;;
  esac
}

droits() {
  # GNU et busybox (Linux) d'abord : sous Linux, « stat -f » vise le système de fichiers et
  # affiche autre chose. Sous macOS, « stat -c » est refusé et l'on passe à la syntaxe BSD.
  stat -c %a "$1" 2>/dev/null || stat -f %Lp "$1"
}

# Valeur d'une variable d'un instance.env (sans l'exécuter), guillemets simples retirés.
lire_var() {
  local ligne
  ligne="$(grep -E "^$1=" "$2" | tail -n 1 || true)"
  ligne="${ligne#*=}"
  ligne="${ligne#\'}"
  printf '%s' "${ligne%\'}"
}

# Prépare INSTANCE, DOSSIER et ENV_FICHIER pour une instance existante et cohérente.
charger_instance() {
  valider_nom "${1:-}"
  verifier_dossier_instances
  INSTANCE="$1"
  DOSSIER="$INSTANCES/$INSTANCE"
  ENV_FICHIER="$DOSSIER/instance.env"
  [ -f "$ENV_FICHIER" ] || erreur "instance inconnue : $INSTANCE (pas de $ENV_FICHIER)."
  [ "$(droits "$ENV_FICHIER")" = "600" ] ||
    erreur "$ENV_FICHIER doit avoir les droits 600 (chmod 600 \"$ENV_FICHIER\")."
  local client env
  client="$(lire_var CLIENT_ID "$ENV_FICHIER")"
  env="$(lire_var ENVIRONNEMENT "$ENV_FICHIER")"
  [ "$client-$env" = "$INSTANCE" ] ||
    erreur "$ENV_FICHIER annonce CLIENT_ID=$client et ENVIRONNEMENT=$env, incohérents avec l'instance $INSTANCE."
  # Une variable exportée dans le shell l'emporterait sur --env-file : on ne garde que celles du fichier.
  local cle
  for cle in $(grep -oE '^[A-Z_][A-Z0-9_]*=' "$ENV_FICHIER" | tr -d '='); do
    case "$cle" in
      PATH | HOME | USER | SHELL | DOCKER_HOST | DOCKER_CONTEXT) ;;
      INSTANCES | DEPOT | BRANCHE_IMPOSEE | DRY_RUN | MOTIF_NOM | INSTANCE | DOSSIER | ENV_FICHIER) ;;
      *) unset "$cle" ;;
    esac
  done
  unset COMPOSE_PROJECT_NAME COMPOSE_FILE COMPOSE_ENV_FILES
}

compose() {
  lancer docker compose -p "cockpit-$INSTANCE" \
    -f "$DEPOT/docker/docker-compose.prod.yml" -f "$DEPOT/docker/docker-compose.instance.yml" \
    --env-file "$ENV_FICHIER" "$@"
}

verifier_filevault() {
  local commande="${COCKPIT_FILEVAULT_CMD:-}"
  if [ -z "$commande" ]; then
    [ "$(uname -s)" = "Darwin" ] || return 0
    commande="fdesetup status"
  fi
  bash -c "$commande" 2>/dev/null | grep -q 'FileVault is On'
}

# Lit une réponse sur l'entrée standard (sans écho pour les secrets si terminal) ; non vide sauf si facultative.
demander() {
  local invite="$1" secret="${2:-}" facultatif="${3:-}" valeur=""
  if [ -n "$secret" ] && [ -t 0 ]; then
    read -r -s -p "$invite : " valeur || true
    echo >&2
  else
    [ -t 0 ] && printf '%s : ' "$invite" >&2
    read -r valeur || true
  fi
  [ -n "$valeur" ] || [ -n "$facultatif" ] || erreur "réponse vide pour « $invite »."
  case "$valeur" in *"'"*) erreur "« $invite » ne doit pas contenir d'apostrophe droite (')." ;; esac
  printf '%s' "$valeur"
}

secret_b64() {
  openssl rand -base64 48 | tr -d '\n'
}

cmd_creer() {
  local nom="${1:-}" option="${2:-}"
  valider_nom "$nom"
  [ $# -le 2 ] || usage
  case "$option" in "" | --sans-filevault) ;; *) usage ;; esac
  if ! verifier_filevault; then
    if [ "$option" = "--sans-filevault" ]; then
      echo "AVERTISSEMENT : disque non chiffré (FileVault inactif). Installation d'essai uniquement," \
        "sans aucune donnée réelle de client." >&2
    else
      erreur "FileVault n'est pas actif : activez le chiffrement du disque avant d'héberger des données de client (ou --sans-filevault pour un essai sans données réelles)."
    fi
  fi
  verifier_dossier_instances
  local dossier="$INSTANCES/$nom"
  [ ! -e "$dossier" ] || erreur "l'instance $nom existe déjà ($dossier) : rien n'est modifié."
  [ -d "$INSTANCES" ] || mkdir -p -m 700 "$INSTANCES"
  mkdir -m 700 "$dossier" || erreur "impossible de créer $dossier."
  local temporaire="$dossier/instance.env.partiel"
  # En cas d'échec (réponse manquante…), on ne laisse pas de dossier à moitié créé.
  # Chemins figés dans le piège au moment où il est posé : sous bash 5, le piège EXIT s'exécute
  # après la sortie de la fonction, quand ses variables locales n'existent plus.
  # shellcheck disable=SC2064
  trap "rm -f $(printf '%q' "$temporaire"); rmdir $(printf '%q' "$dossier") 2>/dev/null || true" EXIT

  local client="${nom%-*}" environnement="${nom##*-}"
  local client_nom app_url dbx_cle dbx_secret dbx_jeton smtp expediteur tunnel
  client_nom="$(demander 'CLIENT_NOM (nom affiché, ex. Idéal Audition)')"
  app_url="$(demander "APP_URL (ex. https://$nom.exemple.fr)")"
  case "$app_url" in https://*) ;; *) erreur "APP_URL doit commencer par https://" ;; esac
  dbx_cle="$(demander DROPBOX_APP_KEY)"
  dbx_secret="$(demander DROPBOX_APP_SECRET secret)"
  dbx_jeton="$(demander DROPBOX_REFRESH_TOKEN secret)"
  smtp="$(demander 'MAIL_SMTP_URL (ex. smtp://utilisateur:mot-de-passe@hote:587)' secret)"
  expediteur="$(demander 'MAIL_EXPEDITEUR (ex. Cockpit <cockpit@exemple.fr>)')"
  tunnel="$(demander 'TUNNEL_TOKEN (Cloudflare Tunnel)' secret)"
  # Copie des sauvegardes hors du PC (stockage objet S3 via rclone) : facultative, Entrée pour passer.
  local copie_cmd copie_endpoint copie_cle copie_secret
  copie_cmd="$(demander 'SAUVEGARDE_COPIE_CMD (facultatif, reçoit le chemin du fichier en dernier argument ; Entrée pour passer)' '' facultatif)"
  copie_endpoint="$(demander 'RCLONE_CONFIG_HORS_ENDPOINT (facultatif)' '' facultatif)"
  copie_cle="$(demander 'RCLONE_CONFIG_HORS_ACCESS_KEY_ID (facultatif)' '' facultatif)"
  copie_secret="$(demander 'RCLONE_CONFIG_HORS_SECRET_ACCESS_KEY (facultatif)' secret facultatif)"

  (
    umask 077
    cat >"$temporaire" <<EOF
# Instance $nom — créée le $(date -u +%Y-%m-%dT%H:%M:%SZ) par scripts/instance.sh. Ne jamais copier dans le dépôt.
CLIENT_ID='$client'
CLIENT_NOM='$client_nom'
ENVIRONNEMENT='$environnement'
APP_URL='$app_url'
TUNNEL_TOKEN='$tunnel'
POSTGRES_PASSWORD='$(openssl rand -hex 32)'
SESSION_SECRET='$(secret_b64)'
PSEUDONYMISATION_CLE='$(secret_b64)'
SAUVEGARDE_CLE='$(secret_b64)'
DROPBOX_APP_KEY='$dbx_cle'
DROPBOX_APP_SECRET='$dbx_secret'
DROPBOX_REFRESH_TOKEN='$dbx_jeton'
MAIL_SMTP_URL='$smtp'
MAIL_EXPEDITEUR='$expediteur'
SAUVEGARDE_COPIE_CMD='$copie_cmd'
RCLONE_CONFIG_HORS_ENDPOINT='$copie_endpoint'
RCLONE_CONFIG_HORS_ACCESS_KEY_ID='$copie_cle'
RCLONE_CONFIG_HORS_SECRET_ACCESS_KEY='$copie_secret'
EOF
  )
  chmod 600 "$temporaire"
  mv "$temporaire" "$dossier/instance.env"
  trap - EXIT

  echo "Instance $nom créée : $dossier/instance.env (droits 600)."
  echo "RAPPEL : copiez PSEUDONYMISATION_CLE et SAUVEGARDE_CLE dans le gestionnaire de mots de passe :"
  echo "sans elles, les codes de dossier et les sauvegardes sont irrécupérables."
  [ -n "$copie_cmd" ] ||
    echo "AVERTISSEMENT : aucune copie des sauvegardes hors du PC (SAUVEGARDE_COPIE_CMD vide) : à configurer avant d'y mettre de vraies données."
  echo "Ensuite : scripts/instance.sh deployer $nom"
}

cmd_deployer() {
  [ $# -eq 1 ] || usage
  charger_instance "$1"
  deployer
}

deployer() {
  mettre_a_jour_depot
  compose up -d --build
}

# Branche déployée : COCKPIT_BRANCHE si défini, sinon prod pour une instance -prod et test pour -dev et -test.
branche_instance() {
  if [ -n "$BRANCHE_IMPOSEE" ]; then
    printf '%s' "$BRANCHE_IMPOSEE"
  elif [ "${INSTANCE##*-}" = prod ]; then
    printf 'prod'
  else
    printf 'test'
  fi
}

mettre_a_jour_depot() {
  lancer git -C "$DEPOT" fetch
  lancer git -C "$DEPOT" checkout "$(branche_instance)"
  lancer git -C "$DEPOT" pull --ff-only
}

# Vrai si le conteneur sauvegarde de l'instance tourne (en DRY_RUN : commande affichée, supposé vrai).
sauvegarde_demarree() {
  if [ "$DRY_RUN" = "1" ]; then
    compose ps --status running --services
    return 0
  fi
  compose ps --status running --services 2>/dev/null | grep -qx sauvegarde
}

cmd_admin() {
  [ $# -ge 4 ] || {
    valider_nom "${1:-}"
    erreur "usage : scripts/instance.sh admin <instance> <e-mail> <prénom> <nom>"
  }
  charger_instance "$1"
  shift
  # L'image de l'application (runner) n'a ni tsx ni scripts : on passe par la cible migrator (sources complètes).
  compose run --rm --no-deps --build migrate pnpm admin:creer "$@"
}

cmd_sauvegarder() {
  [ $# -eq 1 ] || usage
  charger_instance "$1"
  compose exec -T sauvegarde sauvegarder.sh
}

cmd_reinitialiser() {
  [ $# -eq 1 ] || usage
  charger_instance "$1"
  echo "ATTENTION : la réinitialisation efface la base et le stockage Dropbox de $INSTANCE (et seulement elle)." >&2
  local reponse=""
  [ -t 0 ] && printf 'Retapez le nom exact de l’instance pour confirmer : ' >&2
  IFS= read -r reponse || true
  [ "$reponse" = "$INSTANCE" ] || erreur "confirmation incorrecte : aucune action effectuée."

  local client env copie sortie dump
  client="$(lire_var CLIENT_ID "$ENV_FICHIER")"
  env="$(lire_var ENVIRONNEMENT "$ENV_FICHIER")"
  copie="$DOSSIER/sauvegardes-$(date -u +%Y%m%dT%H%M%SZ)"

  # Tout ce qui peut échouer sans dommage passe avant l'effacement : dépôt à jour, sauvegarde, copie vérifiée.
  mettre_a_jour_depot
  sauvegarde_demarree ||
    erreur "L'installation doit être démarrée pour être sauvegardée avant réinitialisation : lancez d'abord scripts/instance.sh deployer $INSTANCE"
  sortie="$(compose exec -T sauvegarde sauvegarder.sh)"
  printf '%s\n' "$sortie"
  # down -v supprime aussi le volume des sauvegardes : on en garde une copie (chiffrée) dans le dossier de l'instance.
  lancer mkdir -m 700 "$copie"
  compose cp sauvegarde:/sauvegardes/. "$copie/"
  if [ "$DRY_RUN" != "1" ]; then
    dump="$(printf '%s\n' "$sortie" | sed -n 's/.*\(cockpit-[0-9]\{8\}-[0-9]\{6\}\.dump\.enc\).*/\1/p' | tail -n 1)"
    [ -n "$dump" ] && [ -s "$copie/$dump" ] ||
      erreur "la sauvegarde de ce jour (${dump:-introuvable}) n'a pas été copiée dans $copie : réinitialisation abandonnée, rien n'a été effacé."
    echo "Sauvegarde copiée : $copie/$dump"
  fi
  # Plus aucune écriture dans la base ni dans Dropbox pendant l'effacement (envois, tâches de nuit).
  compose stop app worker
  compose run --rm --no-deps --build migrate pnpm stockage:vider "$client/$env"
  compose down -v
  compose up -d --build
  echo "Réinitialisation de $INSTANCE terminée. Sauvegardes conservées dans $copie."
}

cmd_etat() {
  [ $# -eq 0 ] || usage
  verifier_dossier_instances
  [ -d "$INSTANCES" ] || {
    echo "Aucune instance ($INSTANCES n'existe pas)."
    return 0
  }
  local d nom trouve=0
  for d in "$INSTANCES"/*/; do
    [ -d "$d" ] || continue
    nom="$(basename "$d")"
    if ! [[ "$nom" =~ $MOTIF_NOM ]] || [ ! -f "$d/instance.env" ]; then
      echo "$nom : ignoré (nom invalide ou instance.env absent)"
      continue
    fi
    trouve=1
    (
      charger_instance "$nom"
      echo "== $nom — $(lire_var APP_URL "$ENV_FICHIER")"
      compose ps --format 'table {{.Service}}\t{{.State}}\t{{.Status}}' || true
    ) || true
  done
  [ "$trouve" = 1 ] || echo "Aucune instance dans $INSTANCES."
}

commande="${1:-}"
[ $# -gt 0 ] && shift
case "$commande" in
  creer) cmd_creer "$@" ;;
  deployer) cmd_deployer "$@" ;;
  admin) cmd_admin "$@" ;;
  sauvegarder) cmd_sauvegarder "$@" ;;
  reinitialiser) cmd_reinitialiser "$@" ;;
  etat) cmd_etat "$@" ;;
  *) usage ;;
esac
