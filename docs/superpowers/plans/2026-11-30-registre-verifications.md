# Registre des vérifications NF518 — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enregistrer, pour chaque couple centre × engagement, qui l'a vérifié, quand, jusqu'à quand et avec quelle preuve Dropbox, et le montrer dans un tableau de bord « Contrôles ».

**Architecture:** Une table immuable `Verification` (ajout seul, annulation par drapeau) et une table `ApplicabiliteEngagement`. Le statut d'un couple est **dérivé** de sa dernière vérification non annulée par des fonctions pures (`src/lib/verifications/regles.ts`). Un service (`service.ts`) porte les écritures, les droits et le journal ; les écrans Next.js (App Router, server actions) le consomment ; la tâche nocturne existante gère les alertes.

**Tech Stack:** Next.js App Router, TypeScript, Prisma / PostgreSQL, Zod, Vitest (`pnpm test`, `pnpm test:integration`).

**Spec:** `docs/superpowers/specs/2026-11-30-registre-verifications-design.md`

## Global Constraints

- Une vérification n'est **jamais modifiée ni supprimée** ; une erreur se corrige par annulation (motif obligatoire), qui reste visible dans l'historique.
- Échéance : `DocumentVersion` choisie → `Document.echeance` si présente (`origineEcheance = DOCUMENT`), sinon `verifieLe + Engagement.dureeValiditeMois` (`DUREE_ENGAGEMENT`). Valeur **figée** à l'enregistrement.
- Durée par défaut à l'amorçage : **12 mois** pour chaque engagement.
- Seuil « bientôt échu » : **30 jours**, stocké dans `Parametre` clé `verification.seuilJours`.
- Date du contrôle : jamais dans le futur, au plus **30 jours** dans le passé.
- Preuve refusée si le document est `REFUSE`, supprimé (`supprimeLe`), d'un autre centre, ou déjà échu.
- Validation sans preuve : permise après confirmation (pop-up), texte exact : « Aucune preuve n'est jointe. Confirmez-vous avoir vérifié cet engagement ? ». Marquée `sansPreuve = true`.
- Statuts et couleurs : Jamais vérifié (gris), Échu (rouge), Bientôt échu (jaune), Validé sans preuve (orange), À jour (vert), Non applicable (gris hachuré). Priorité : Non applicable > Jamais vérifié > Échu > Bientôt échu > Sans preuve > À jour.
- Couleurs uniquement via les jetons du design system (test `interdit couleurs et rayons en dur`).
- Aucune donnée de patient dans les textes, notifications et journal.
- Avant tout commit : `pnpm format:check && pnpm lint && pnpm test`.

## Review Focus

