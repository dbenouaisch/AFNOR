# Référentiel des franchisés — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un écran « Franchisés » (menu Réseau) adossé à une table de référence des franchisés et à un historique daté des possessions de centres, avec synchronisation automatique des accès GERANT.

**Architecture:** Nouveau module `src/lib/franchises/` (normalisation, service, initialisation). Le compte `Utilisateur` reste la source unique de l'identité (nom, prénom, e-mail) ; `Franchise` porte le contact et le cycle de vie, `Possession` la propriété datée. Toute écriture de possession et d'affectation GERANT se fait dans une même transaction.

**Tech Stack:** Next.js 16 (App Router, server actions), TypeScript, Prisma 7, PostgreSQL 16, Vitest (`pnpm test`, `pnpm test:integration`), CSS modules.

**Spec:** `docs/superpowers/specs/2026-11-30-franchises-design.md`

## Global Constraints

- Tout en français (code métier, libellés, messages).
- Aucune nouvelle dépendance npm.
- Aucune donnée patient, ni dans le journal ni dans les clés.
- Droits contrôlés côté serveur via `peut()` ; refus d'accès à une page = 404 (comme le reste).
- Chaque écriture du référentiel est journalisée avec `journaliser(db, …)`.
- Téléphone stocké en E.164 (`+33612345678`) ; e-mail via `normaliserEmail`.
- Un centre n'a jamais deux `Possession` sans `fin` (index unique partiel en base).
- Revente : l'équipe du centre (RESPONSABLE, COLLABORATEUR) garde ses accès ; seule l'affectation GERANT change de titulaire.
- Tests d'intégration lancés avec `pnpm test:integration` (fichiers en série), jamais `vitest` en parallèle.
- Commits terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Style des pages : celui de `src/app/(application)/gestion/` (hero, cartes KPI, tableaux, pastilles).

## Review Focus

1. Deux rattachements simultanés du même centre à deux franchisés : un seul passe, l'autre reçoit une erreur claire (test en tâche 4).
2. Modifier l'e-mail vers une adresse déjà prise par un autre compte : refus `DOUBLON`, rien n'est modifié (tâche 4).
3. Rattacher un centre à un franchisé dont l'invitation n'est pas encore acceptée : l'accès est ouvert à l'acceptation, pas avant, et pas perdu (tâches 4 et 5).
4. Transfert d'un centre dont l'ancien propriétaire a invité un responsable : le responsable garde son affectation (tâche 4).
5. Désactiver un franchisé qui est aussi GERANT d'un centre sans possession (cas hérité) : seules les affectations liées à ses possessions sont retirées (tâche 4).

---

### Task 1: Droits FRANCHISE_LIRE et FRANCHISE_GERER

**Files:**

- Modify: `src/lib/droits/types.ts` (liste `ACTIONS`)
- Modify: `src/lib/droits/matrice.ts`
- Test: `src/lib/droits/droits.test.ts` (objet `GRILLE`, colonnes GER RESP COLL SIEG REF CTRL DIR ADM)

**Interfaces:**

- Produces: actions `'FRANCHISE_LIRE'` et `'FRANCHISE_GERER'` utilisables avec `peut(acteur, action)`.

- [ ] **Step 1: Ajouter à `GRILLE`**

```ts
FRANCHISE_LIRE: '-  -  -  R  R  R  -  R',
FRANCHISE_GERER: '-  -  -  R  -  -  -  R',
```

- [ ] **Step 2: Ajouter les deux actions à `ACTIONS`, lancer `pnpm vitest run src/lib/droits`** — Expected: FAIL (cases attendues absentes de `MATRICE`).
- [ ] **Step 3: Ajouter à `MATRICE`** : `FRANCHISE_LIRE` = SIEGE_QUALITE, REFERENT_QUALITE, CONTROLEUR, ADMIN en `RESEAU` ; `FRANCHISE_GERER` = SIEGE_QUALITE, ADMIN en `RESEAU`. Commentaire d'une ligne : « Référentiel des franchisés : le siège qualité et l'administrateur le tiennent à jour ».
- [ ] **Step 4: `pnpm vitest run src/lib/droits`** — Expected: PASS.
- [ ] **Step 5: Commit** `Droits du référentiel des franchisés`.

