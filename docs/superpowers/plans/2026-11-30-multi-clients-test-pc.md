# Une installation par client et un environnement de test sur le PC : plan de mise en œuvre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Faire tourner plusieurs installations isolées du cockpit (une par client et par environnement) sur une même machine Docker, accessibles par Cloudflare Tunnel, avec le nom du client réglable et un script d'exploitation.

**Architecture :** Chaque installation est un projet Docker Compose distinct (`-p cockpit-<instance>`) avec son fichier `instance.env`. L'application lit son identité (`CLIENT_ID`, `CLIENT_NOM`, `ENVIRONNEMENT`) dans un module unique `src/lib/instance.ts`. Le stockage Dropbox est rangé sous `/cockpit-nf518/<CLIENT_ID>/<ENVIRONNEMENT>/`. Un fichier compose complémentaire ajoute `cloudflared` et retire les ports publiés de Caddy. `scripts/instance.sh` pilote le tout.

**Tech Stack :** Next.js 16, TypeScript, Prisma 7, PostgreSQL 16, Vitest (`pnpm test`, `pnpm test:integration`), Docker Compose, Caddy 2, `cloudflare/cloudflared`, bash.

**Spec :** `docs/superpowers/specs/2026-11-30-multi-clients-test-pc-design.md` (copié depuis le dossier Afnor à la tâche 1).

## Global Constraints

- Tout en français (code métier, libellés, messages, commentaires).
- Aucune nouvelle dépendance npm.
- Toute lecture de `process.env` passe par un module validé par zod (règle de `src/lib/env.ts`).
- `CLIENT_ID` : `^[a-z][a-z0-9-]{1,29}$`. `ENVIRONNEMENT` : `dev` | `test` | `prod`. Nom d'instance = `<CLIENT_ID>-<ENVIRONNEMENT>` ; projet Compose = `cockpit-<instance>`.
- En `NODE_ENV=production`, `CLIENT_ID`, `CLIENT_NOM` et `ENVIRONNEMENT` sont obligatoires (démarrage refusé sinon). Hors production, défauts : `ideal`, `Idéal Audition`, `dev` (ou `test` sous Vitest).
- Racine de stockage : `/cockpit-nf518/<CLIENT_ID>/<ENVIRONNEMENT>/`.
- Aucun port publié par une installation lancée par `instance.sh` ; seul `cloudflared` sort (connexion sortante).
- Le déploiement mono-client documenté dans `docs/exploitation.md` (Caddy sur 80/443) reste fonctionnel.
- `instance.env` et les volumes vivent dans `~/cockpit-instances/<instance>/`, jamais dans le dépôt ni dans Google Drive ; `instance.env` en droits `600`.
- Le chiffrement de sel `'cockpit-nf518'` de `src/lib/auth/chiffrement.ts` ne change pas (sinon les doubles facteurs existants cassent).
- Aucun push ni création de branche distante sans accord explicite du propriétaire.

## Review Focus

1. **Remise à neuf de la mauvaise installation** : `reinitialiser ideal-test` ne doit jamais toucher `clientb-test` ni une instance au nom proche. Test : tâche 5, `refuse si la confirmation ne correspond pas exactement` et `n'agit que sur -p cockpit-<instance>`.
2. **Ancienne racine de stockage** : un document écrit avant ce changement (`/cockpit-nf518/prod/…`) ne doit pas être compté comme « fichier sans fiche » d'un client ni supprimé. Test : tâche 2, `la réconciliation ignore les clés hors de l'espace du client`.
3. **Variable d'identité manquante en production** : démarrage refusé avec un message qui nomme la variable, plutôt qu'un client affiché « undefined ». Test : tâche 1, `refuse la production sans CLIENT_NOM`.
4. **Nom de client avec caractères HTML** (« L'Oreille & Co ») dans les courriels : il doit être échappé dans la version HTML. Test : tâche 3, `échappe le nom du client dans le courriel HTML`.
5. **Instance inexistante ou nom invalide passé au script** (`../x`, `Ideal`, vide) : refus avant toute commande Docker. Test : tâche 5, `refuse un nom d'instance invalide`.

