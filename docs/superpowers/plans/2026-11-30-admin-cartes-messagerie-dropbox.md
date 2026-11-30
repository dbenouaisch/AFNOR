# Administration en cartes, messagerie et Dropbox réglables : plan de mise en œuvre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Permettre à l'administrateur d'une installation de régler lui-même la messagerie (avec Reply-To) et la connexion Dropbox, dans une page Administration réorganisée en cartes.

**Architecture :** Une table `Reglage` garde les réglages par clé (`messagerie`, `dropbox`), secrets chiffrés à part. La messagerie et le stockage deviennent des services « dynamiques » : `getCourrier()` et `getStockage()` gardent leur signature mais relisent la configuration (base d'abord, `instance.env` ensuite) via un cache invalidé à chaque enregistrement. Dropbox se connecte par OAuth (deux routes), la page Administration est découpée en composants `Carte`.

**Tech Stack :** Next.js 16 (App Router, server actions, route handlers), TypeScript, Prisma 7, PostgreSQL 16, nodemailer, API Dropbox v2, Vitest.

**Spec :** `docs/superpowers/specs/2026-11-30-admin-cartes-messagerie-dropbox-design.md`

## Global Constraints

- Tout en français. Aucune nouvelle dépendance npm.
- Droit requis pour toute lecture ou écriture de ces réglages : `ADMINISTRATION_ECRIRE` (vérifié côté serveur, refus = 404 comme ailleurs).
- Un secret (mot de passe/clé SMTP, jeton Dropbox) n'est jamais renvoyé au navigateur, jamais écrit en clair en base, jamais dans le journal ni dans un message d'erreur affiché.
- Secrets chiffrés avec `chiffrer`/`dechiffrer` de `src/lib/auth/chiffrement.ts`, libellé HKDF `'reglages'` (distinct de `'secret-mfa'`, qui ne change pas).
- Priorité : réglage en base, sinon `instance.env`. Réglage en base défaillant = erreur visible, jamais de repli silencieux.
- Aucune clé de stockage hors de `racineEspace(espaceStockage())` ; le sous-dossier est ajouté dessous.
- Changement de compte Dropbox ou de sous-dossier refusé dès qu'il existe au moins une `DocumentVersion` ou un `Import` avec `cleStockage`.
- Chaque enregistrement est journalisé par `journaliser(db, …)` avec la liste des champs modifiés, sans valeurs secrètes.

## Review Focus

1. **Nom d'expéditeur ou adresse avec retour à la ligne** (`Cockpit\r\nBcc: x@y`) : refusé à la validation, aucun en-tête injecté. Test : tâche 2, `refuse un retour à la ligne dans le nom d'expéditeur`.
2. **Sous-dossier qui remonte** (`../autre`, `/abs`, `a//b`, `a/./b`) : refusé. Test : tâche 3, `refuse un sous-dossier qui sort de l'espace`.
3. **Mot de passe enregistré envoyé vers un nouvel hôte par le test d'envoi** : refusé tant que le mot de passe n'est pas ressaisi. Test : tâche 2, `le test refuse de réutiliser le mot de passe pour un autre hôte`.
4. **Secret indéchiffrable** (après changement de `SESSION_SECRET`) : état « À redéfinir », aucune exception au rendu de la page ni au démarrage. Test : tâche 1, `un secret indéchiffrable donne l'état a_redefinir`.
5. **Retour OAuth falsifié ou rejoué** (`state` absent, différent, expiré) : refusé, rien n'est enregistré. Test : tâche 4, `refuse un state invalide`.

---

### Task 1 : Table des réglages et secrets chiffrés

**Files :**

- Modify : `prisma/schema.prisma` (+ migration `pnpm db:migrate --name reglages`), `src/lib/auth/chiffrement.ts`
- Create : `src/lib/reglages/depot.ts`, `src/lib/reglages/depot.integration.test.ts`, `src/lib/reglages/depot.test.ts`

**Interfaces :**

- Produces :
  - Modèle `Reglage { cle String @id; valeur Json; secretChiffre String?; modifiePar String?; updatedAt DateTime @updatedAt }`
  - `chiffrer(clair, secret, usage = 'secret-mfa')`, `dechiffrer(chiffre, secret, usage = 'secret-mfa')` : `usage` devient l'`info` HKDF ; appels existants inchangés.
  - `type CleReglage = 'messagerie' | 'dropbox'`
  - `type LectureReglage<T> = { etat: 'absent' } | { etat: 'present'; valeur: T; secret: string | null; modifieLe: Date } | { etat: 'a_redefinir'; valeur: T; modifieLe: Date }`
  - `lireReglage<T>(db, cle: CleReglage): Promise<LectureReglage<T>>`
  - `ecrireReglage<T>(db, cle, valeur: T, secret: string | null | undefined, acteurId: string): Promise<void>` — `undefined` conserve le secret existant, `null` l'efface.
  - `effacerReglage(db, cle): Promise<void>`

- [ ] **Step 1 : Tests** — `depot.test.ts` : `chiffrer avec l'usage reglages ne se déchiffre pas avec secret-mfa`. `depot.integration.test.ts` : `écrit puis relit valeur et secret`, `secret absent de la ligne en clair` (la colonne `secretChiffre` ne contient pas le secret), `undefined conserve le secret, null l'efface`, `un secret indéchiffrable donne l'état a_redefinir` (écrire avec un `SESSION_SECRET`, relire avec un autre), `effacerReglage → absent`.
- [ ] **Step 2 :** `pnpm test src/lib/reglages` et `pnpm test:integration` → échec.
- [ ] **Step 3 : Implémenter** (secret lu via `getSessionSecret()`).
- [ ] **Step 4 :** tests → succès ; `pnpm test`, `pnpm lint`.
- [ ] **Step 5 : Commit** `feat(reglages): table des réglages et secrets chiffrés`

### Task 2 : Messagerie réglable (Reply-To, aperçu, test d'envoi)

**Files :**

- Create : `src/lib/reglages/messagerie.ts`, `src/lib/reglages/messagerie.test.ts`, `src/lib/reglages/messagerie.integration.test.ts`
- Modify : `src/lib/courrier/smtp.ts`, `src/lib/courrier/index.ts`, `src/lib/courrier/types.ts`, `src/worker/index.ts` (ou `src/lib/taches/service.ts`)

**Interfaces :**

- Consumes : tâche 1.
- Produces :
  - `type Chiffrement = 'TLS' | 'STARTTLS' | 'AUCUN'`
  - `type ReglagesMessagerie = { hote: string; port: number; chiffrement: Chiffrement; identifiant: string; adresseExpediteur: string; nomExpediteur: string; adresseReponse: string | null }`
  - `validerMessagerie(donnees: unknown): ReglagesMessagerie` (zod ; lève une erreur lisible en français)
  - `entetes(r: ReglagesMessagerie): { from: string; replyTo: string | null }` — `from` = `"Nom" <adresse>` correctement encodé.
  - `depuisUrlSmtp(url: string, expediteur: string): ReglagesMessagerie` (lecture de `MAIL_SMTP_URL`/`MAIL_EXPEDITEUR` pour l'affichage initial ; le mot de passe de l'URL n'est jamais renvoyé)
  - `type EtatMessagerie = { source: 'base' | 'serveur' | 'aucune'; reglages: ReglagesMessagerie | null; motDePasseDefini: boolean; aRedefinir: boolean; modifieLe: Date | null }`
  - `lireEtatMessagerie(db): Promise<EtatMessagerie>`
  - `enregistrerMessagerie(db, acteur, donnees: unknown, motDePasse: string | undefined): Promise<void>` (journalise les noms des champs modifiés ; `invaliderCourrier()`)
  - `revenirMessagerieServeur(db, acteur): Promise<void>`
  - `envoyerTest(db, acteur, donnees: unknown, motDePasse: string | undefined): Promise<{ ok: true } | { ok: false; erreur: string }>` — destinataire : e-mail de l'acteur ; réutilise le mot de passe enregistré seulement si `hote`, `port` et `identifiant` sont inchangés.
  - Dans `src/lib/courrier/index.ts` : `getCourrier()` garde sa signature et renvoie un service qui résout la configuration à chaque envoi (cache mémoire) ; `invaliderCourrier(): void`. `CourrierSmtp` prend `{ transport: options nodemailer, from, replyTo }`.
  - Le worker appelle `invaliderCourrier()` au début de chaque tâche.

Le refus de démarrage actuel en production (`messagerie est obligatoire`) devient : erreur à l'envoi si ni base ni `instance.env` ne fournissent de configuration ; l'application démarre (l'administrateur doit pouvoir ouvrir la page pour configurer).

- [ ] **Step 1 : Tests** — unitaires : `refuse un retour à la ligne dans le nom d'expéditeur`, `refuse une adresse de réponse mal formée`, `port hors 1–65535 refusé`, `entetes avec et sans Reply-To` (`replyTo` null quand vide), `depuisUrlSmtp lit hôte, port, chiffrement (smtps → TLS) et identifiant`. Intégration : `le test refuse de réutiliser le mot de passe pour un autre hôte`, `enregistrer puis getCourrier envoie avec From et Reply-To réglés` (service courrier en mémoire existant), `réglage en base défaillant : l'envoi échoue, pas de repli sur instance.env`, `le journal ne contient pas le mot de passe`.
- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** `pnpm test`, `pnpm test:integration`, `pnpm lint` → succès.
- [ ] **Step 5 : Commit** `feat(messagerie): réglages en base, Reply-To et test d'envoi`

### Task 3 : Dropbox réglable (sous-dossier, actif, blocage, test)

**Files :**

- Create : `src/lib/reglages/dropbox.ts`, `src/lib/reglages/dropbox.test.ts`, `src/lib/reglages/dropbox.integration.test.ts`
- Modify : `src/lib/stockage/index.ts`, `src/lib/stockage/dropbox.ts`, `src/lib/documents/contexte.ts` (et ses appelants), `src/lib/taches/service.ts`

**Interfaces :**

- Consumes : tâche 1 ; `racineEspace`, `espaceStockage`, `sonderStockage` existants.
- Produces :
  - `type ReglagesDropbox = { accountId: string; compteEmail: string; sousDossier: string; actif: boolean; dernierTest: { le: string; ok: boolean; message: string } | null }`
  - `validerSousDossier(s: string): string` — `''` ou segments `[A-Za-z0-9_-]+` séparés par `/` ; refuse `..`, `.`, `/` initial ou final, segments vides.
  - `stockageUtilise(db): Promise<boolean>` — vrai s'il existe une `DocumentVersion` ou un `Import` avec `cleStockage`.
  - `type EtatDropbox = { source: 'base' | 'serveur' | 'aucune'; statut: 'connecte' | 'non_connecte' | 'inactif' | 'en_erreur' | 'a_redefinir'; reglages: ReglagesDropbox | null; verrouille: boolean }`
  - `lireEtatDropbox(db): Promise<EtatDropbox>`
  - `enregistrerConnexionDropbox(db, acteur, { jeton, accountId, compteEmail }): Promise<void>` — refuse si `verrouille` et `accountId` différent du compte enregistré.
  - `modifierDropbox(db, acteur, { sousDossier, actif }): Promise<void>` — refuse un changement de `sousDossier` si `stockageUtilise`.
  - `deconnecterDropbox(db, acteur): Promise<void>` — refuse si `stockageUtilise` et pas de jeton `instance.env` vers le même compte.
  - `testerDropbox(db, acteur): Promise<{ ok: boolean; message: string }>` — sonde existante, résultat mémorisé dans `dernierTest`.
  - `espaceEffectif(db): Promise<string>` — `espaceStockage()` + `/` + sous-dossier si non vide.
  - Dans `src/lib/stockage/index.ts` : `getStockage()` garde sa signature, résout la configuration à chaque opération (cache) ; `invaliderStockage(): void` ; `put` refusé avec `new StockageInactif()` (message français) quand `actif` est faux, lectures permises.
  - `depsDocuments()` devient `async` et utilise `espaceEffectif(db)` ; la réconciliation de nuit garde `espaceStockage()` (le sous-dossier est dedans).
  - `ConfigDropbox` : clé et secret d'application toujours lus dans `instance.env`.
  - Le worker appelle `invaliderStockage()` au début de chaque tâche (comme `invaliderCourrier()`).

- [ ] **Step 1 : Tests** — unitaires : `refuse un sous-dossier qui sort de l'espace` (`../autre`, `/abs`, `a//b`, `a/./b`, `a/`), `accepte '' et 'preuves/2026'`. Intégration : `changement de sous-dossier refusé quand un document existe`, `reconnexion du même compte permise quand verrouillé`, `autre compte refusé quand verrouillé`, `inactif refuse put mais permet get`, `déconnexion refusée quand des documents existent sans jeton de secours`, `espaceEffectif ajoute le sous-dossier`, `testerDropbox mémorise dernierTest` (stockage mémoire).
- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 : Implémenter** ; adapter les appelants de `depsDocuments()` (`grep -rn depsDocuments src`).
- [ ] **Step 4 :** `pnpm test`, `pnpm test:integration`, `pnpm lint` → succès.
- [ ] **Step 5 : Commit** `feat(dropbox): réglages en base, sous-dossier, actif et verrouillage`

### Task 4 : Connexion Dropbox par OAuth

**Files :**

- Create : `src/app/(application)/administration/dropbox/connecter/route.ts`, `src/app/(application)/administration/dropbox/retour/route.ts`, `src/lib/reglages/oauth-dropbox.ts`, `src/lib/reglages/oauth-dropbox.test.ts`

**Interfaces :**

- Consumes : `enregistrerConnexionDropbox` (tâche 3), `urlApplication()`, `exigerDroit('ADMINISTRATION_ECRIRE')`.
- Produces :
  - `URL_RETOUR = '/administration/dropbox/retour'`
  - `urlAutorisation(appKey: string, state: string, redirectUri: string): string` — `https://www.dropbox.com/oauth2/authorize` avec `response_type=code`, `token_access_type=offline`, `scope=files.metadata.read files.metadata.write files.content.read files.content.write`.
  - `echangerCode(code, redirectUri, config, http?): Promise<{ jeton: string; accountId: string }>` et `compteCourant(jeton, config, http?): Promise<{ accountId: string; email: string }>` (`users/get_current_account`), `http` injectable pour les tests.
  - `connecter` : génère un `state` aléatoire, le pose dans un cookie httpOnly, `SameSite=Lax`, `Secure` en production, signé, 10 minutes, puis redirige.
  - `retour` : vérifie le droit, le `state` (comparaison à temps constant), échange le code, lit le compte, appelle `enregistrerConnexionDropbox`, supprime le cookie, redirige vers `/administration?dropbox=ok` ou `?dropbox=erreur&motif=<code court>`.

- [ ] **Step 1 : Tests** — `urlAutorisation contient offline et les quatre portées`, `refuse un state invalide` (absent, différent, expiré → aucun appel à `enregistrerConnexionDropbox`), `échange réussi → enregistrement avec accountId et email`, `erreur Dropbox → redirection motif`.
- [ ] **Step 2 :** lancer → échec. **Step 3 :** implémenter. **Step 4 :** `pnpm test`, `pnpm lint`.
- [ ] **Step 5 : Commit** `feat(dropbox): connexion par OAuth depuis l'administration`

### Task 5 : Page Administration en cartes

**Files :**

- Create : `src/app/(application)/administration/carte.tsx` (+ styles), `src/app/(application)/administration/cartes/messagerie.tsx`, `src/app/(application)/administration/cartes/dropbox.tsx`
- Modify : `src/app/(application)/administration/page.tsx`, `formulaires.tsx`, `actions.ts`

**Interfaces :**

- Consumes : tâches 2, 3, 4.
- Produces : `Carte({ titre, description, children, id })` — `<section aria-labelledby>` avec `<h2>`, une phrase, contenu ; message d'état propre à la carte. Actions serveur : `reglerMessagerie`, `testerMessagerie`, `revenirMessagerie`, `reglerDropbox`, `testerConnexionDropbox`, `deconnecterDropbox` (forme `(_e: EtatAdmin, f: FormData)` existante).

Ordre et contenu des cartes (copie de la conception) : 1. **Réseau** (sociétés, régions, centres, liste filtrable) ; 2. **Référentiel et évaluation** (seuils, lancer l'évaluation) ; 3. **E-mails et notifications** ; 4. **Intégrations et stockage** ; 5. **Identité et accès** (liens vers comptes du siège et équipes, rappel double facteur obligatoire) ; 6. **Conformité et journal** (lien vers le journal seulement).

Carte E-mails : champs de `ReglagesMessagerie`, champ mot de passe vide avec « défini le … » + « Remplacer », aperçu `From`/`Reply-To` mis à jour à la saisie (composant client, sans secret), boutons Enregistrer, Envoyer un e-mail de test, Revenir à la configuration du serveur ; source affichée (base / serveur / aucune). Carte Dropbox : statut, compte, dernier test, bouton « Connecter Dropbox » (lien vers `/administration/dropbox/connecter`), sous-dossier (désactivé avec explication si verrouillé), Actif/Inactif, Tester, Déconnecter ; message issu de `?dropbox=…`.

- [ ] **Step 1 : Tests** — `aucun secret dans le HTML rendu` (rendu serveur de la page avec un réglage contenant un mot de passe et un jeton connus : ni l'un ni l'autre dans la sortie), `les six cartes dans l'ordre` (titres `h2`), `sous-dossier désactivé quand verrouillé`.
- [ ] **Step 2 :** lancer → échec. **Step 3 :** implémenter. **Step 4 :** `pnpm test`, `pnpm lint`, `pnpm build`.
- [ ] **Step 5 : Commit** `feat(administration): page organisée en cartes`

### Task 6 : Documentation

**Files :** Modify `docs/exploitation.md` ; Create `docs/adr/0013-reglages-messagerie-dropbox-en-base.md`

- [ ] **Step 1 :** ADR (contexte : autonomie de l'administrateur ; décision : base chiffrée, priorité base puis `instance.env`, OAuth ; alternatives écartées ; conséquences : secrets dans les sauvegardes, `SESSION_SECRET` à ne pas changer sans ressaisie).
- [ ] **Step 2 :** `exploitation.md` : prérequis — application Dropbox en « App folder » et adresse de retour `APP_URL/administration/dropbox/retour` dans ses « Redirect URIs » ; ce que l'administrateur peut régler ; comment revenir à la configuration du serveur.
- [ ] **Step 3 :** `pnpm format:check`, `pnpm lint`, `pnpm test`. **Step 4 : Commit** `docs: réglages de messagerie et Dropbox par l'administrateur`