### Task 2: Normalisation du téléphone

**Files:**

- Create: `src/lib/franchises/telephone.ts`
- Test: `src/lib/franchises/telephone.test.ts`

**Interfaces:**

- Produces: `normaliserTelephone(saisie: string): string | null` (E.164 ou `null` si invalide) ; `afficherTelephone(e164: string): string` (format français lisible).

- [ ] **Step 1: Tests**

```ts
expect(normaliserTelephone('06 12 34 56 78')).toBe('+33612345678');
expect(normaliserTelephone('06.12.34.56.78')).toBe('+33612345678');
expect(normaliserTelephone('+33 6 12 34 56 78')).toBe('+33612345678');
expect(normaliserTelephone('0033612345678')).toBe('+33612345678');
expect(normaliserTelephone('+32 470 12 34 56')).toBe('+32470123456');
expect(normaliserTelephone('12345')).toBeNull();
expect(normaliserTelephone('06 12 34 56 7')).toBeNull();
expect(normaliserTelephone('abc')).toBeNull();
expect(afficherTelephone('+33612345678')).toBe('06 12 34 56 78');
expect(afficherTelephone('+32470123456')).toBe('+32 470123456');
```

- [ ] **Step 2: `pnpm vitest run src/lib/franchises/telephone`** — Expected: FAIL (module absent).
- [ ] **Step 3: Implémenter.** Retirer espaces, points, tirets, parenthèses ; `00` initial → `+` ; `0` + 9 chiffres → `+33` + 9 chiffres ; accepter `+` suivi de 8 à 15 chiffres ; sinon `null`. Affichage : `+33XXXXXXXXX` → `0X XX XX XX XX`, autre indicatif → `+CC reste` (indicatif = 2 premiers chiffres).
- [ ] **Step 4: Relancer** — Expected: PASS.
- [ ] **Step 5: Commit** `Normalisation des numéros de téléphone`.

### Task 3: Schéma et migration

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261130140000_franchises/migration.sql`

**Interfaces:**

- Produces: modèles Prisma `Franchise`, `Possession` ; champs `Centre.code`, `adresse`, `codePostal`, `telephone`.

- [ ] **Step 1: Schéma.**
  - `Franchise` : `id` uuid(7) ; `utilisateurId String? @unique @db.Uuid` (relation `Utilisateur`, `onDelete: SetNull`) ; `emailInvite String?` ; `nomProvisoire String?` ; `prenomProvisoire String?` ; `telephone String?` ; `notes String?` ; `entreeLe DateTime? @db.Date` ; `actif Boolean @default(true)` ; `possessions Possession[]` ; `createdAt`, `updatedAt` ; `@@index([emailInvite])`.
  - `Possession` : `id` uuid(7) ; `franchiseId` (relation `Franchise`, `onDelete: Cascade`) ; `centreId` (relation `Centre`, `onDelete: Cascade`) ; `debut DateTime @db.Date` ; `fin DateTime? @db.Date` ; `createdAt` ; `@@index([franchiseId])`, `@@index([centreId])`.
  - `Centre` : `code String? @unique`, `adresse String?`, `codePostal String?`, `telephone String?`, `possessions Possession[]`. `Utilisateur` : `franchise Franchise?`.
- [ ] **Step 2: Écrire la migration à la main** (la base de dev refuse `migrate dev` à cause d'une ancienne migration modifiée — ne jamais faire `migrate reset`). SQL des tables, index, clés étrangères, colonnes de `Centre`, puis :

```sql
CREATE UNIQUE INDEX "Possession_centre_ouverte_key" ON "Possession"("centreId") WHERE "fin" IS NULL;
```

- [ ] **Step 3: `pnpm prisma migrate deploy && pnpm prisma generate && pnpm prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$DATABASE_URL" --script`** — Expected: migrations appliquées ; le diff ne contient que l'absence de l'index partiel (Prisma ne le modélise pas), rien d'autre. Si le diff ne peut pas tourner sans base fantôme, vérifier à la place `pnpm lint` (types générés).
- [ ] **Step 4: Commit** `Schéma : franchisés, possessions datées, centres enrichis`.

### Task 4: Service des franchisés

**Files:**

- Create: `src/lib/franchises/service.ts`
- Create: `src/lib/franchises/erreurs.ts`
- Test: `src/lib/franchises/service.integration.test.ts`