---

### Task 1 : Identité de l'installation

**Files :**

- Create : `src/lib/instance.ts`, `src/lib/instance.test.ts`
- Modify : `.env.example`, `docker/prod.env.example`
- Copy : la conception et ce plan dans `docs/superpowers/specs/` et `docs/superpowers/plans/`

**Interfaces :**

- Produces :
  - `type Identite = { clientId: string; clientNom: string; environnement: 'dev' | 'test' | 'prod' }`
  - `parseIdentite(source: Record<string, string | undefined>): Identite`
  - `getIdentite(): Identite` (lecture paresseuse et mise en cache, comme `getEnv()`)
  - `nomInstance(i: Identite): string` → `` `${clientId}-${environnement}` ``

- [ ] **Step 1 : Écrire les tests**
  - `défauts hors production` : `parseIdentite({ NODE_ENV: 'development' })` → `{ clientId: 'ideal', clientNom: 'Idéal Audition', environnement: 'dev' }` ; avec `NODE_ENV: 'test'` → `environnement: 'test'`.
  - `lit les variables` : `{ NODE_ENV:'production', CLIENT_ID:'clientb', CLIENT_NOM:'Client B', ENVIRONNEMENT:'test' }` → valeurs identiques.
  - `refuse la production sans CLIENT_NOM` : lève une erreur dont le message contient `CLIENT_NOM` (idem `CLIENT_ID`, `ENVIRONNEMENT`).
  - `refuse un CLIENT_ID invalide` : `'Ideal'`, `'i'`, `'ideal/test'`, `'-x'` lèvent une erreur.
  - `nomInstance` → `'clientb-test'`.
- [ ] **Step 2 : Lancer** `pnpm test src/lib/instance.test.ts` → échec (module absent).
- [ ] **Step 3 : Implémenter `src/lib/instance.ts`** avec zod, dans le style de `src/lib/env.ts`.
- [ ] **Step 4 : Lancer** `pnpm test src/lib/instance.test.ts` → succès.
- [ ] **Step 5 :** ajouter `CLIENT_ID`, `CLIENT_NOM`, `ENVIRONNEMENT` commentés dans `.env.example` et `docker/prod.env.example` ; copier conception et plan dans `docs/superpowers/`.
- [ ] **Step 6 : Commit** `feat(instance): identité de l'installation (client, nom, environnement)`

### Task 2 : Stockage rangé par client

**Files :**

- Modify : `src/lib/stockage/index.ts`, `src/lib/stockage/cles.ts`, `src/lib/stockage/sante.ts:58`, `src/lib/taches/service.ts:31,38`, `src/lib/documents/contexte.ts:12`, `scripts/verifier-stockage.ts`
- Test : `src/lib/stockage/sante.test.ts`, `src/lib/stockage/stockage.test.ts`, `src/lib/imports/service.integration.test.ts:188`

**Interfaces :**

- Consumes : `parseIdentite` (tâche 1).
- Produces :
  - `espaceStockage(source?: Record<string, string | undefined>): string` → `` `${clientId}/${environnement}` `` ; **remplace** `environnementStockage` (renommer tous les appelants).
  - `racineEspace(espace: string): string` dans `cles.ts` → `` `${RACINE_STOCKAGE}/${espace}/` ``. Les fonctions `cle*`/`prefixe*` gardent leur signature, leur premier paramètre s'appelle désormais `espace`.

- [ ] **Step 1 : Mettre à jour les tests**
  - `espaceStockage({ NODE_ENV:'production', CLIENT_ID:'ideal', CLIENT_NOM:'x', ENVIRONNEMENT:'test' })` → `'ideal/test'`.
  - `cleDocument('ideal/test','c1','d1',2)` → `'/cockpit-nf518/ideal/test/documents/c1/d1/v2'`.
  - `la réconciliation ignore les clés hors de l'espace du client` : avec une fiche `/cockpit-nf518/prod/documents/a/b/v1` et une autre `/cockpit-nf518/clientb/test/…`, la réconciliation de `ideal/test` ne les compte ni en manquants ni en orphelins.
  - Adapter les attentes existantes (`/cockpit-nf518/test/…` → `/cockpit-nf518/ideal/test/…`).