1. **Deux vérifications le même jour** pour un couple : la dernière créée (`createdAt`) fait foi.
2. **Annulation de la seule vérification** : le couple redevient « Jamais vérifié » et l'alerte éventuelle reste ouverte.
3. **Document supprimé après la vérification** : la vérification reste valide, affiche « preuve retirée », et le lien ne s'ouvre pas.
4. **Engagement passé « Non applicable » avec une alerte ouverte** : l'alerte est résolue à la nuit suivante.
5. **Bascule de jour (UTC)** : une échéance égale à aujourd'hui est « Bientôt échu », pas « Échu » (échu = `echeance < aujourd'hui`).

Chaque point a son test dans la tâche qui possède le code (marqué **[RF n]**).

---

### Task 1: Schéma, migration et amorçage

**Files:**

- Modify: `prisma/schema.prisma` (modèles `Engagement`, `Centre`, `Utilisateur`, `DocumentVersion`, enums `FamilleAlerte`, `TypeNotification`)
- Create: `prisma/migrations/20261130120000_registre-verifications/migration.sql` (généré)
- Modify: `prisma/seed.ts`

**Interfaces:**

- Produces:
  - `Engagement.dureeValiditeMois Int @default(12)`
  - `enum OrigineEcheance { DUREE_ENGAGEMENT DOCUMENT }`
  - `model Verification { id, centreId, engagementId, verifiePar (Utilisateur), verifieLe Date, echeance Date, origineEcheance, documentVersionId String? (DocumentVersion), sansPreuve Boolean, commentaire String?, annuleeLe DateTime?, annuleePar String?, motifAnnulation String?, createdAt }` — `@@index([centreId, engagementId, verifieLe])`
  - `model ApplicabiliteEngagement { id, centreId, engagementId, motif String, decidePar, decideLe DateTime @default(now()) }` — `@@unique([centreId, engagementId])` (présence = non applicable)
  - `FamilleAlerte` + `VERIFICATION` ; `TypeNotification` + `VERIFICATION_ECHEANCE`, `VERIFICATION_ECHUE`
  - `Parametre` `verification.seuilJours` = `"30"` (seed)

- [ ] **Step 1:** Modifier le schéma comme ci-dessus (relations inverses sur `Centre`, `Engagement`, `Utilisateur`, `DocumentVersion`).
- [ ] **Step 2:** `pnpm db:migrate --name registre-verifications` — Expected: migration créée et appliquée, `pnpm db:generate` sans erreur.
- [ ] **Step 3:** Dans `prisma/seed.ts`, upsert idempotent du `Parametre` `verification.seuilJours` (description « Jours avant échéance où une vérification passe en « bientôt échu » »).
- [ ] **Step 4:** `pnpm db:seed` deux fois — Expected: aucune erreur, un seul `Parametre`.
- [ ] **Step 5:** `pnpm lint` — PASS. Commit `feat(verifications): schéma du registre des vérifications`.

---

### Task 2: Droits

**Files:**

- Modify: `src/lib/droits/types.ts` (`ACTIONS`), `src/lib/droits/matrice.ts`, `src/lib/droits/droits.test.ts` (`GRILLE`)

**Interfaces:**

- Produces: actions `REGISTRE_LIRE`, `VERIFICATION_ECRIRE`, `VERIFICATION_ANNULER`, `VALIDITE_REGLER`, `APPLICABILITE_GERER`.

- [ ] **Step 1: Test** — ajouter à `GRILLE` (colonnes GER RESP COLL SIEG REF CTRL DIR ADM) :

```ts
REGISTRE_LIRE:        'C  C  C  R  R  R  G  R',
VERIFICATION_ECRIRE:  'C  C  C  -  -  -  -  -',
VERIFICATION_ANNULER: 'C  C  -  -  -  -  -  -',
VALIDITE_REGLER:      '-  -  -  R  -  -  -  R',
APPLICABILITE_GERER:  '-  -  -  R  -  -  -  R',
```

- [ ] **Step 2:** `pnpm test src/lib/droits` — Expected: FAIL (actions inconnues).
- [ ] **Step 3:** Ajouter les actions à `ACTIONS` et les entrées à `MATRICE` (commentaire : « Registre des vérifications, conception du 30/11/2026 »).
- [ ] **Step 4:** `pnpm test src/lib/droits` — PASS. Commit `feat(droits): droits du registre des vérifications`.

---

### Task 3: Règles pures (échéance, statut, contrôles)

**Files:**

- Create: `src/lib/verifications/regles.ts`, `src/lib/verifications/regles.test.ts`

**Interfaces:**

- Produces:
  - `type StatutControle = 'NON_APPLICABLE' | 'JAMAIS' | 'ECHU' | 'BIENTOT' | 'SANS_PREUVE' | 'A_JOUR'`
  - `LIBELLE_STATUT_CONTROLE: Record<StatutControle, string>` (« Non applicable », « Jamais vérifié », « Échu », « Bientôt échu », « Validé sans preuve », « À jour »)
  - `calculerEcheance(verifieLe: Date, dureeMois: number, echeanceDocument: Date | null): { echeance: Date; origine: 'DUREE_ENGAGEMENT' | 'DOCUMENT' }`
  - `statutControle(e: { nonApplicable: boolean; derniere: { echeance: Date; sansPreuve: boolean } | null }, aujourdhui: Date, seuilJours: number): StatutControle`
  - `class ErreurVerification extends Error` avec `code: 'DATE_FUTURE' | 'DATE_TROP_ANCIENNE' | 'PREUVE_INVALIDE' | 'PREUVE_ECHUE' | 'NON_APPLICABLE' | 'CONFIRMATION_REQUISE' | 'MOTIF_REQUIS'`
  - `verifierDateControle(verifieLe: Date, aujourdhui: Date): void` (lève `DATE_FUTURE` / `DATE_TROP_ANCIENNE`, limite 30 jours)
  - `derniereValide<T extends { createdAt: Date; annuleeLe: Date | null }>(l: readonly T[]): T | null`

- [ ] **Step 1: Tests** (`regles.test.ts`) :
  - `calculerEcheance(2026-11-30, 12, null)` → `{ echeance: 2027-11-30, origine: 'DUREE_ENGAGEMENT' }` ; 31/01 + 1 mois → 28/02 (pas de débordement).
  - `calculerEcheance(2026-11-30, 12, 2027-03-31)` → `{ echeance: 2027-03-31, origine: 'DOCUMENT' }` (le document prime, même plus tôt).
  - `statutControle` : non applicable → `NON_APPLICABLE` même avec une vérification ; `derniere: null` → `JAMAIS` ; échéance hier → `ECHU` ; **échéance aujourd'hui → `BIENTOT`** **[RF 5]** ; échéance à J+30 → `BIENTOT`, J+31 → `A_JOUR` ; J+60 sans preuve → `SANS_PREUVE` ; J+10 sans preuve → `BIENTOT`.
  - `verifierDateControle` : demain → `DATE_FUTURE` ; J-30 → OK ; J-31 → `DATE_TROP_ANCIENNE`.
  - `derniereValide` : ignore les annulées ; à égalité de jour, la plus récente `createdAt` gagne **[RF 1]** ; tout annulé → `null` **[RF 2]**.
- [ ] **Step 2:** `pnpm test src/lib/verifications/regles` — FAIL.
- [ ] **Step 3:** Implémenter (dates en jour UTC, réutiliser `jourUtc` / `ajouterAns` sur le modèle de `src/lib/parcours/regles.ts` ; ajout de mois borné au dernier jour du mois).
- [ ] **Step 4:** PASS. Commit `feat(verifications): règles d'échéance et de statut`.

