# Administration : messagerie et Dropbox réglables, page en cartes

Date : 30/11/2026 · Dépôt `dbenouaisch/AFNOR` · Branche `feat/admin-cartes`

## 1. Intention

L'administrateur d'Idéal doit pouvoir changer lui-même la boîte d'envoi des courriels, l'adresse de réponse et la connexion Dropbox, sans passer par le propriétaire du projet (aujourd'hui ces réglages vivent dans `instance.env` sur le PC et demandent une intervention et un redémarrage). En même temps, la page Administration, devenue une pile de formulaires, est réorganisée en cartes thématiques.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**

- A1. Messagerie réglable à l'écran : serveur (hôte), port, chiffrement, identifiant, mot de passe ou clé API, adresse et nom d'expéditeur.
- A2. Adresse de réponse (Reply-To) réglable, facultative (vide = les réponses vont à l'expéditeur), format validé, aperçu des en-têtes `From` et `Reply-To` tels qu'ils partiront.
- A3. Dropbox connecté depuis l'écran par un bouton « Connecter Dropbox » (OAuth), avec sous-dossier, bouton de test, statut actif ou inactif, et déconnexion.
- B. Page Administration organisée en cartes : titre, courte description, contrôles, bouton d'enregistrement propre à la carte.
- Toute modification prend effet sans redémarrage et est inscrite au journal d'activité (sans aucune valeur secrète).

**Non-objectifs**

- Modifier `instance.env` ou piloter Docker depuis l'application.
- Gérer l'application Dropbox elle-même (clé et secret de l'application restent réglés par le propriétaire dans `instance.env`).
- Une page d'administration multi-clients : chaque installation a sa propre page, pour son seul client.

**Anti-objectifs (échec même si « ça marche »)**

- Un secret (mot de passe SMTP, jeton Dropbox) affiché, renvoyé au navigateur, écrit en clair en base ou dans le journal.
- Un réglage qui permet d'écrire hors de l'espace Dropbox de l'installation (`/cockpit-nf518/<client>/<environnement>/`).
- Des preuves déjà déposées qui deviennent introuvables sans que l'administrateur en ait été clairement averti (changement de compte Dropbox).
- Un réglage erroné qui empêche l'application de démarrer ou qui verrouille l'administrateur hors de la page pour le corriger.

## 3. Existant

- Page `src/app/(application)/administration/page.tsx`, droit `ADMINISTRATION_ECRIRE` (rôle ADMIN seul). Blocs : évaluation des règles, seuils des statuts, sociétés et régions, centres (liste filtrable), lien vers le journal.
- Messagerie : `src/lib/courrier/index.ts` lit `MAIL_SMTP_URL` et `MAIL_EXPEDITEUR` au démarrage ; `CourrierSmtp` (nodemailer) n'envoie ni Reply-To ni nom séparé. En production, démarrage refusé sans messagerie.
- Dropbox : `src/lib/stockage/index.ts` lit `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`, `DROPBOX_REFRESH_TOKEN` ; instance unique mise en cache (`getStockage()`) ; clés sous `racineEspace(espaceStockage())`.
- Table `Parametre` (clé, valeur, description) : utilisée pour les seuils.
- Chiffrement AES-256-GCM existant (`src/lib/auth/chiffrement.ts`), clé dérivée de `SESSION_SECRET` par HKDF.

## 4. Approches envisagées

|                 | Approche                                                                                                                          | Décision                                               |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **1 (retenue)** | Réglages en base, secrets chiffrés, valeurs de `instance.env` comme point de départ et secours ; effet immédiat ; boutons de test | Rend l'administrateur autonome sans toucher au PC      |
| 2               | L'écran affiche l'état et teste, les changements restent dans `instance.env`                                                      | Écartée : l'administrateur n'est pas autonome          |
| 3               | L'écran réécrit `instance.env` et redémarre l'installation                                                                        | Écartée : donnerait à l'application la main sur Docker |

Dropbox (variante retenue : **a**) : bouton « Connecter Dropbox » (OAuth, l'administrateur autorise son compte) plutôt que **b** (copier-coller clé, secret et jeton).

## 5. Ce qui est décidé

### 5.1 Stockage des réglages

- Les réglages vivent en base. Secrets (mot de passe/clé SMTP, jeton de renouvellement Dropbox) chiffrés avec le chiffrement existant, clé dérivée de `SESSION_SECRET` avec un libellé distinct de celui du double facteur.
- Les secrets ne sortent jamais du serveur : l'écran affiche « défini le … » et un bouton « Remplacer » ; un champ secret laissé vide à l'enregistrement conserve la valeur existante.
- Priorité : réglage en base s'il existe, sinon `instance.env`. Le démarrage en production reste refusé seulement si **ni** la base **ni** `instance.env` ne fournissent de messagerie (le premier démarrage d'une installation neuve reste couvert par `instance.env`).
- Un enregistrement remplace l'instance de messagerie ou de stockage en mémoire : effet sans redémarrage. Le worker relit les réglages au début de chaque tâche _(choix de Claude)_.
- Réglage en base présent mais défaillant : **échec visible, pas de repli silencieux** sur `instance.env` _(choix de Claude)_ : l'envoi ou le dépôt échoue avec une erreur journalisée, la carte passe « En erreur ». Bouton « Revenir à la configuration du serveur » qui efface le réglage en base.
- Secret indéchiffrable (par exemple après changement de `SESSION_SECRET`) : la carte affiche « À redéfinir », l'application démarre quand même _(choix de Claude)_.
- Journal : « Messagerie modifiée (champs : hôte, port…) », « Dropbox connecté (compte : <e-mail du compte>) », etc. Jamais de valeur secrète.

### 5.2 Carte « E-mails et notifications » (A1, A2)

- Champs : hôte, port, chiffrement (`TLS` implicite, `STARTTLS`, `Aucun`), identifiant, mot de passe ou clé API (secret), adresse d'expéditeur, nom d'expéditeur, adresse de réponse (facultative).
- Validation : adresses au format e-mail, port 1–65535, nom sans retour à la ligne (pas d'injection d'en-tête).
- Aperçu en direct sous le formulaire : `From: Nom <adresse>` et `Reply-To: <adresse>` (ou « réponses vers l'expéditeur »).
- « Envoyer un e-mail de test » : envoie, avec les valeurs saisies non encore enregistrées, un courriel à l'adresse de l'administrateur connecté ; affiche le succès ou l'erreur du serveur (sans secret). Le mot de passe enregistré n'est réutilisé pour un test que si hôte, port et identifiant sont inchangés ; sinon il faut le ressaisir (empêche d'envoyer le mot de passe enregistré vers un autre serveur) _(choix de Claude)_.
- Tous les courriels de l'application portent ensuite `From` et `Reply-To` réglés.

### 5.3 Carte « Intégrations et stockage » (A3)

- Statut : Connecté (compte Dropbox, dossier, dernier test réussi) / Non connecté / Inactif / En erreur.
- « Connecter Dropbox » : flux OAuth avec l'application Dropbox du propriétaire (clé et secret dans `instance.env`), adresse de retour `APP_URL/administration/dropbox/retour`, jeton de renouvellement chiffré en base, paramètre `state` contre la falsification.
- Sous-dossier facultatif, ajouté **sous** `/cockpit-nf518/<client>/<environnement>/` : caractères limités (lettres, chiffres, `-`, `_`, `/` entre segments), refus de `..`, de `/` initial et de segments vides.
- « Tester la connexion » : écrit, relit et supprime un petit fichier dans l'espace (la sonde existante).
- Actif / Inactif : inactif = dépôts de documents refusés avec un message clair ; la lecture des documents existants reste possible tant que le compte est connecté.
- **Changement de compte ou de sous-dossier bloqué dès qu'un document ou un import existe** (décision du propriétaire) : l'écran l'explique ; reconnecter le **même** compte Dropbox reste possible (jeton expiré, réautorisation). Le compte est reconnu par son identifiant Dropbox (`account_id`), mémorisé à la première connexion.
- **Déconnecter** _(choix de Claude)_ : supprime le jeton enregistré en base ; l'installation revient alors au jeton de `instance.env` s'il existe, sinon « Non connecté » (dépôts et lectures refusés avec un message clair). Bloqué aussi si des documents existent et qu'aucun jeton de secours ne pointe vers le même compte.
- **Actif / Inactif** est un interrupteur indépendant du jeton. **En erreur** = la dernière opération ou le dernier test a échoué (jeton refusé, application Dropbox changée) ; l'écran reste utilisable pour corriger.
- OAuth _(choix de Claude)_ : `token_access_type=offline`, portées `files.metadata.read`, `files.metadata.write`, `files.content.read`, `files.content.write`, `state` aléatoire dans un cookie httpOnly signé valable 10 minutes. Prérequis documenté pour le propriétaire : application Dropbox en « App folder », adresse de retour `APP_URL/administration/dropbox/retour` ajoutée dans ses « Redirect URIs ». Le compte autorisé peut être celui du client ou celui du propriétaire.

### 5.4 Page en cartes (B)

Proposition (choix de Claude, à corriger) — ordre de la page :

1. **Réseau** : sociétés, régions, centres (création, activation, liste filtrable).
2. **Référentiel et évaluation** : seuils des statuts, lancer l'évaluation.
3. **E-mails et notifications** (5.2).
4. **Intégrations et stockage** (5.3).
5. **Identité et accès** : liens vers la gestion des comptes du siège et des équipes, rappel du double facteur obligatoire.
6. **Conformité et journal** : lien vers le journal d'activité seulement (décision du propriétaire) ; les exports feront l'objet d'un projet suivant.

Chaque carte : titre, une phrase de description, ses contrôles, son propre bouton Enregistrer (un formulaire par carte) ; un message de réussite ou d'erreur affiché dans la carte. Mise en page en une colonne sur téléphone.

## 6. Laissé au constructeur

- Le schéma exact en base (table dédiée ou `Parametre`), tant que les secrets sont chiffrés et jamais renvoyés.
- Le découpage des composants et des actions serveur.
- Le style des cartes, dans le système visuel existant.
- La conversion de `MAIL_SMTP_URL` existant vers les champs séparés pour l'affichage initial.

## 7. Décisions du propriétaire (30/11/2026)

- Changement de compte Dropbox ou de sous-dossier : **bloqué** dès que des documents existent.
- Carte « Conformité » : **lien vers le journal seulement**.