- [ ] **Step 2 : Lancer** `pnpm test src/lib/stockage` → échec.
- [ ] **Step 3 : Implémenter** ; `sante.ts` filtre avec `racineEspace(espace)` au lieu de la chaîne en dur ; `verifier-stockage.ts` écrit sous `racineEspace(espaceStockage())`.
- [ ] **Step 4 : Lancer** `pnpm test` puis `pnpm test:integration` (base de test lancée par `docker compose -f docker/docker-compose.yml up -d db`) → succès.
- [ ] **Step 5 : Commit** `feat(stockage): racine Dropbox par client et environnement`

### Task 3 : Nom du client réglable partout

**Files :**

- Modify : `src/app/layout.tsx` (titre par défaut et `title.template`), les 34 fichiers de `src/app` qui contiennent « Idéal Audition » (`grep -rln "Idéal Audition" src`), `src/lib/auth/mfa.ts:9`, `src/lib/franchises/service.ts:23`, `src/lib/equipe/gerants.ts:121,194`, `src/lib/equipe/courrier-invitation.ts:36-78`
- Create : `src/lib/marque.test.ts`

**Interfaces :**

- Consumes : `getIdentite()` (tâche 1).
- Produces : dans `src/lib/instance.ts`, `titreApplication(): string` → `` `${clientNom} · Qualité` `` et `emetteurMfa(): string` → `` `${clientNom} Qualité` ``.

Règles : le layout racine exporte `generateMetadata()` avec `title: { default: titreApplication(), template: `%s · ${titreApplication()}` }` ; chaque page ne déclare plus que son libellé (`title: 'Alertes'`). Les textes visibles (`<span>`, en-tête `(application)/layout.tsx:82`) lisent `getIdentite().clientNom`. Les courriels reçoivent le nom en paramètre (`nomClient` ajouté aux entrées de `courrier-invitation.ts`), jamais lu en dur. La lecture de l'identité se fait à l'exécution, jamais au build (`next build` tourne sans ces variables).