**Interfaces:**

- Consumes: `peut` (tâche 1), `normaliserTelephone` (tâche 2), modèles (tâche 3), `creerInvitation` existant (`src/lib/equipe/invitations.ts`), `envoyerCourrierInvitation`, `journaliser`, `normaliserEmail`.
- Produces :
  - `class ErreurFranchise extends Error { code: 'DROIT_REFUSE' | 'DONNEES_INVALIDES' | 'DOUBLON' | 'INTROUVABLE' | 'CONFLIT' }`
  - `interface DepsFranchises { db: PrismaClient; courrier: ServiceCourrier; urlApp: string }`
  - `creerFranchise(deps, acteur, e: { nom: string; prenom: string; email: string; telephone: string; centreIds: string[]; notes?: string; entreeLe?: string }): Promise<{ id: string }>`
  - `rattacherCentre(db, acteur, franchiseId: string, centreId: string, le?: Date): Promise<void>`
  - `detacherCentre(db, acteur, franchiseId: string, centreId: string, le?: Date): Promise<void>`
  - `transfererCentre(db, acteur, centreId: string, versFranchiseId: string, le?: Date): Promise<void>`
  - `modifierContact(db, acteur, franchiseId: string, e: { telephone?: string; notes?: string | null; entreeLe?: string | null }): Promise<void>`
  - `modifierEmail(deps, acteur, franchiseId: string, email: string): Promise<void>`
  - `changerEtatFranchise(db, acteur, franchiseId: string, actif: boolean): Promise<void>`
  - `listerFranchises(db, acteur): Promise<LigneFranchise[]>` avec `LigneFranchise = { id; nom; prenom; email; telephone: string | null; actif; compte: 'ACTIF' | 'INVITE' | 'DESACTIVE'; centres: { id; nom; ville }[] }`
  - `ficheFranchise(db, acteur, id): Promise<FicheFranchise | null>` (= `LigneFranchise` + `notes`, `entreeLe`, `historique: { centre: string; debut: Date; fin: Date | null }[]`)
  - `modifierCentre(db, acteur, centreId: string, e: { code?: string | null; adresse?: string | null; codePostal?: string | null; telephone?: string | null }): Promise<void>` (code en majuscules, unique → `DOUBLON` ; téléphone normalisé ; droit `FRANCHISE_GERER`)
  - `centresSansProprietaire(db): Promise<{ id: string; nom: string; ville: string }[]>` (centres FRANCHISE actifs sans possession ouverte)
  - `lierFicheALaConnexion(tx, utilisateurId: string, email: string): Promise<void>` (appelée par la tâche 5)

Règles (toutes vérifiées par le serveur) : écriture = `FRANCHISE_GERER`, lecture = `FRANCHISE_LIRE`, sinon `DROIT_REFUSE`. Un centre rattaché doit être `FRANCHISE` et actif (`DONNEES_INVALIDES`) et sans possession ouverte (`CONFLIT`, aussi quand l'index partiel lève P2002). L'e-mail ne doit appartenir ni à un compte (`roleGlobal` ou autre fiche franchisé) ni à une fiche en invitation (`DOUBLON`). Si le compte existe, rattacher = upsert `Affectation` GERANT dans la même transaction ; sinon rattacher = annuler l'invitation en cours et en créer une nouvelle couvrant tous les centres possédés (le lien change, renvoyer l'e-mail). Détacher le dernier centre ouvert = `DONNEES_INVALIDES` (« désactivez le franchisé »). Désactiver = fermer toutes les possessions ouvertes, supprimer les affectations GERANT **sur ces centres seulement**, `actif=false` sur fiche et compte, `versionJeton+1`. Modifier l'e-mail = met à jour `Utilisateur.email` (ou `emailInvite` + nouvelle invitation si pas de compte), `versionJeton+1`, un e-mail d'information à l'ancienne et à la nouvelle adresse (texte : « L'adresse de connexion de votre compte Cockpit Qualité a été modifiée par le siège. »).