---

### Task 4: Service (écritures, lecture du registre)

**Files:**

- Create: `src/lib/verifications/service.ts`, `src/lib/verifications/service.integration.test.ts`

**Interfaces:**

- Consumes: Task 2 (actions), Task 3 (règles), `peut`/`perimetre` (`@/lib/droits`), `clauseCentres` (`@/lib/acces/perimetre`), `journaliser` (`@/lib/journal`).
- Produces:
  - `enregistrerVerification(db, acteur, e: { centreId: string; engagementId: string; verifieLe: string /* AAAA-MM-JJ */; documentVersionId?: string; confirmeSansPreuve?: boolean; commentaire?: string }, aujourdhui?: Date): Promise<Verification>`
  - `annulerVerification(db, acteur, verificationId: string, motif: string): Promise<void>`
  - `definirApplicabilite(db, acteur, e: { centreId; engagementId; applicable: boolean; motif?: string }): Promise<void>`
  - `reglerDureeValidite(db, acteur, engagementId: string, mois: number /* 1..60 */): Promise<void>`
  - `lireRegistre(db, acteur, filtre: { centreId?: string; engagementId?: string }, aujourdhui?: Date): Promise<LigneRegistre[]>`
  - `type LigneRegistre = { centre: {id; nom}; engagement: {id; libelle; critere: string; ordre: number}; statut: StatutControle; derniere: { id; verifieLe; echeance; origineEcheance; sansPreuve; verifiePar: string /* nom */; preuve: { documentId; titre; retiree: boolean } | null } | null }`
  - `historique(db, acteur, centreId, engagementId): Promise<VerificationDetaillee[]>` (annulées incluses, plus récente en tête)
  - Erreurs : `ErreurVerification` (Task 3) ; refus de droit → `ErreurVerification` code `INTERDIT` (ajouter `INTERDIT` à l'union).

Comportements :

- `enregistrerVerification` : droit `VERIFICATION_ECRIRE` sur le centre ; refuse si non applicable (`NON_APPLICABLE`) ; sans version et sans `confirmeSansPreuve` → `CONFIRMATION_REQUISE` ; version d'un autre centre/engagement, document `REFUSE` ou supprimé → `PREUVE_INVALIDE` ; `Document.echeance < aujourd'hui` → `PREUVE_ECHUE` ; journal `verification.enregistree`.
- `annulerVerification` : droit `VERIFICATION_ANNULER` ; motif non vide (`MOTIF_REQUIS`) ; déjà annulée → no-op ; journal `verification.annulee`.
- `definirApplicabilite` : droit `APPLICABILITE_GERER` ; non applicable exige un motif ; journal `verification.applicabilite`.
- `reglerDureeValidite` : droit `VALIDITE_REGLER` ; journal avec avant/après.
- `lireRegistre` : périmètre `REGISTRE_LIRE` ; produit une ligne par couple centre actif × engagement (y compris jamais vérifiés) ; seuil lu dans `Parametre` (défaut 30).

- [ ] **Step 1: Tests d'intégration** (gabarit : `src/lib/parcours/service.integration.test.ts`) :
  - collaborateur enregistre avec preuve → ligne `A_JOUR`, `origineEcheance = DUREE_ENGAGEMENT`, échéance = +12 mois.
  - document avec `echeance` à +3 mois → `origineEcheance = DOCUMENT`.
  - sans preuve sans confirmation → `CONFIRMATION_REQUISE` ; avec confirmation → `SANS_PREUVE`.
  - document `REFUSE` → `PREUVE_INVALIDE` ; document échu → `PREUVE_ECHUE`.
  - collaborateur d'un autre centre → `INTERDIT` ; collaborateur annule → `INTERDIT` ; gérant annule sans motif → `MOTIF_REQUIS`.
  - annuler l'unique vérification → `JAMAIS`, et `historique` la renvoie avec `annuleeLe` **[RF 2]**.
  - document supprimé (`supprimeLe`) après vérification → statut inchangé, `preuve.retiree = true` **[RF 3]**.
  - siège marque non applicable → `NON_APPLICABLE` ; enregistrer ensuite → `NON_APPLICABLE` (erreur).
  - `lireRegistre` pour un centre renvoie autant de lignes que d'engagements ; un journal est écrit pour chaque écriture.
- [ ] **Step 2:** `pnpm test:integration src/lib/verifications` — FAIL.
- [ ] **Step 3:** Implémenter (Zod pour l'entrée ; transactions Prisma pour écriture + journal).
- [ ] **Step 4:** PASS. Commit `feat(verifications): service du registre`.

---

### Task 5: Alertes d'échéance

**Files:**

- Create: `src/lib/verifications/alertes.ts`, `src/lib/verifications/alertes.integration.test.ts`
- Modify: `src/lib/taches/service.ts` (nouvelle tâche `verifications.alertes`, ordre 4)

**Interfaces:**

- Consumes: `lireRegistre` logique (réutiliser une fonction interne `etatsCouples(db, centreIds?, aujourdhui)` exportée par `service.ts` sans contrôle de droits), `notifier` (`@/lib/notifications/service`), `responsablesCentre` (`@/lib/actions/service`).
- Produces: `evaluerAlertesVerifications(db: PrismaClient, jour?: Date): Promise<{ ouvertes: number; escaladees: number; resolues: number }>`

Règles : une alerte `famille = VERIFICATION` par couple. `BIENTOT` → alerte niveau `ALERTE`, notification `VERIFICATION_ECHEANCE` aux responsables du centre (GERANT, RESPONSABLE). `ECHU` → niveau `ESCALADE`, notification `VERIFICATION_ECHUE` aux responsables + `REFERENT_QUALITE` + `SIEGE_QUALITE`. `A_JOUR`, `SANS_PREUVE`, `NON_APPLICABLE` → alerte ouverte résolue. `JAMAIS` → pas d'alerte. Une notification seulement au **changement** de niveau. Lien de notification : `/controles?centre=<id>`. Texte : « « <engagement> » arrive à échéance le JJ/MM/AAAA. » / « « <engagement> » n'est plus vérifié depuis le JJ/MM/AAAA. »

- [ ] **Step 1: Tests** : J-20 → une alerte `ALERTE` + notifications aux responsables ; rejouer le même jour → aucune nouvelle notification ; passage à échu → même alerte en `ESCALADE`, siège notifié ; nouvelle vérification → alerte `RESOLUE` ; couple passé non applicable → alerte résolue **[RF 4]**.
- [ ] **Step 2:** FAIL. **Step 3:** Implémenter et brancher dans `src/lib/taches/service.ts`. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(verifications): alertes d'échéance`.

---

### Task 6: Tableau de bord « Contrôles »

**Files:**

- Create: `src/app/(application)/controles/page.tsx`, `controles.module.css`, `matrice.tsx`, `liste.tsx`, `pastille-statut.tsx`, `page.integration.test.tsx`
- Modify: `src/app/(application)/layout.tsx` (entrée de menu « Contrôles », visible si `peut(acteur, 'REGISTRE_LIRE')`, placée en tête du groupe de pilotage)

**Interfaces:**

- Consumes: `lireRegistre`, `LIBELLE_STATUT_CONTROLE`, `StatutControle`.
- Produces: route `/controles` avec paramètres `?vue=matrice|centre|engagement&centre=<id>&engagement=<id>&statut=<StatutControle>&critere=<code>`. `PastilleStatut({ statut })` réutilisée par la Task 7.

Comportement :

- **Matrice** (défaut pour le siège) : lignes = centres, colonnes = engagements groupés par critère, cellule = `PastilleStatut` cliquable vers la vue centre ; compteurs par statut en tête ; filtres critère / statut. Un acteur limité à un centre arrive directement sur la vue centre.
- **Vue centre** : 31 lignes, colonnes Engagement, Statut, Vérifié le, Par, Échéance, Preuve (lien vers la visualisation existante du document ; « preuve retirée » sinon ; « sans preuve » en orange), bouton « Vérifier » si `VERIFICATION_ECRIRE`.
- **Vue engagement** : une ligne par centre, mêmes colonnes.
- `PastilleStatut` réutilise `@/ui/pastille` ; texte toujours présent (pas de couleur seule), hachures pour « Non applicable ».

- [ ] **Step 1: Test** (gabarit `administration/page.integration.test.tsx`) : siège → matrice avec compteurs ; collaborateur → vue de son centre seulement, 31 lignes, bouton « Vérifier » présent ; directeur régional → seulement les centres de sa région.
- [ ] **Step 2:** FAIL. **Step 3:** Implémenter. **Step 4:** PASS + `pnpm lint`.
- [ ] **Step 5:** `pnpm dev`, ouvrir `/controles` avec le compte siège de démonstration : la matrice s'affiche, défilement horizontal, en-têtes figés.
- [ ] **Step 6:** Commit `feat(controles): tableau de bord des vérifications`.

---

### Task 7: Vérifier, historique, annuler

**Files:**

- Create: `src/app/(application)/controles/[centreId]/[engagementId]/page.tsx`, `formulaire-verification.tsx` (client), `actions.ts`, `formulaire-verification.test.tsx`

**Interfaces:**

- Consumes: `enregistrerVerification`, `annulerVerification`, `historique`, `listerDocuments` (`@/lib/documents/service`, filtrés sur centre + engagement, hors refusés/supprimés), `PastilleStatut`.
- Produces: server actions `enregistrer(formData)` et `annuler(formData)` renvoyant `{ erreur?: string }`, puis `revalidatePath('/controles')`.

Comportement :

- Page : statut courant, formulaire, historique (plus récente en tête ; annulées barrées avec motif, auteur et date).
- Formulaire : choix du document (dernière version), date du contrôle (défaut aujourd'hui, `max` = aujourd'hui, `min` = J-30), commentaire, échéance prévue affichée avant envoi. Lien « Déposer une preuve » vers le dépôt existant.
- Sans document : `<dialog>` modale avec le texte exact des contraintes globales, boutons « Annuler » / « Confirmer » ; « Confirmer » envoie `confirmeSansPreuve=1`.
- Annulation (si `VERIFICATION_ANNULER`) : champ motif obligatoire.
- Messages d'erreur en français pour chaque code de `ErreurVerification`.

- [ ] **Step 1: Test** (composant) : sans document, cliquer « Enregistrer » ouvre la boîte de dialogue avec le texte exact ; « Annuler » n'envoie rien ; avec un document, pas de boîte de dialogue.
- [ ] **Step 2:** FAIL. **Step 3:** Implémenter. **Step 4:** PASS.
- [ ] **Step 5:** `pnpm dev` : vérifier un engagement avec et sans preuve avec le compte collaborateur de démonstration, puis l'annuler avec le compte gérant ; la matrice reflète chaque changement.
- [ ] **Step 6:** Commit `feat(controles): saisie, historique et annulation des vérifications`.

---

### Task 8: Administration — durées et applicabilité

**Files:**

- Create: `src/app/(application)/administration/validite/page.tsx`, `actions.ts`, `page.integration.test.tsx`
- Modify: `src/app/(application)/controles/liste.tsx` (bouton « Non applicable » / « Rendre applicable » si `APPLICABILITE_GERER`, motif demandé)
- Modify: `src/app/(application)/layout.tsx` (entrée « Durées de validité » dans le groupe administration, si `VALIDITE_REGLER`)

**Interfaces:**

- Consumes: `reglerDureeValidite`, `definirApplicabilite`.

- [ ] **Step 1: Test** : le siège voit les 31 engagements groupés par critère avec leur durée (12 par défaut) et la modifie (1 à 60 mois, sinon erreur) ; un gérant reçoit l'écran d'accès refusé ; le siège marque un couple non applicable depuis la vue centre et la pastille change.
- [ ] **Step 2:** FAIL. **Step 3:** Implémenter. **Step 4:** PASS.
- [ ] **Step 5:** `pnpm format:check && pnpm lint && pnpm test && pnpm test:integration` — tout PASS.
- [ ] **Step 6:** Mettre à jour `SPEC.md` (matrice 2.2 : nouvelles actions ; section registre) et `CLAUDE.md` si une commande change. Commit `feat(administration): durées de validité et applicabilité`.