- [ ] **Step 1 : Écrire les tests**
  - `marque.test.ts` : `aucun nom de client écrit en dur` — parcourt `src/` (hors `*.test.ts` et `src/lib/instance.ts`) et attend zéro occurrence de `Idéal Audition` et `idealaudition`.
  - `courrier-invitation` : `utilise le nom du client` (texte contient `Client B`) et `échappe le nom du client dans le courriel HTML` (`L'Oreille & Co` → `L&#39;Oreille &amp; Co` ou l'échappement déjà utilisé par `echapper`).
  - `mfa` : l'URL `otpauth://` contient l'émetteur `Client B Qualité` encodé quand `CLIENT_NOM='Client B'`.
- [ ] **Step 2 : Lancer** `pnpm test` → échecs attendus sur ces tests.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 : Lancer** `pnpm test`, `pnpm lint`, `pnpm build` (sans `CLIENT_*` dans l'environnement : le build doit réussir) → succès.
- [ ] **Step 5 : Commit** `feat(marque): nom du client lu dans la configuration`

### Task 4 : Compose paramétré et tunnel Cloudflare

**Files :**

- Modify : `docker/docker-compose.prod.yml`, `docker/Caddyfile`
- Create : `docker/docker-compose.instance.yml`

**Interfaces :**

- Produces : lancement d'une instance =
  `docker compose -p cockpit-<instance> -f docker/docker-compose.prod.yml -f docker/docker-compose.instance.yml --env-file <dossier>/instance.env up -d --build`
  Variables nouvelles attendues dans `instance.env` : `CLIENT_ID`, `CLIENT_NOM`, `ENVIRONNEMENT`, `TUNNEL_TOKEN`.

Décisions :

- `docker-compose.prod.yml` : supprimer `name: cockpit-nf518` ; passer `CLIENT_ID`, `CLIENT_NOM`, `ENVIRONNEMENT` (obligatoires, syntaxe `:?`) à `app` et `worker`. Le mono-client se lance alors avec `-p cockpit-nf518` (documenté tâche 6).
- `Caddyfile` : adresse de site `{$CADDY_SITE:{$DOMAIN:localhost}}`.
- `docker-compose.instance.yml` : pour `caddy`, `ports: !reset []` et `environment: CADDY_SITE: ":80"` ; nouveau service `cloudflared` (image `cloudflare/cloudflared:latest`, `command: tunnel --no-autoupdate run`, `environment: TUNNEL_TOKEN: ${TUNNEL_TOKEN:?…}`, `restart: unless-stopped`, `depends_on: caddy`). Dans Cloudflare, le nom d'hôte public de l'instance pointe vers `http://caddy:80`.

- [ ] **Step 1 : Vérifier la configuration fusionnée** avec un `instance.env` d'essai (valeurs factices) :
      `docker compose -p cockpit-essai-test -f docker/docker-compose.prod.yml -f docker/docker-compose.instance.yml --env-file /tmp/essai.env config`
      Attendu : aucun `published:` dans la sortie, service `cloudflared` présent, `CLIENT_ID` transmis à `app` et `worker`.
- [ ] **Step 2 : Vérifier le mono-client** : même commande sans le fichier `instance` et avec `-p cockpit-nf518` → Caddy publie `80` et `443`.
- [ ] **Step 3 : Vérifier l'isolement** : `config --volumes` de deux projets (`cockpit-a-test`, `cockpit-b-test`) → noms de volumes préfixés différemment.
- [ ] **Step 4 : Commit** `feat(docker): instances multiples derrière Cloudflare Tunnel`

### Task 5 : Script d'exploitation `scripts/instance.sh`

**Files :**

- Create : `scripts/instance.sh` (exécutable, `set -euo pipefail`), `scripts/vider-stockage.ts`, `scripts/instance.test.ts`
- Modify : `package.json` (script `stockage:vider`)

**Interfaces :**

- Consumes : la commande Compose de la tâche 4 ; `espaceStockage()`, `racineEspace()` (tâche 2) ; `pnpm admin:creer <email> <prénom> <nom>` (existant).
- Produces :
  - `instance.sh creer|deployer|admin|sauvegarder|reinitialiser|etat [<instance>] [args]`
  - Variables lues : `COCKPIT_INSTANCES` (défaut `~/cockpit-instances`), `COCKPIT_DEPOT` (défaut : racine du dépôt du script), `COCKPIT_BRANCHE` (défaut `test`), `DRY_RUN=1` (affiche les commandes docker/git au lieu de les lancer ; utilisé par les tests).
  - `scripts/vider-stockage.ts` : supprime tous les objets sous `racineEspace(espaceStockage())` via `StorageService.list` + `delete` ; refuse si l'espace est vide ou ne contient pas exactement un `/`.

Comportement :

- `creer <instance>` : sur macOS, refuse si `fdesetup status` ne contient pas `FileVault is On` (contournable par `--sans-filevault` pour un essai sans vraies données, avec avertissement) ; valide le nom (`^[a-z][a-z0-9-]{1,29}-(dev|test|prod)$`), refuse si le dossier existe, crée le dossier, écrit `instance.env` (droits 600) avec secrets générés par `openssl rand` (`POSTGRES_PASSWORD` en hex, `SESSION_SECRET`, `PSEUDONYMISATION_CLE`, `SAUVEGARDE_CLE`), `CLIENT_ID` et `ENVIRONNEMENT` tirés du nom, puis demande `CLIENT_NOM`, `APP_URL`, `DROPBOX_*`, `MAIL_*`, `TUNNEL_TOKEN`. Affiche un rappel : copier `PSEUDONYMISATION_CLE` et `SAUVEGARDE_CLE` dans le gestionnaire de mots de passe.
- `deployer <instance>` : `git -C $COCKPIT_DEPOT fetch` + `checkout $COCKPIT_BRANCHE` + `pull --ff-only`, puis la commande Compose `up -d --build`.
- `admin <instance> <email> <prénom> <nom>` : `docker compose … run --rm app pnpm admin:creer …` (ou la cible qui contient les scripts ; à confirmer dans le `Dockerfile`).
- `sauvegarder <instance>` : déclenche une sauvegarde immédiate dans le conteneur `sauvegarde` (point d'entrée existant de `docker/sauvegarde`).
- `reinitialiser <instance>` : demande de retaper le nom exact ; sinon arrêt sans rien faire. Puis `sauvegarder`, `stockage:vider` dans un conteneur `app` éphémère, `down -v` sur ce seul projet, `deployer`.
- `etat` : liste les dossiers de `$COCKPIT_INSTANCES` avec `docker compose -p … ps --format` et `APP_URL`.

- [ ] **Step 1 : Écrire les tests** (`scripts/instance.test.ts`, Vitest, lance `bash scripts/instance.sh` avec `DRY_RUN=1` et `COCKPIT_INSTANCES` dans un dossier temporaire) :
  - `refuse un nom d'instance invalide` : `../x`, `Ideal-test`, `ideal`, `''` → code de sortie ≠ 0, aucune ligne `docker` affichée.
  - `refuse une instance inconnue` pour `deployer`.
  - `creer écrit un instance.env en 600 avec CLIENT_ID et ENVIRONNEMENT tirés du nom` (entrées fournies sur stdin).
  - `n'agit que sur -p cockpit-<instance>` : chaque commande docker affichée contient `-p cockpit-ideal-test` et aucune autre valeur de `-p`.
  - `refuse si la confirmation ne correspond pas exactement` : `reinitialiser ideal-test` avec `ideal-tes` puis `IDEAL-TEST` sur stdin → aucune commande `down -v`.
  - `vider-stockage refuse un espace sans client` (test unitaire de la fonction exportée par `vider-stockage.ts`, avec `MemoireStorageService`).
- [ ] **Step 2 : Lancer** `pnpm test scripts/instance.test.ts` → échec.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 : Lancer** `pnpm test`, puis `shellcheck scripts/instance.sh` s'il est installé → succès.
- [ ] **Step 5 : Commit** `feat(exploitation): script instance.sh (créer, déployer, réinitialiser…)`

### Task 6 : Documentation, ADR et essai réel sur le PC

**Files :**

- Create : `docs/adr/0012-une-installation-par-client.md`
- Modify : `docs/exploitation.md` (section « Installations par client sur une machine Docker »), `README` ou `AGENTS.md` si une commande de lancement y figure

- [ ] **Step 1 : Rédiger l'ADR** : contexte (2ᵉ client, test chez Idéal sur PC), décision (une installation par client, Compose + `instance.sh` + Cloudflare Tunnel), alternatives écartées (multi-locataires, une base par client dans un PostgreSQL partagé, ports ouverts, VPN), conséquences (mémoire ≈4 Go par instance, pas de haute disponibilité).
- [ ] **Step 2 : Documenter** dans `exploitation.md` : prérequis du Mac (FileVault, veille désactivée pendant les tests, mémoire Docker), création du tunnel et de la règle Cloudflare Access (liste d'adresses une par une), les six commandes, la nouvelle commande mono-client avec `-p cockpit-nf518`, et le point DPO à valider avant d'y mettre de vraies données.
- [ ] **Step 3 : Lancer** `pnpm format:check`, `pnpm lint`, `pnpm test` → succès.
- [ ] **Step 4 : Commit** `docs: installations par client et environnement de test`
- [ ] **Step 5 : Demander au propriétaire** l'accord pour pousser la branche et ouvrir la PR vers `main`, puis pour créer la branche `test` à partir de `main` une fois fusionnée.
- [ ] **Step 6 : Essai réel (avec le propriétaire, sur le PC)** : `instance.sh creer ideal-test` → `deployer` → `admin` → ouvrir `https://ideal-test.<domaine>` derrière Cloudflare Access → déposer un fichier (ClamAV réel, Dropbox réel sous `/cockpit-nf518/ideal/test/`) → `pnpm stockage:verifier` dans le conteneur. Bloqué tant que le domaine, le tunnel, l'application Dropbox et le SMTP ne sont pas prêts : le noter comme restant si c'est le cas.
