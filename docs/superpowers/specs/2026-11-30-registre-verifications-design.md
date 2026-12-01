# Registre des vérifications des engagements NF518 — conception

Date : 30/11/2026. Statut : validé le 30/11/2026.

## Intention

Le cœur de l'application est de prouver, centre par centre, que **chacun des 31 engagements du référentiel
NF518 r6 a été vérifié et le reste**. Aujourd'hui, l'outil ne connaît que des scores calculés (simulés, faute
d'import réel) qui ne couvrent que 7 engagements sur 31. Il n'existe aucune trace d'un contrôle humain :
« tel engagement, dans tel centre, vérifié tel jour par telle personne, valable jusqu'à telle date, preuve ici ».

Le registre devient l'écran principal de suivi. Les scores calculés restent un indicateur complémentaire.

## Faits métier (validés le 30/11/2026)

- Une vérification est faite par **une personne du centre** (collaborateur) ou **le responsable du site**.
  Elle ouvre le fichier de preuve sur Dropbox, le contrôle, puis coche « vérifié » et enregistre.
- On garde **qui** a validé et **quand**.
- La validation **sans preuve** est permise, après confirmation dans une fenêtre (pop-up).
- Échéance (option C) : **durée de validité par défaut par engagement**, réglée par le siège ; si le document
  porte sa propre date de fin (ex. certificat d'étalonnage), **elle prime**.
- Seuil « bientôt échu » : **30 jours**.
- Tableau de bord visible **par boutique** et **par engagement**.

## Objectifs

1. Enregistrer une vérification pour un couple centre × engagement : auteur, date, échéance, preuve Dropbox
   facultative, mention « sans preuve ».
2. Conserver l'historique complet (une vérification n'est jamais modifiée ni écrasée).
3. Régler, au siège, la durée de validité par défaut de chaque engagement.
4. Un tableau de bord avec deux vues : matrice centres × engagements, et détail par boutique / par engagement.
5. Des alertes à l'approche et au dépassement de l'échéance.

## Non-objectifs

- Remplacer ou modifier le calcul des scores (imports Cosium / Wizzville) : il reste tel quel, à côté.
- Saisir les colonnes Détail / Moyen / Preuve du référentiel PDF (chantier séparé).
- Modéliser les exigences d'organisation 2.1.2 à 2.1.4 (personnel, réclamations, satisfaction).
- Lier le registre au parcours de certification (l'auto-évaluation reste une étape cochée à la main).

## Anti-objectifs

- Une case cochée qu'on ne distingue pas d'une case prouvée : une validation sans preuve doit **se voir**
  partout (tableau de bord, détail, export pour l'auditeur).
- Perdre l'historique : le jour de l'audit, on doit montrer toutes les vérifications passées.
- Une échéance que chacun fixe à sa guise : la règle est commune à tous les centres.

## Approches considérées

- **A. Registre dédié (retenue).** Nouvelle table de vérifications + durée de validité sur l'engagement. Le
  tableau de bord se calcule sur la dernière vérification de chaque couple. Colle au travail réel, garde
  l'historique, ne touche pas aux documents existants. Coût : une table, des écrans.
- **B. Champs « vérifié par / le » sur `Document`.** Le moins coûteux, mais impossible de valider sans preuve.
  Écartée.
- **C. Points de contrôle d'audit (`PointAudit` / `Constat`).** Liés à un audit daté, pas à un suivi continu.
  Écartée.

## Conception

### Données (Prisma)

- `Engagement.dureeValiditeMois Int @default(12)` : durée par défaut, jamais nulle (12 mois amorcés pour chaque
  engagement), ajustée par le siège entre 1 et 60 mois.
- Nouveau modèle `Verification` (immuable, ajout seul) :
  - `centreId`, `engagementId`
  - `verifiePar` (utilisateur), `verifieLe` (date du contrôle, jour UTC), `createdAt`
  - `documentId String?` → `Document` existant (preuve stockée dans Dropbox)
  - `sansPreuve Boolean` (vrai si aucun document ; confirmé par pop-up)
  - `echeance Date` (calculée et figée à l'enregistrement)
  - `origineEcheance` : `DUREE_ENGAGEMENT` | `DOCUMENT`
  - `commentaire String?`
  - index `(centreId, engagementId, verifieLe)`
- Pas de colonne de statut : le statut est **dérivé** (même principe que « À renouveler » sur `Document`).

### Échéance

- Si le document joint a une `echeance` → elle prime (`origineEcheance = DOCUMENT`).
- Sinon `verifieLe + dureeValiditeMois` (`DUREE_ENGAGEMENT`). La durée existe toujours (12 mois par défaut) :
  aucune vérification n'est sans fin.

### Statut dérivé (par couple centre × engagement, sur la dernière vérification)

| Statut             | Règle                             | Couleur |
| ------------------ | --------------------------------- | ------- |
| Jamais vérifié     | aucune vérification               | gris    |
| Échu               | `echeance < aujourd'hui`          | rouge   |
| Bientôt échu       | `echeance` dans moins de 30 jours | jaune   |
| Validé sans preuve | `sansPreuve` et non échu          | orange  |
| À jour             | sinon                             | vert    |

Le seuil de 30 jours est un `Parametre` (table existante) pour pouvoir l'ajuster sans déploiement.

### Droits

- Nouveau droit `VERIFICATION_ECRIRE` dans la matrice (`src/lib/droits`) : rôles centre `COLLABORATEUR`,
  `RESPONSABLE`, `GERANT` sur **leur** centre.
- Lecture du registre : mêmes périmètres que la lecture des scores (centre, région, réseau selon le rôle).
- `REGLAGE_VALIDITE` (durée par engagement) : `SIEGE_QUALITE` et `ADMIN`.
- Chaque vérification est inscrite au journal (`JournalActivite`, action `verification.enregistree`).

### Écrans

1. **Tableau de bord « Contrôles »** (nouvelle entrée de navigation, écran principal) :
   - vue **matrice** : lignes = centres du périmètre, colonnes = engagements regroupés par thème, pastille
     colorée par cellule ; compteurs par statut en tête ; filtres thème / région / statut ;
   - bascule **par boutique** : liste des 31 engagements du centre, statut, dernière vérification (qui, quand),
     échéance, lien vers la preuve ;
   - bascule **par engagement** : liste des centres pour cet engagement, mêmes colonnes.
2. **Vérifier un engagement** (depuis une cellule ou une ligne) : choisir le document Dropbox du centre pour
   cet engagement (ou en déposer un via le dépôt existant), date du contrôle (défaut : aujourd'hui, pas de date
   future), commentaire. Sans document → pop-up « Aucune preuve n'est jointe. Confirmez-vous avoir vérifié cet
   engagement ? ». L'échéance calculée est affichée avant d'enregistrer.
3. **Historique** d'un couple centre × engagement : toutes les vérifications, plus récente en tête.
4. **Administration › Durées de validité** : tableau des 31 engagements avec la durée en mois.

La preuve s'ouvre par la visualisation existante des documents (sans téléchargement, accès journalisé).

### Alertes

Réutilise `src/lib/alertes` (tâche nocturne existante) avec une nouvelle famille `VERIFICATION` :

- passage en **bientôt échu** → notification au centre ;
- passage en **échu** → notification au centre + responsable du site + siège qualité (niveau ESCALADE) ;
- l'alerte se **résout** d'elle-même à la vérification suivante.

## Décisions du demandeur (après relecture, 30/11/2026)

- **Collaborateur** : il vérifie les **31 engagements** de son centre (pas seulement ceux qui lui sont confiés)
  et voit **tout le tableau de bord de son centre**. Les droits `VERIFICATION_ECRIRE` et la lecture du registre
  incluent donc `COLLABORATEUR` sur son centre, contrairement à `SCORE_CENTRE`.
- **Siège et administrateur (décision du 30/11/2026, après livraison)** : `SIEGE_QUALITE` et `ADMIN` peuvent
  aussi enregistrer une vérification, dans tous les centres. Ils ne peuvent pas l'annuler (réservé au gérant et au
  responsable du centre). Ils ne voient pas les preuves « centre seulement » : leur liste de preuves se limite à
  celles qu'ils peuvent ouvrir.
- **Non applicable** : certains engagements peuvent ne pas concerner un centre. Le **siège** (SIEGE_QUALITE,
  ADMIN) marque un couple centre × engagement « Non applicable » (motif obligatoire, journalisé, réversible).
  Nouveau modèle `ApplicabiliteEngagement` (centreId, engagementId, motif, decidePar, decideLe). Statut dérivé
  « Non applicable » (gris hachuré), exclu des compteurs et des alertes.

## Décisions du concepteur (après relecture, à vérifier par le demandeur)

- **Preuve figée** : la vérification pointe une `DocumentVersion` précise (pas seulement le `Document`). Les
  documents refusés ou supprimés ne sont pas proposés. Si le document est supprimé plus tard, la vérification
  reste, avec la mention « preuve retirée ».
- **Échéance figée** : la date calculée à l'enregistrement fait foi ; une modification ultérieure de
  `Document.echeance` ne change pas la vérification. Un document **déjà échu** est refusé comme preuve.
- **Durées amorcées** : chaque engagement reçoit une durée de 12 mois à l'amorçage, actives d'emblée ; le siège
  les ajuste. L'enregistrement n'est donc jamais bloqué le premier jour.
- **Antidatage** : date du contrôle au plus 30 jours dans le passé, jamais dans le futur.
- **Erreur de saisie** : pas de modification ; le responsable du site (GERANT / RESPONSABLE) peut **annuler**
  une vérification (motif obligatoire, journalisé). Une vérification annulée reste visible dans l'historique et
  ne compte plus pour le statut.
- **Alertes** : une seule alerte par couple centre × engagement, qui monte de niveau (ALERTE à J-30, ESCALADE
  à l'échéance). Destinataires : centre (GERANT, RESPONSABLE) ; à l'échéance, en plus REFERENT_QUALITE du
  centre et SIEGE_QUALITE.
- **Visibilité des preuves** : décision du demandeur (30/11/2026) — toute l'équipe du centre, collaborateur
  compris, lit les preuves « Centre » ou « Réseau qualité » rattachées à un engagement de son centre
  (`canAccessDocument`, document avec `engagementId`) ; « Privé qualité » reste fermé au centre. Pour le reste, on ne
  montre et ne
  propose que les documents que l'acteur peut ouvrir (`canAccessDocument`) ; une preuve illisible s'affiche
  « preuve jointe », sans titre ni lien, et ne peut pas être jointe à une vérification. Le lien « Déposer une
  preuve » n'apparaît qu'avec le droit `FICHIER_DEPOSER` hors tâche assignée (donc pas au collaborateur).

## Exigences complémentaires (décision du 30/11/2026, option C ; corrigé le 01/12/2026 d'après les règles NF 518 r6)

- Critère `ORGANISATION_SUIVI` « Organisation et suivi » dans le référentiel actif, avec 3 engagements : personnel
  diplômé et formation continue (§ 2.1.2.3) ; réponse aux réclamations sous 5 jours ouvrables (§ 2.1.3.2) ; mesure de
  la satisfaction des patients (§ 2.1.3.3). Vérifiés comme les autres (preuve, échéance, alertes).
- Correction du 01/12/2026 : « réclamations sous 15 jours » renommé en « réponse sous 5 jours ouvrables » (les
  15 jours concernent les demandes de renseignements de l'engagement « Accueil ») ; « période d'essai » retirée (absente
  des règles) ; « suivi semestriel » retiré (couvert par l'engagement officiel « Suivi prothétique » : au moins
  3 séances la 1re année, puis au moins 2 par an). La mise à jour du référentiel renomme la ligne existante (les
  vérifications restent) et ne supprime un intitulé retiré que s'il n'a aucune donnée rattachée.
- Indicateurs calculés, affichés dans « Vérifier » sans changer le statut (`src/lib/verifications/indicateurs.ts`,
  fenêtre de 12 mois) : part des réclamations clôturées sous 5 jours ouvrables (lundi au vendredi, jours fériés non
  retirés ; l'application ne connaît que la date de clôture, pas la première réponse) et réclamations ouvertes au-delà ;
  part des patients satisfaits ou très satisfaits aux séances de suivi réalisées (aucune mesure = écart). Ce dernier
  indicateur ne remplace pas l'enquête de satisfaction du § 2.1.3.3 (3 à 6 mois après facturation, 8 thèmes).
- Pas encore calculé : personnel (aucune donnée).

## Laissé au constructeur

- Mise en page fine de la matrice (31 colonnes : regroupement par thème, défilement horizontal, en-têtes figés).
- Durées de validité initiales à proposer au siège (amorçage de données, modifiables ensuite).
- Export pour l'auditeur (CSV ou PDF du registre d'un centre) : souhaitable, hors lot 1 si trop gros.