- [ ] **Step 1: Tests d'intégration** (préfixe d'e-mail `test-fr-…-${s}@exemple.fr`, nettoyage complet dans `afterAll`, `CourrierMemoire`). Noms et assertions :
  - `refuse le référent en écriture et le gérant en lecture` → `DROIT_REFUSE`.
  - `crée un franchisé : fiche, possessions ouvertes, invitation GERANT sur ses centres` → 2 `Possession` sans `fin`, 1 `Invitation` `role: 'GERANT'` dont `centreIds` = les 2 centres, téléphone stocké `+33612345678`.
  - `refuse une succursale et un centre déjà possédé` → `DONNEES_INVALIDES`, `CONFLIT`.
  - `refuse un e-mail déjà utilisé` → `DOUBLON`.
  - `à l'acceptation, la fiche est liée au compte et l'e-mail provisoire disparaît` → `utilisateurId` renseigné, `emailInvite` null, nom/prénom provisoires null (dépend de la tâche 5 : ce test est écrit en tâche 5).
  - `rattacher ouvre l'accès GERANT ; détacher le ferme et date la fin` → `Affectation` créée puis supprimée, `Possession.fin` = jour donné.
  - `refuse de détacher le dernier centre` → `DONNEES_INVALIDES`.
  - `deux rattachements concurrents du même centre : un seul réussit` → `Promise.allSettled` sur deux franchisés, exactement un `fulfilled`, l'autre `CONFLIT`.
  - `transférer garde l'équipe et change le gérant` → le RESPONSABLE garde son affectation ; ancien franchisé sans affectation GERANT ; nouveau avec ; 2 lignes d'historique.
  - `modifier l'e-mail : refusé si pris, sinon sessions révoquées et deux e-mails envoyés` → `DOUBLON` sans modification ; puis `versionJeton` +1, 2 courriers.
  - `désactiver ne retire que les accès liés aux possessions` → une affectation GERANT hors possession reste ; compte `actif=false`.
  - `modifier un centre : code unique en majuscules, téléphone normalisé` → `'rn-01'` stocké `'RN-01'` ; même code sur un autre centre → `DOUBLON`.
  - `liste et fiche : e-mail lu depuis le compte, jamais de jeton` → `JSON.stringify` ne contient pas `jetonHash`.
