# ADR 0001 — Stack technique et fondations (lot 0)

- Statut : accepté (2026-11-28)
- Contexte : `SPEC.md` (application interne, ~90 utilisateurs, documents sur Dropbox, déploiement Docker sur un VPS OVHcloud).

## Décisions

| Sujet                   | Choix                                                                                                                     | Raison                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Application             | **Next.js 16 (App Router), monolithe**, TypeScript strict                                                                 | Un seul déploiement à sécuriser ; les droits par centre se vérifient au même endroit que les requêtes ; flux de fichiers via les route handlers. |
| Gestionnaire de paquets | **pnpm 12** (version fixée dans `packageManager`)                                                                         | Installations reproductibles (`--frozen-lockfile`), scripts de build refusés par défaut (liste explicite dans `pnpm-workspace.yaml`).            |
| Base de données         | **PostgreSQL 16** + **Prisma 7.10** (client `prisma-client` généré dans `src/generated`, adaptateur `@prisma/adapter-pg`) | Migrations versionnées ; identifiants UUID v7 ; pas de moteur binaire de requêtes.                                                               |
| Validation              | **zod 4**                                                                                                                 | Entrées, variables d'environnement, lignes d'import.                                                                                             |
| Tests                   | **Vitest** ; tests d'intégration (`*.integration.test.ts`) sur une vraie base, lancés par `pnpm test:integration`         | Rapide, TypeScript natif. Les composants sont testés par rendu statique (`react-dom/server`), sans bibliothèque supplémentaire.                  |
| Style                   | CSS Modules + variables CSS (`globals.css`)                                                                               | Aucune dépendance ; tokens repris du prototype.                                                                                                  |
| Conteneurs              | Image multi-étapes (`runner`, `migrator`), **Caddy** en reverse proxy HTTPS, PostgreSQL                                   | Seul Caddy publie des ports. Les migrations tournent dans un conteneur à part avant l'application.                                               |
| CI                      | GitHub Actions : formatage, lint, typecheck, migrations, tests unitaires et d'intégration, build, construction de l'image |                                                                                                                                                  |

## Écarts par rapport au plan initial, et pourquoi

- **TypeScript 6 et non 7** : `typescript-eslint` (8.74) refuse TypeScript 7 ; à réévaluer quand il le supportera.
- **Prisma 7.10.1 fixé** (client, CLI et adaptateur à la même version) : la dernière étiquette npm de la CLI pointait vers une préversion 8.0.0-rc, au fonctionnement différent. Une montée de version majeure doit être décidée, pas subie.
- **Dépendances ajoutées en plus de la liste annoncée** : `@prisma/adapter-pg` (obligatoire avec Prisma 7), `tsx` (exécuter `prisma/seed.ts`), `@types/node`, `@types/react`, `@types/react-dom`, `eslint-config-next` (règles ESLint officielles de Next.js).
- **Node** : la machine de développement a Node 26, que Prisma ne déclare pas supporter (20.19+, 22.12+, 24+). Les commandes y fonctionnent, mais la cible est **Node 22** (`.nvmrc`, image Docker, CI). Installer Node 22 localement est recommandé.

## Conséquences

- Les lots suivants ajoutent des modèles Prisma et des migrations ; chaque migration est un commit.
- ~~`Authjs`~~ (remplacé par `jose`, voir ADR 0002), `argon2` (`@node-rs/argon2`), `pg-boss` et l'adaptateur Dropbox seront justifiés à leur lot (1, 3, 5).
