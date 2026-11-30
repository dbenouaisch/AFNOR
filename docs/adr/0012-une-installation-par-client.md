# ADR 0012 : une installation par client

Date : 30/11/2026. Statut : appliqué (construction) ; l'essai réel sur le PC reste à faire et la validation du DPO d'Idéal est un préalable aux vraies données.

## Contexte

Le Cockpit a été construit pour Idéal Audition. Un 2ᵉ client, d'un autre métier, est en vue. Idéal doit d'abord tester l'application depuis Internet, avec quelques personnes du siège et de **vraies données**, sur une installation Docker hébergée sur le Mac du propriétaire du projet. Rien n'est encore déployé en production.

## Décision

**Une installation isolée par client et par environnement** : son propre projet Docker Compose (`cockpit-<client>-<env>`, ex. `cockpit-ideal-test`), sa base PostgreSQL, son worker, ses sauvegardes, son ClamAV, ses secrets et son tunnel.

- **Identité** : `CLIENT_ID`, `CLIENT_NOM`, `ENVIRONNEMENT` (`src/lib/instance.ts`), obligatoires en production. Le nom du client affiché vient de `CLIENT_NOM`, plus d'une valeur écrite en dur.
- **Stockage** : racine Dropbox `/cockpit-nf518/<CLIENT_ID>/<ENVIRONNEMENT>/`. La sonde et la réconciliation de nuit ne regardent que cette racine. Un seul compte applicatif Dropbox peut servir à toutes les installations ; pour des données proches de la santé, une application Dropbox par client avec l'accès « App folder » est recommandée (`docs/exploitation.md`).
- **Compose** : `docker/docker-compose.prod.yml` reste utilisable seul pour un client unique (`name: ${COMPOSE_PROJECT_NAME:-cockpit-nf518}`, aucune option `-p` nécessaire). La surcouche `docker/docker-compose.instance.yml` retire les ports publiés, fait écouter Caddy en HTTP sur `:80`, ajoute `cloudflared` (`TUNNEL_TOKEN`) et donne au conteneur `migrate` l'environnement des scripts d'exploitation. Dans Cloudflare, le nom d'hôte public pointe vers `http://caddy:80`.
- **Exploitation** : `scripts/instance.sh` (créer, déployer, admin, sauvegarder, réinitialiser, état). Les secrets de chaque installation sont dans `~/cockpit-instances/<instance>/instance.env` (droits 600, hors dépôt et hors dossier synchronisé). Le script agit toujours sur le seul projet de l'instance nommée.
- **Accès** : Cloudflare Tunnel (aucun port ouvert sur le Mac) et **Cloudflare Access obligatoire**, avec une liste d'adresses e-mail admises une par une.
- **Branches** : `main` reçoit les PR (sessions Claude Code sur claude.ai, CI verte) ; `test` est ce qui tourne sur le PC. `scripts/instance.sh` déploie `prod` pour une instance `-prod` et `test` pour `-dev` et `-test` ; toutes les instances partagent un seul clone du dépôt.
- **Disque** : FileVault contrôlé à la création d'une instance (`--sans-filevault` réservé aux essais sans donnée réelle).
- **Remise à neuf** : sauvegarde chiffrée copiée dans le dossier de l'instance et vérifiée, arrêt de `app` et `worker`, puis le dossier Dropbox de l'installation est supprimé (pas renommé), puis volumes supprimés et redémarrage à neuf.

## Alternatives écartées

- **Une seule installation multi-locataires** : toucher toutes les requêtes, les droits et le stockage pour isoler les clients ; risque de fuite entre clients, et sauvegardes, clés et suppression non séparables. Disproportionné pour deux clients.
- **Une base par client dans un PostgreSQL partagé** : isole mal les secrets, les sauvegardes et les mises à jour, et crée un point de défaillance commun pour peu d'économie.
- **Ports ouverts sur la box du PC** : expose le Mac à Internet, adresse IP et certificats à gérer. Le tunnel sortant évite tout cela.
- **VPN** : demande d'installer et d'administrer un client chez chaque testeur du siège ; Cloudflare Access (code reçu par e-mail) suffit.

## Conséquences

- **Mémoire** : environ 4 Go par installation (ClamAV seul demande 1,5 à 3 Go) ; deux installations complètes demandent environ 8 Go à Docker.
- **Pas de haute disponibilité** : le PC est un poste unique ; s'il dort, redémarre ou perd Internet, l'installation est indisponible. Acceptable pour un essai, pas pour la production.
- **Cloudflare voit passer le trafic** : à mentionner à Idéal.
- **Données réelles sur un PC** : l'hébergement de test sur ce PC (décision « pas d'HDS » non confirmée par écrit) doit être validé par Idéal et son DPO **avant** de charger des vraies données ; bloquant pour les données, pas pour la construction.
- **Réinitialisation** : les fichiers Dropbox supprimés ne sont **pas** sauvegardés par le script (seule la conservation des fichiers supprimés de Dropbox s'applique). Les sauvegardes copiées restent à côté de `instance.env` : à effacer quand elles ne servent plus.
- La production future sur OVH reprend le même mécanisme avec `ENVIRONNEMENT=prod` et une branche `prod`.

## Différé

- **Logo par client** : `public/logo.png` et `src/app/icon.png` restent ceux d'Idéal Audition pour toutes les installations. Un logo par client (fichier choisi par `CLIENT_ID` ou fourni par l'installation) est à faire dans le projet du deuxième client.