- [ ] **Step 2: `pnpm test:integration src/lib/franchises`** — Expected: FAIL (module absent).
- [ ] **Step 3: Implémenter `erreurs.ts` puis `service.ts`** selon les règles ci-dessus ; journaliser `FRANCHISE_CREEE`, `CENTRE_RATTACHE`, `CENTRE_DETACHE`, `CENTRE_TRANSFERE`, `FRANCHISE_CONTACT_MODIFIE`, `FRANCHISE_EMAIL_MODIFIE`, `FRANCHISE_DESACTIVEE`, `FRANCHISE_REACTIVEE` (jamais l'e-mail ni le téléphone dans `apres`).
- [ ] **Step 4: `pnpm test:integration src/lib/franchises`** — Expected: PASS (sauf le test de la tâche 5, pas encore écrit).
- [ ] **Step 5: Commit** `Service du référentiel des franchisés`.

### Task 5: Lien avec l'acceptation d'invitation

**Files:**

- Modify: `src/lib/equipe/invitations.ts` (`accepterInvitation`, dans la transaction, après création des affectations)
- Test: `src/lib/franchises/service.integration.test.ts`

**Interfaces:**

- Consumes: `lierFicheALaConnexion(tx, utilisateurId, email)` (tâche 4).

- [ ] **Step 1: Écrire le test** `à l'acceptation, la fiche est liée au compte et l'e-mail provisoire disparaît` (créer un franchisé, extraire le jeton du `CourrierMemoire`, appeler `accepterInvitation`).
- [ ] **Step 2: `pnpm test:integration src/lib/franchises`** — Expected: FAIL sur ce test.
- [ ] **Step 3: Appeler `lierFicheALaConnexion(tx, utilisateur.id, inv.email)`** quand `inv.role === 'GERANT'` ; la fonction ne fait rien si aucune fiche n'a cet `emailInvite`. Elle reporte `nomProvisoire`/`prenomProvisoire` sur le compte s'il vient d'être créé, puis vide `emailInvite` et les champs provisoires.
- [ ] **Step 4: `pnpm test:integration`** (suite complète) — Expected: PASS.
- [ ] **Step 5: Commit** `Acceptation d'invitation : liaison de la fiche franchisé`.

### Task 6: Initialisation depuis les gérants existants

**Files:**

- Create: `src/lib/franchises/initialisation.ts`
- Create: `scripts/initialiser-franchises.ts` ; Modify: `package.json` (script `franchises:initialiser`)
- Modify: `docs/exploitation.md` (une ligne dans la section mise en production)
- Test: `src/lib/franchises/initialisation.integration.test.ts`

**Interfaces:**

- Produces: `initialiserPossessions(db: PrismaClient, le: Date): Promise<{ crees: number; sansProprietaire: number }>`

Ruling vis-à-vis du spec : la reprise des données se fait par une commande idempotente plutôt que dans le SQL de migration, pour être testable et rejouable.

- [ ] **Step 1: Tests** — `un centre FRANCHISE avec un seul gérant devient sa possession` ; `zéro ou deux gérants : pas de possession` ; `une succursale est ignorée` ; `relancée, ne crée rien de plus` (2e appel → `crees: 0`).
- [ ] **Step 2: Lancer** — Expected: FAIL.
- [ ] **Step 3: Implémenter** : par centre FRANCHISE actif sans possession ouverte, si exactement une `Affectation` GERANT → fiche du compte (créée si absente, `telephone` null) + possession `debut = le`.
- [ ] **Step 4: Lancer** — Expected: PASS.
- [ ] **Step 5: Commit** `Initialisation des possessions depuis les gérants existants`.

### Task 7: Écran Franchisés et fiche

**Files:**

- Create: `src/app/(application)/franchises/page.tsx`, `franchises.module.css`, `actions.ts`, `formulaires.tsx`
- Create: `src/app/(application)/franchises/[id]/page.tsx`
- Modify: `src/app/(application)/layout.tsx` (groupe « Réseau » : item `{ href: '/franchises', libelle: 'Franchisés' }` si `peut(acteur, 'FRANCHISE_LIRE')`, placé avant « Imports »)
- Modify: `src/lib/administration/acces.ts` + son test (entrée `franchises` pour `FRANCHISE_LIRE`, portée « Réseau »)

**Interfaces:**

- Consumes: toutes les fonctions de la tâche 4 ; `afficherTelephone` (tâche 2) ; `LIBELLES` existants ; `CarteKpi`, `Pastille`.

Liste : hero « Franchisés » ; cartes KPI « Franchisés actifs », « Centres franchisés », « Sans propriétaire » (ton `attention` si > 0), « Invitations en attente » ; recherche côté client (nom, e-mail, centre) ; tableau Franchisé / Contact / Centres / Compte ; bouton « Nouveau franchisé » (formulaire : prénom, nom, e-mail, téléphone, centres à cocher parmi `centresSansProprietaire`) visible seulement avec `FRANCHISE_GERER`. Fiche `/franchises/[id]` : contact modifiable, e-mail modifiable avec avertissement « la personne devra se reconnecter », centres actuels (Détacher, Transférer vers…, « Coordonnées » : code, adresse, code postal, téléphone du centre), « Rattacher un centre », historique, Désactiver/Réactiver. Lecture seule sans `FRANCHISE_GERER`. `notFound()` si `FRANCHISE_LIRE` refusé ou fiche absente. Libellés client importés d'un module sans dépendance serveur (piège déjà rencontré avec argon2).

- [ ] **Step 1: Test** de `entreesAdministration` : l'admin et le siège qualité ont `franchises`, le gérant non. Lancer — Expected: FAIL.
- [ ] **Step 2: Ajouter l'entrée, implémenter les pages, actions (`exigerDroit('FRANCHISE_GERER')`, `revalidatePath`) et formulaires.**
- [ ] **Step 3: `pnpm lint && pnpm test && pnpm test:integration && pnpm build`** — Expected: tout passe, route `/franchises` et `/franchises/[id]` listées.
- [ ] **Step 4: Vérification navigateur** (compte `admin@demo.test`, après `pnpm franchises:initialiser`) : liste, création, rattachement, détachement, fiche ; puis `referent@demo.test` voit la liste en lecture seule et `gerant@demo.test` reçoit une 404 sur `/franchises`.
- [ ] **Step 5: Commit** `Écran Franchisés et fiche franchisé`.
