# CLAUDE.md — Cockpit Qualité NF518 (Idéal Audition)

Application web métier interne : suivi de conformité NF518 de 95 centres d'audioprothèse (exports Cosium/Wizzville, scores, alertes, actions, audits, preuves).
~90 utilisateurs internes. Documents stockés sur Dropbox (compte applicatif unique, API côté serveur ; les utilisateurs ne voient jamais Dropbox).
**Référence unique : `SPEC.md`** (rôles, modèle, workflows, écrans, lots). Le prototype visuel est dans `prototype/` (lecture seule).

## État du projet
`SPEC.md` validé. **Lots 0 (fondations), 1 (comptes, rôles, périmètres), 2 (réseau et référentiel), 3 (documents), 4 (équipe et invitations), 5 (imports, format provisoire) et 6 (évaluation et scores, sur données simulées) réalisés** : squelette Next.js, PostgreSQL + Prisma, kit d'interface (`/demo`), Docker + Caddy, CI ; puis modèle utilisateurs/affectations, module de droits (`src/lib/droits`, matrice 2.2), authentification par mot de passe, filtrage par centre côté serveur (`src/lib/acces`), connexion, coquille et seed de démonstration ; puis référentiel officiel NF 518 r6 (`src/lib/referentiel`: 8 critères, 29 engagements, barème des statuts réglable), liste des centres et administration minimale (`/centres`, `/administration`). puis documents (`src/lib/documents`, `src/lib/stockage` : StorageService mémoire, disque local et Dropbox ; droits `canAccessDocument` ; dépôt, versions, relais de flux, journal des ouvertures ; écran `/centres/[id]/documents`). puis équipe et invitations (`src/lib/equipe`, `src/lib/courrier`, `src/lib/notifications` : invitation par jeton haché, acceptation, matrice personne × centre, courrier fichier/SMTP, notifications ; écrans `/equipe`, `/invitation/[jeton]`, `/bienvenue`, `/notifications` ; ADR 0005). puis évaluation et scores (`src/lib/scores` : calculs, moteur nocturne `pnpm evaluer`, lecture par périmètre ; `src/lib/referentiel/regles-prototype.ts` ; données **simulées** en développement ; écrans `/reseau`, `/mes-centres`, `/centres/[id]` ; ADR 0006). puis imports (`src/lib/imports` : dépôt manuel par le siège, lecteur **provisoire** à liste blanche de colonnes, pseudonymisation HMAC avant stockage, statuts, rapprochement Cosium/Wizzville, surveillance des exports manquants lancée par `pnpm evaluer` ; écran `/imports` ; vraies `Mesure` ; ADR 0007) : **le format des fichiers est un format d'échange provisoire**, les vrais exports Cosium/Wizzville n'ayant pas été fournis. puis le lot 10, **sans déploiement réel** : double facteur TOTP obligatoire pour l'administrateur et le siège (`src/lib/auth/mfa*.ts`, `/securite`), journal consultable (`/administration/journal`), worker de nuit avec file en base (`src/worker`, `src/lib/taches`, `pnpm worker`), sauvegardes chiffrées testées (`docker/sauvegarde`), client ClamAV, supervision (`/api/supervision`), test de charge (`pnpm charge`), parcours de certification (`src/lib/parcours`) ; ADR 0008, procédures dans `docs/exploitation.md`. puis le lot 8 (audits, `src/lib/audits` : planification, cycle Planifié → En cours → Clôturé/Annulé, accès temporaire du contrôleur aux fichiers « Centre » calculé en base par `auditEnCoursPour`, grille de constats pré-remplie depuis les scores, notes partagées ou privées, rapport rattaché, étapes « Audit sur site » et « Rapport » du parcours synchronisées ; écrans `/audits`, `/audits/[id]` ; ADR 0009). Un export rejeté à l'import **conserve** désormais les mesures de l'ancien fichier. puis le lot 7 (DPO d'accord : `src/lib/actions` (actions et tâches, rappels de nuit), `src/lib/seances` (séance de contrôle, note libre contrôlée, jamais de nom de patient), `src/lib/alertes` (alertes de score et escalades, relance technique) ; tâches de nuit `alertes.evaluation` et `actions.rappels` ; écrans `/actions`, `/actions/[id]`, `/alertes` ; la tâche créée en audit devient une action ; ADR 0010). Décisions de stack et écarts : `docs/adr/0001-stack.md`.
**Next.js 16 n'est pas celui que tu connais** : lire `node_modules/next/dist/docs/` avant d'écrire du code Next.js. Idem pour Prisma 7 (config dans `prisma.config.ts`, client généré dans `src/generated/prisma`, adaptateur `@prisma/adapter-pg`).

## Stack cible
- **Next.js (App Router) en monolithe**, TypeScript strict, Node 22 LTS, pnpm.
- Pourquoi pas React/Vite + API séparée : une seule application à déployer et à sécuriser pour 90 utilisateurs ; les droits par centre se vérifient au même endroit que les requêtes (composants serveur, route handlers) ; le flux de fichiers Dropbox passe par les route handlers sans CORS ni second serveur.
- PostgreSQL 16 + **Prisma** (migrations versionnées dans `prisma/migrations`, jamais de modification d'une migration appliquée).
- Sessions maison : JWT signé (`jose`) en cookie httpOnly, `versionJeton` pour la révocation ; hash **argon2id** (`@node-rs/argon2`) ; rôles par affectation (voir SPEC 2 et `docs/adr/0002-authentification.md`).
- **Droits** : tout accès à des données d'un centre passe par `src/lib/acces` (`listerCentres`, `trouverCentre`, gardes) ; ne jamais requêter `centre` ou ses dépendances sans le filtre de périmètre. La matrice 2.2 vit dans `src/lib/droits/matrice.ts`.
- **zod** pour toute entrée (formulaires, routes, variables d'environnement).
- Worker séparé (`src/worker`) pour imports, évaluations, alertes, e-mails ; file basée sur PostgreSQL (pg-boss), pas de Redis.
- Tests : **Vitest** (unitaires et intégration sur PostgreSQL de test), Playwright pour quelques parcours (à ajouter au lot 1).
- Docker + docker-compose, **Caddy** en reverse proxy (HTTPS automatique), VPS OVHcloud, CI GitHub Actions (lint, typecheck, tests, build image).
- Toute dépendance ci-dessus est une cible : la justifier encore à l'ajout (voir règles).

## Arborescence cible
```
cockpit-nf518/
├─ prototype/               LECTURE SEULE (référence fonctionnelle et visuelle)
├─ SPEC.md  CLAUDE.md
├─ prisma/                  schema.prisma, migrations/, seed.ts  (config : prisma.config.ts à la racine)
├─ src/
│  ├─ app/                  routes Next.js : (auth)/, (siege)/, (centre)/, api/
│  ├─ modules/<domaine>/    service.ts, policy.ts (droits), schema.ts (zod), états.ts, *.test.ts
│  │                        domaines : auth, centres, referentiel, documents, imports, scores,
│  │                        actions, alertes, audits, equipe, notifications, journal
│  ├─ lib/                  db.ts, env.ts, errors.ts, storage/ (StorageService + adaptateurs), mail/
│  ├─ ui/                   composants réutilisables (Carte, Pastille, BoutonEnvoi, CarteKpi, Tableau, ZoneDepot…) + tokens
│  └─ worker/               tâches de nuit (imports, évaluations, alertes)
├─ tests/e2e/
├─ docker/                  Dockerfile, docker-compose.yml, docker-compose.prod.yml, Caddyfile
├─ .github/workflows/ci.yml
├─ docs/adr/                décisions d'architecture (une page chacune)
├─ .env.example             toutes les variables, sans valeur secrète
└─ .gitignore
```

## Conventions
- **Langue** : interface, messages et libellés métier en **français** ; code, noms de fichiers, variables, commits techniques en anglais ou en français sans accent selon `SPEC.md` (valeurs d'énumération en MAJUSCULES sans accent). Pas de mélange dans un même module.
- **Nommage** : fichiers en `kebab-case`, composants React en `PascalCase`, fonctions en `camelCase`, tables Prisma au singulier (`Centre`, `Document`), énumérations en `SCREAMING_SNAKE`.
- **Structure** : la logique métier vit dans `src/modules/<domaine>/service.ts`, jamais dans les composants ni les routes. Les routes valident (zod), appellent un service, formatent la réponse.
- **Droits** : une fonction `policy.ts` par module (`canX(user, ressource, contexte)`), appelée par le **service**, jamais seulement par l'interface. Tout accès à des données filtré par la portée (centre, société, région) de l'utilisateur.
- **Erreurs** : classes d'erreur typées (`NotFoundError`, `ForbiddenError`, `ValidationError`, `ConflictError`) dans `lib/errors.ts`, converties en réponses HTTP à un seul endroit. Pas de `catch` qui avale ; pas de détail interne dans les messages utilisateur.
- **Validation** : tout ce qui vient de l'extérieur passe par un schéma zod (corps, paramètres, variables d'environnement, lignes d'import).
- **Secrets** : jamais dans le code ni dans les journaux. `.env` local non versionné, `.env.example` à jour à chaque nouvelle variable. Variables lues uniquement via `lib/env.ts`.
- **Workflows** : une table de transitions explicite par processus (SPEC 4), testée unitairement ; chaque transition écrit dans le journal d'activité.
- **Fichiers** : tout passe par `StorageService` (`src/lib/storage`). Chemins Dropbox opaques, aucun nom métier ni nom de patient. Aucun fichier sur le disque du serveur applicatif en production.
- **Données patient** : codes pseudonymisés uniquement. Jamais de nom de patient dans le code, les fixtures, les journaux, les messages d'erreur ni les tests.
- **Vocabulaire** : « audit » = audit NF ; « journal d'activité » = journal technique ; « journal des ouvertures » = accès aux fichiers visible des centres.
- **Interface** : reprendre les tokens et composants de `SPEC.md` 5.16 ; cibles tactiles ≥ 44 px ; contrastes AA ; toujours un `<label>` ; pas de rôle ARIA sur des `div` cliquables.
- **Cartes et design system** (standard de développement, à appliquer à tout nouvel écran ou écran modifié) :
  - *Cartes quand c'est pertinent* : regrouper en carte des paramètres liés, des blocs d'indicateurs ou de statuts, des actions distinctes ou des modules indépendants. Ne pas enfermer un champ isolé dans une carte si cela alourdit la lecture.
  - *Thème et template* : réutiliser systématiquement les jetons de `src/app/globals.css` (couleurs, typographie Dosis/Open Sans, rayons `--radius-*`, ombres `--shadow-*`, `--ring`, états hover/focus/disabled) et les composants de `src/ui` (charte Idéal Audition). Pas de couleur, rayon ou ombre en dur dans un module CSS : ajouter un jeton s'il en manque un.
  - *Rendu moderne et premium* : hiérarchie aérée, bordures fines ou ombres douces, alignement rigoureux des libellés et des champs, badges de statut discrets via `Pastille` (ex. « Connecté », « À configurer »), retour visuel clair pendant et après une sauvegarde ou un test de connexion (bouton « en cours », message de réussite ou d'erreur dans la carte).

## Commandes
Prérequis : Node 22 (`.nvmrc` ; Prisma ne supporte pas Node 26), pnpm 12, Docker. Première fois : `cp .env.example .env`.
```
docker compose -f docker/docker-compose.yml up -d db   # PostgreSQL de dev (port 5433)
pnpm install && pnpm db:generate     # dépendances + client Prisma (src/generated, non versionné)
pnpm db:migrate                      # prisma migrate dev (crée/applique une migration)
pnpm db:seed                         # données de démonstration (idempotent)
pnpm referentiel:maj                 # référentiel NF 518 et exigences complémentaires en base (idempotent, sans démo ; lancé au déploiement par le conteneur migrate ; en local : exporter le .env)
pnpm dev                             # serveur de développement (http://localhost:3000, kit : /demo)
pnpm test                            # tests unitaires (sans base)
pnpm test:integration                # tests sur la vraie base (.env + base migrée)
pnpm lint                            # ESLint + tsc --noEmit
pnpm format:check | pnpm format      # Prettier
pnpm build                           # prisma generate + next build
docker compose -f docker/docker-compose.prod.yml --env-file docker/prod.env up -d --build   # pile complète, un seul client (modèle : docker/prod.env.example ; CLIENT_ID, CLIENT_NOM, ENVIRONNEMENT obligatoires)
scripts/instance.sh creer|deployer|admin|sauvegarder|reinitialiser|etat   # une installation par client derrière Cloudflare Tunnel (docs/exploitation.md, ADR 0012)
pnpm worker                          # traitements de nuit (surveillance des imports, évaluation) ; pnpm charge : test de charge ; pnpm mfa:reinitialiser <e-mail>
```
Avant tout commit : `pnpm format:check && pnpm lint && pnpm test`. Un `pnpm add` modifie le lockfile : le committer avec `package.json`.

## Règles de travail pour Claude
1. **Toujours proposer un plan avant de coder un lot** et attendre l'accord.
2. **Petites tranches verticales** (interface, service, base, tests). **Un commit par étape cohérente**, message au format `type: résumé` (`feat`, `fix`, `docs`, `test`, `chore`, `refactor`).
3. **Écrire les tests avec le code**. Priorité : règles de workflow et droits (matrice `SPEC.md` 2.2, y compris « jamais un autre centre »). Un lot n'est pas terminé sans ses tests.
4. **Ne jamais modifier `prototype/`** (lecture seule). Pour changer un comportement, mettre à jour `SPEC.md`, pas le prototype.
5. **Ne jamais ajouter de dépendance sans la justifier** (besoin, alternative sans dépendance, taille, maintenance) et la faire valider.
6. **Signaler toute ambiguïté au lieu de l'inventer.** Se référer à la section 9 de `SPEC.md` ; ajouter une question plutôt que trancher en silence. Ne jamais supposer qu'une règle « à confirmer » est validée.
7. Ne jamais contourner une vérification (`--no-verify`, test désactivé, droit relâché) pour faire passer un lot.
8. Ne pas committer de secrets ni de fichiers `.env`. Ne jamais pousser ni ouvrir de PR sans demande.
9. Mettre à jour `SPEC.md` et la section « Commandes » ci-dessus dès que le code les rend obsolètes.

## Ce qu'on ne fait PAS
- Pas de **microservices** : un seul dépôt, une application web, un worker.
- Pas de **moteur BPM externe** au départ : machine à états maison, en base.
- Pas de **stockage de fichiers sur le serveur applicatif** (Dropbox via `StorageService`).
- Pas de Redis, de GraphQL, ni de bibliothèque d'état globale « au cas où ».
- Pas d'accès des utilisateurs à Dropbox, pas de lien Dropbox donné au navigateur.
- Pas de connexion directe à Cosium ou Wizzville : fichiers d'export uniquement, aucune écriture dans leurs dossiers.
- Pas de nom de patient, jamais.
