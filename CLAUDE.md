# CLAUDE.md — Cockpit Qualité NF518 (Idéal Audition)

Application web métier interne : suivi de conformité NF518 de 95 centres d'audioprothèse (exports Cosium/Wizzville, scores, alertes, actions, audits, preuves).
~90 utilisateurs internes. Documents stockés sur Dropbox (compte applicatif unique, API côté serveur ; les utilisateurs ne voient jamais Dropbox).
**Référence unique : `SPEC.md`** (rôles, modèle, workflows, écrans, lots). Le prototype visuel est dans `prototype/` (lecture seule).

## État du projet
Phase documentation terminée. **Aucun code applicatif tant que `SPEC.md` et ses questions ouvertes (section 9) ne sont pas validés.** Lots de développement : `SPEC.md` section 10.

## Stack cible
- **Next.js (App Router) en monolithe**, TypeScript strict, Node 22 LTS, pnpm.
- Pourquoi pas React/Vite + API séparée : une seule application à déployer et à sécuriser pour 90 utilisateurs ; les droits par centre se vérifient au même endroit que les requêtes (composants serveur, route handlers) ; le flux de fichiers Dropbox passe par les route handlers sans CORS ni second serveur.
- PostgreSQL 16 + **Prisma** (migrations versionnées dans `prisma/migrations`, jamais de modification d'une migration appliquée).
- **Auth.js** (Credentials, sessions JWT courtes + `versionJeton` pour la révocation), hash **argon2id**, rôles par affectation (voir SPEC 2).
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
├─ prisma/                  schema.prisma, migrations/, seed.ts
├─ src/
│  ├─ app/                  routes Next.js : (auth)/, (siege)/, (centre)/, api/
│  ├─ modules/<domaine>/    service.ts, policy.ts (droits), schema.ts (zod), états.ts, *.test.ts
│  │                        domaines : auth, centres, referentiel, documents, imports, scores,
│  │                        actions, alertes, audits, equipe, notifications, journal
│  ├─ lib/                  db.ts, env.ts, errors.ts, storage/ (StorageService + adaptateurs), mail/
│  ├─ ui/                   composants réutilisables (Pastille, CarteKpi, Tableau, ZoneDepot…) + tokens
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

## Commandes (à compléter quand elles existeront)
```
pnpm dev            # serveur de développement          (à créer)
pnpm build          # build de production                (à créer)
pnpm test           # tests Vitest                       (à créer)
pnpm lint           # ESLint + typecheck                 (à créer)
pnpm db:migrate     # prisma migrate dev                 (à créer)
pnpm db:seed        # données de démonstration           (à créer)
pnpm worker         # worker de nuit en local            (à créer)
docker compose up   # application + PostgreSQL + Caddy   (à créer)
```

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
