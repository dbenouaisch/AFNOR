# SPEC — Cockpit Qualité NF518 (Idéal Audition)

> Version 0.1 du 2026-11-28 — rédigée à partir de l'analyse de `prototype/` (14 écrans). Aucune ligne de code applicative n'existe encore.
> Cette spécification est à valider, ainsi que la section 9 (questions ouvertes), avant tout développement.

**Légende des marques** : **[P]** = présent dans le prototype · **[D]** = déduit du prototype (à valider) · **[H]** = hypothèse de cadrage proposée ici · **[?]** = à confirmer, voir section 9.

**Nature du prototype** : `prototype/` est l'export du canevas « Cockpit Qualité NF518 » (format `.dc.html`, un fichier par écran, plus `canvas.json` pour la disposition). Toutes les données sont codées en dur dans chaque fichier. Il n'y a ni persistance, ni appel réseau, ni gestionnaire d'événement sur la plupart des boutons. Seuls trois écrans ont un comportement simulé en mémoire : dépôt de preuves (écran 9), dépôt de preuve dans la tâche (écran 6) et dépôt d'exports (écran 3). Les fichiers appellent `./support.js` (exécuteur du canevas, non fourni) : ils servent de **référence fonctionnelle et visuelle**, pas de base de code.

---

## 1. Objectif de l'application

Le cockpit aide Idéal Audition (95 centres : 65 franchises et 30 succursales) à préparer et à tenir la certification **NF Service Audioprothésiste (NF518)**. Il lit chaque nuit des exports Cosium et Wizzville, calcule des indicateurs de conformité par centre et par engagement, déclenche alertes et actions, et gère les preuves déposées par les centres. Les centres suivent leurs tâches ; le siège qualité et les contrôleurs pilotent le réseau et conduisent les audits. Aucune donnée patient nominative n'est affichée ni stockée **[P]**.

---

## 2. Utilisateurs et rôles

### 2.1 Rôles identifiés

Le prototype nomme explicitement trois rôles côté centre (écran 13) et plusieurs rôles côté siège, dispersés dans les écrans. Les rôles ci-dessous sont **par affectation** : un utilisateur a un rôle global (siège) ou un rôle par centre.

| Rôle | Périmètre | Source |
|---|---|---|
| **Gérant multi-centres** (franchisé) | Tous les centres de sa société | [P] Equipe-acces, Mes-centres |
| **Responsable de centre** | Un centre | [P] Equipe-acces, Connexion |
| **Collaborateur** (audioprothésiste, assistante) | Un ou plusieurs centres, limité aux tâches assignées | [P] Equipe-acces |
| **Siège qualité** | Tout le réseau | [P] Connexion, Preuves-acces |
| **Contrôleur** (auditeur) | Tout le réseau ; accès aux fichiers d'un centre pendant son audit | [P] Audit, Preuves-acces |
| **Directeur régional** | Les succursales de sa région | [P] Preuves-acces (« voit les succursales de sa région ») |
| **Référent qualité** | Accompagne les centres ; ouvre les fichiers envoyés au siège | [D] Vue-centre, journal des ouvertures |
| **Administrateur technique** | Configuration, utilisateurs siège, référentiel | [H] absent du prototype |

### 2.2 Matrice de permissions proposée

L = lecture · É = écriture · — = aucun accès · (c) = limité à ses centres · (r) = limité à sa région · (a) = ses tâches assignées · (au) = pendant un audit en cours. Toute case marquée [?] est une proposition à valider.

| Fonction | Gérant | Resp. centre | Collab. | Siège qualité | Référent | Contrôleur | Dir. régional | Admin |
|---|---|---|---|---|---|---|---|---|
| Voir le cockpit réseau (écran 1) | — | — | — | L | L | L | L (r) [?] | L |
| Voir le score de son centre | L (c) | L (c) | — | L | L | L | L (r) | L |
| Voir la fiche d'un centre (écran 2) | — | — | — | L | L | L | L (r) | L |
| Voir sa vue centre (4, 5) | L (c) | L (c) | L limitée | — | — | — | — | — |
| Remplir une tâche (6, 7) | É (c) | É (c) | É (a) | — | — | — | — | — |
| Créer / modifier une action | É (c) [?] | É (c) | — | É | É | É | É (r) [?] | É |
| Déposer un fichier | É (c) | É (c) | É (a) | É | É | — | — | É |
| Envoyer un fichier au siège | É (c) | É (c) [?] | — | — | — | — | — | — |
| Voir les fichiers « Centre » | L (c) | L (c) | ses dépôts + preuves d'engagement | — | — | L (au) | — | — |
| Voir les fichiers « Réseau qualité » | L (c) | L (c) | — | L | L | L | L (r) | L |
| Valider une preuve | — | — | — | É | É | É [?] | — | É |
| Imports Cosium / Wizzville (3) | — | — | — | L, dépôt manuel | L | L | — | É |
| Contrôle continu et alertes (10) | — | — | — | L | L | L | L (r) | L |
| Mener un audit (8) | — | — | — | — | — | É | — | — |
| Notes « Partagée avec le centre » | L (c) | L (c) | — | L | L | É | — | L |
| Notes « Privée qualité » | — | — | — | L | L | É (les siennes) + L | — | L |
| Équipe et invitations (13) | É (c) | L (c) [?] | — | — | — | — | — | — |
| Faire avancer le parcours de certification (4) | — | — | — | É [?] | É [?] | — | — | É [?] |
| Utilisateurs siège, référentiel, seuils | — | — | — | — | — | — | — | É |
| Journal des ouvertures de ses fichiers | L (c) | L (c) | — | L | L | L | — | L |
| Voir le registre des vérifications | L (c) | L (c) | L (c) | L | L | L | L (r) | L |
| Enregistrer une vérification d'engagement | É (c) | É (c) | É (c) | É | — | — | — | É |
| Annuler une vérification | É (c) | É (c) | — | — | — | — | — | — |
| Régler la durée de validité d'un engagement | — | — | — | É | — | — | — | É |
| Déclarer un engagement non applicable à un centre | — | — | — | É | — | — | — | É |

**Règles transversales [P]** : un centre ne voit jamais un autre centre ; un franchisé ne voit que les centres de sa société ; un collaborateur ne voit ni le score ni les autres preuves, sauf les preuves rattachées à un engagement de son centre, qu'il doit pouvoir vérifier ; une note privée n'est jamais visible du centre ; l'accès du siège aux fichiers « Centre » s'ouvre à l'audit et se referme tout seul à sa clôture, avec notification à chaque changement. Tous les droits doivent être appliqués **côté serveur**, jamais seulement dans l'interface (mention reprise dans les pieds de page des écrans 9 et 13).

### Registre des vérifications

Le registre prouve, centre par centre, que chaque engagement NF518 a été vérifié et jusqu'à quelle date (statuts : à jour, échu, validé sans preuve, non applicable, jamais vérifié). Les centres saisissent et annulent leurs vérifications ; le siège qualité et l'administrateur peuvent aussi en saisir (pas en annuler) ; le siège qualité et l'administrateur règlent les durées de validité (`/administration/validite`) et déclarent un engagement non applicable à un centre (motif obligatoire, depuis le tableau de bord `/controles`). Conception et règles : `docs/superpowers/specs/2026-11-30-registre-verifications-design.md`.

**Exigences complémentaires** : un critère « Organisation et suivi » ajoute au registre trois exigences des règles NF 518 r6 absentes du tableau des engagements : personnel diplômé et formation continue (§ 2.1.2.3, au moins 40 h de formation sur 2 ans), réponse aux réclamations sous 5 jours ouvrables (§ 2.1.3.2), mesure de la satisfaction des patients (§ 2.1.3.3) ; `src/lib/referentiel/exigences-complementaires.ts`. Elles se vérifient comme les autres. Pour les réclamations et la satisfaction, la page « Vérifier » affiche en plus un indicateur calculé sur 12 mois (actions de type réclamation, jours ouvrables du lundi au vendredi sans les jours fériés ; ressenti saisi aux séances de suivi) ; il éclaire la vérification sans changer son statut. Le suivi des patients relève de l'engagement officiel « Suivi prothétique » (au moins 3 séances la 1re année, puis au moins 2 par an).

### 2.3 Parcours de connexion [P]

Après connexion : gérant multi-centres → liste de ses centres (écran 12) ; responsable de centre → directement sa vue centre (écran 4) ; siège qualité et contrôleur → cockpit réseau (écran 1). Collaborateur, directeur régional et référent : non précisés **[?]**.

---

## 3. Modèle de données

### 3.1 Diagramme

```mermaid
erDiagram
  SOCIETE ||--o{ CENTRE : possede
  REGION ||--o{ CENTRE : regroupe
  CENTRE ||--o{ AFFECTATION : "a pour membres"
  UTILISATEUR ||--o{ AFFECTATION : "est affecte"
  UTILISATEUR ||--o{ INVITATION : "est invite par"
  UTILISATEUR ||--o{ NOTIFICATION : recoit
  CENTRE ||--o{ PROFESSIONNEL : emploie
  CENTRE ||--o{ EQUIPEMENT : "est equipe de"
  ENGAGEMENT ||--|{ REGLE : "se mesure par"
  ENGAGEMENT ||--|{ POINT_AUDIT : "se controle par"
  CENTRE ||--o{ IMPORT : recoit
  CENTRE ||--o{ DOSSIER : "echantillon de"
  DOSSIER ||--o{ SEANCE_CONTROLE : suit
  REGLE ||--o{ EVALUATION : produit
  CENTRE ||--o{ EVALUATION : "est evalue par"
  CENTRE ||--o{ SCORE : "a pour score"
  ENGAGEMENT ||--o{ SCORE : "est note par"
  CENTRE ||--o{ ALERTE : "declenche"
  REGLE ||--o{ ALERTE : "motive"
  CENTRE ||--o{ ACTION : "doit traiter"
  ALERTE ||--o{ ACTION : "cree"
  AUDIT ||--o{ ACTION : "cree"
  ACTION }o--o{ DOSSIER : "porte sur"
  CENTRE ||--o{ AUDIT : "est audite"
  AUDIT ||--o{ CONSTAT : "releve"
  POINT_AUDIT ||--o{ CONSTAT : "est constate par"
  AUDIT ||--o{ NOTE_AUDIT : "contient"
  CENTRE ||--o{ DOCUMENT : "possede"
  ENGAGEMENT |o--o{ DOCUMENT : "prouve"
  DOCUMENT ||--|{ DOCUMENT_VERSION : "a pour versions"
  DOCUMENT ||--o{ ACCES_DOCUMENT : "est ouvert par"
  CENTRE ||--o{ ETAPE_PARCOURS : "avance par"
  UTILISATEUR ||--o{ JOURNAL_ACTIVITE : "agit dans"

  CENTRE {
    uuid id PK
    string nom
    string type "FRANCHISE ou SUCCURSALE"
    uuid societe_id FK
    uuid region_id FK
  }
  DOCUMENT {
    uuid id PK
    uuid centre_id FK
    string visibilite "CENTRE, RESEAU_QUALITE, PRIVE_QUALITE"
    string statut "BROUILLON, A_VALIDER, VALIDE, REFUSE"
    date echeance
  }
  ACTION {
    uuid id PK
    uuid centre_id FK
    string statut "OUVERTE, EN_COURS, CLOTUREE, ANNULEE"
    date echeance
  }
```

### 3.2 Entités

Conventions **[H]** : clés `uuid`, horodatages `createdAt` / `updatedAt` partout, dates en UTC, suppression logique (`deletedAt`) pour les entités métier. Les valeurs d'énumération sont en majuscules sans accent ; les libellés français viennent de l'interface.

**Organisation**

1. **Societe** — `id`, `nom`, `type` (FRANCHISEE | INTEGREE) **[D]**. Les succursales relèvent d'une société intégrée Idéal Audition. [P] « [NOM DE LA SOCIÉTÉ FRANCHISÉE] » (écrans 12, 13).
2. **Region** — `id`, `nom` (ex. « Auvergne-Rhône-Alpes »). [P] écrans 1, 2.
3. **Centre** — `id`, `nom`, `ville`, `departement`, `type` (FRANCHISE | SUCCURSALE), `societeId`, `regionId`, `actif`, `gerantId?`. Contraintes : 95 centres attendus (65 + 30) ; `nom` unique par société. [P] écrans 1, 2, 12.
4. **Professionnel** — `id`, `centreId`, `nom`, `fonction` (AUDIOPROTHESISTE | ASSISTANT), `heuresFormationAnnee`, `diplomeDocumentId?`. Distinct d'Utilisateur : on suit les 10 h de formation continue par audioprothésiste même sans compte. **[D]** écran 2 (« 7 h sur 10 h pour 1 audioprothésiste ») **[?]**.
5. **Equipement** — `id`, `centreId`, `type` (AUDIOMETRE, CABINE…), `dernierEtalonnage`, `echeanceEtalonnage`, `certificatDocumentId?`. Déclenche « étalonnage échu depuis 52 jours ». **[D]** écrans 1, 2, 10.

**Utilisateurs et accès**

6. **Utilisateur** — `id`, `email` (unique, insensible à la casse), `nom`, `prenom`, `motDePasseHash`, `roleGlobal?` (SIEGE_QUALITE | CONTROLEUR | REFERENT_QUALITE | DIRECTEUR_REGIONAL | ADMIN), `regionId?` (pour DIRECTEUR_REGIONAL), `actif`, `derniereConnexion`, `versionJeton`. [P] écrans 11, 13 (colonne « Connexion »).
7. **Affectation** — `utilisateurId`, `centreId`, `role` (GERANT | RESPONSABLE | COLLABORATEUR). Clé primaire composite. « Aucun accès » = absence de ligne. Un gérant multi-centres a une ligne par centre de sa société. [P] écran 13.
8. **Invitation** — `id`, `email`, `role`, `centreIds[]`, `invitePar`, `jeton` (hash), `statut`, `expireLe`. [P] formulaire écran 13.

**Référentiel (piloté par les données, car « à confirmer avec le référentiel AFNOR » [P])**

9. **Referentiel / Critere / Engagement** — **décision du 28/11/2026** : la structure officielle du PDF *Règles de certification NF 518, révision 6* (mise à jour 14/05/2025, applicable 21/07/2025) remplace les 9 engagements « reconstitués » du prototype. `Referentiel` (`code`, `revision`, dates) → `Critere` (8 : Accueil ; Zones de services ; Hygiène ; Traçabilité ; Appareillage ; Matériel audioprothétique ; Maintenance et SAV ; Accessoires et prestations) → `Engagement` (29 « engagements de service », intitulé officiel, `pagePdf`, `libelleCentre?`, `detail?`, `ordre`). Données : `src/lib/referentiel/nf518-r6.ts`. **Reste à saisir** : colonnes Détail, Moyen associé et Élément de preuve ; exigences d'organisation 2.1.1 à 2.1.4 (politique qualité, personnel, réclamations, satisfaction) et exigences multisite 2.2, qui ne sont pas dans le tableau. Les écrans du prototype (9 tuiles) passent à 8 critères dépliables en engagements.
10. **Regle** — `id`, `engagementId`, `libelle`, `source` (COSIUM | WIZZVILLE | COSIUM_WIZZVILLE | DECLARATIF), `donneeUtilisee`, `seuil`, `unite` (POURCENT | HEURES | NOMBRE), `fenetreJours` (90), `actif`, `version`. 12 règles listées dans l'écran 3 ; 8 règles évaluées par nuit selon l'écran 10 **[?]**.
11. **PointAudit** — `id`, `engagementId`, `libelle`, `sourcePreRemplissage`. Ex. : cinq points de l'engagement 6 « Contrôle d'efficacité et suivi » [P] écran 8. Les points des huit autres engagements ne sont pas dans le prototype **[?]**.
12. **Parametre** — table clé/valeur typée pour seuils et délais : objectif interne 90 %, bornes de statut (70, 90 ; 50 pour « à prioriser »), paliers d'alerte (80 % / 2 semaines ; 70 % / 4 semaines), relance après 3 jours, taille d'échantillon 22, délai d'audit ciblé 30 jours, validité du certificat 3 ans. **[D]**

**Données importées et évaluation**

13. **Import** — `id`, `source` (COSIUM | WIZZVILLE), `centreId?` (null = export réseau), `periode`, `origine` (AUTO | MANUEL), `recuLe`, `statut` (ATTENDU | RECU | EN_CONTROLE | CONTROLE | A_SURVEILLER | REJETE | MANQUANT), `nbLignes`, `documentId?` (fichier brut), `message`. *Réalisé au lot 5 avec des écarts : voir ADR 0007 (`cleStockage` au lieu de `documentId`, copie pseudonymisée, `centreId` obligatoire).* [P] écran 3 (« Terminé », « Manquant », « À surveiller »).
14. **Dossier** — dossier patient **pseudonymisé** : `id`, `centreId`, `code` (ex. `P-19876`, unique), `refCosiumHash`, `refWizzvilleHash`, `delivreLe`, `dateDernierImport`. Aucun nom, aucune date de naissance. *Réalisé avec une seule empreinte et deux dates de dernière vue : voir ADR 0007.* [P] écran 2 (« Dossiers à vérifier »), écran 3 (code stable reliant Cosium et Wizzville).
15. **Echantillon** — `id`, `centreId`, `mois`, `dossierIds[]`, `motif` (TIRAGE | SIGNALE_PAR_REGLE). 22 dossiers par centre et par mois, tirés au hasard parmi les appareillages récents, plus tout dossier signalé par une règle. [P] écran 10.
16. **SeanceControle** — `id`, `dossierId`, `type` (M3 | M6 | M12), `statut` (A_PROGRAMMER | PROGRAMMEE | REALISEE | NON_REALISEE), `datePrevue`, `dateRealisee`, `evolutionAudition` (STABLE | LEGERE_EVOLUTION | ORIENTER_MEDECIN), `satisfaction` (TRES_SATISFAIT | SATISFAIT | MITIGE | PEU_SATISFAIT | PAS_SATISFAIT), `note` (texte libre, sans nom de patient), `confirmeSansNomPatient` (booléen obligatoire), `source` (WIZZVILLE | DECLARATIVE), `saisiPar`. [P] écran 6. **Donnée de santé potentielle**, voir section 8.
17. **Evaluation** — résultat nocturne d'une règle pour un centre : `regleId`, `centreId`, `date`, `numerateur`, `denominateur`, `tauxPct`, `fenetreJours`, `suspendue` (vrai si import manquant). 8 × 95 = 760 évaluations par nuit [P].
18. **Score** — photographie quotidienne : `centreId`, `engagementId?` (null = score global du centre), `date`, `valeurPct`. Alimente le score global, la courbe sur 6 mois, la heatmap sur 12 semaines et la tendance. Formule du score global non définie **[?]**.

**Suivi et audit**

19. **Alerte** — `id`, `centreId`, `regleId?`, `famille` (SCORE | TECHNIQUE), `niveau` (INFORMATION | ALERTE | ESCALADE | RELANCE_TECHNIQUE), `statut` (OUVERTE | RESOLUE), `ouverteLe`, `resolueLe`, `prochaineAction`. [P] écran 10.
20. **Action** (côté centre : « tâche » ou « à rattraper ») — `id`, `centreId`, `engagementId?`, `titre`, `pourquoi`, `type` (CONTROLE_EFFICACITE | COMPTE_RENDU_MEDECIN | RECLAMATION | DEPOT_PREUVE | AUTRE), `origine` (AUDIT | ALERTE | IMPORT | MANUELLE), `alerteId?`, `auditId?`, `responsableId?`, `echeance`, `dureeEstimeeMin`, `statut`. Table de liaison `ActionDossier` (une action peut porter sur 11 dossiers). [P] écrans 2, 4, 6, 12.
21. **Audit** — `id`, `centreId`, `type` (PROGRAMME | CIBLE), `dateAudit`, `controleurId`, `statut` (PLANIFIE | EN_COURS | CLOTURE | ANNULE), `ouvertLe`, `clotureLe`, `rapportDocumentId?`. [P] écran 8 (audit du 15/12/2026), écran 10 (« audits ciblés »).
22. **Constat** — `auditId`, `pointAuditId`, `statut` (CONFORME | A_SURVEILLER | ECART | A_TRAITER), `preRempliPar` (la règle ou l'export à l'origine), `confirmePar`, `confirmeLe`. [P] écran 8 : « Confirmez ou corrigez chaque point ».
23. **NoteAudit** — `auditId`, `engagementId`, `auteurId`, `texte`, `visibilite` (PARTAGEE | PRIVEE_QUALITE), `creeLe`. Une note partagée apparaît chez le centre comme « point à corriger ». [P] écran 8.
24. **EtapeParcours** — parcours de certification d'un centre : `centreId`, `etape` (AUTO_EVALUATION | RECEVABILITE | AUDIT_SUR_SITE | RAPPORT | CERTIFICAT | AUDITS_SUIVI), `statut` (FAIT | EN_COURS | A_VENIR), `date`. Certificat valable 3 ans, audit de suivi annuel. [P] écran 4.

**Documents**

25. **Document** — `id`, `centreId`, `titre`, `engagementId?`, `type` (PREUVE | EXPORT | RAPPORT | AUTRE), `visibilite` (CENTRE | RESEAU_QUALITE | PRIVE_QUALITE), `statut` (BROUILLON | A_VALIDER | VALIDE | REFUSE), `echeance?` (ex. étalonnage), `versionCouranteId`, `deposePar`, `envoyeLe?`. « À renouveler » est **dérivé** de `echeance`. [P] écran 9.
26. **DocumentVersion** — `id`, `documentId`, `numero`, `nomFichier`, `typeMime`, `tailleOctets`, `sha256`, `cleStockage` (chemin opaque Dropbox), `deposePar`, `deposeLe`. Immuable.
27. **AccesDocument** — journal des ouvertures : `documentId`, `versionId`, `utilisateurId`, `action` (VOIR | TELECHARGER), `contexte` (ESPACE_CENTRE | ENVOYE_SIEGE | PENDANT_AUDIT), `auditId?`, `le`. [P] écran 9 (« Journal des ouvertures »).

**Transverse**

28. **Notification** — `id`, `utilisateurId`, `type`, `payload` (JSON), `canal` (APP | EMAIL), `envoyeLe`, `luLe`.
29. **JournalActivite** — journal technique des actions : `id`, `utilisateurId?`, `action`, `entite`, `entiteId`, `avant`, `apres` (JSON), `adresseIp`, `le`. Écriture seule. Le mot « audit » désignant déjà l'audit NF, on parle de **journal d'activité** dans le code et l'interface.

Table de liaison : `ActionDossier` (`actionId`, `dossierId`). Total : **29 entités** et 1 table de liaison.

---

## 4. Workflows

Principe **[H]** : machine à états maison, un module par processus, avec une table de transitions explicite (état source, événement, rôle autorisé, garde) testée unitairement. Chaque transition écrit dans le journal d'activité et peut émettre une notification. Pas de moteur BPM externe.

### 4.1 Action / tâche

États : OUVERTE, EN_COURS, CLOTUREE, ANNULEE. **EN_RETARD n'est pas un état stocké** : c'est un indicateur dérivé (`echeance < aujourd'hui` et non clôturée) **[?]**, voir question 9.

```mermaid
stateDiagram-v2
  [*] --> Ouverte: création (audit, alerte, import ou saisie manuelle)
  Ouverte --> EnCours: première saisie ou « Continuer plus tard »
  Ouverte --> Cloturee: « Valider » (rien d'autre à saisir)
  EnCours --> Cloturee: « Valider » avec tous les champs requis
  Cloturee --> Ouverte: réouverture par le siège
  Ouverte --> Annulee: annulation par le siège
  EnCours --> Annulee: annulation par le siège
```

| Transition | Déclencheur | Condition |
|---|---|---|
| → Ouverte | Siège, contrôleur (case « Créer une tâche pour le centre »), moteur d'alertes, import | Échéance fournie ; centre et responsable renseignés |
| Ouverte → EnCours | Responsable, collaborateur assigné | Enregistrement partiel (autosave « Enregistré à 10:42 ») |
| → Clôturée | Responsable, collaborateur assigné | Pour un contrôle à 6 mois : date, évolution, satisfaction renseignées et case « aucun nom de patient » cochée |
| Clôturée → Ouverte | Siège qualité | Motif obligatoire |

### 4.2 Séance de contrôle d'un dossier (formulaire de l'écran 6)

```mermaid
stateDiagram-v2
  [*] --> AProgrammer: dossier éligible sans séance à 3, 6 ou 12 mois
  AProgrammer --> Programmee: « Pas encore, je la programme » + date prévue
  AProgrammer --> Realisee: « Oui, elle a eu lieu » + date + évolution + satisfaction
  Programmee --> Realisee: « Valider cette séance »
  Programmee --> NonRealisee: échéance dépassée sans séance
  NonRealisee --> Realisee: régularisation tardive
```

### 4.3 Document

Le statut `VALIDE`/`REFUSE` n'existe qu'une fois le fichier envoyé au siège. Le statut « À renouveler » est dérivé de l'échéance.

```mermaid
stateDiagram-v2
  [*] --> Brouillon: dépôt (visibilité Centre)
  Brouillon --> AValider: « Envoyer au siège » (visibilité Réseau qualité)
  AValider --> Valide: validation par la qualité
  AValider --> Refuse: refus motivé
  Refuse --> Brouillon: nouvelle version déposée
  Valide --> Brouillon: nouvelle version déposée (renouvellement)
  Brouillon --> Brouillon: nouvelle version (v2, v3…)
```

Le prototype montre des fichiers « Centre seulement » au statut « Validé » (diplômes) : cas inatteignable dans ce modèle **[?]**, question 7.

**Réalisé au lot 3 (28/11/2026)** : cycle ci-dessus implémenté dans `src/lib/documents/statuts.ts`. Un refus est motivé ; une nouvelle version n'est pas permise tant que le document est « À valider ». Un rôle de la qualité peut déposer un fichier « Privé qualité » (jamais visible du centre). Le collaborateur ne peut pas encore déposer (droit « tâche assignée », disponible au lot 7). La suppression logique n'a pas d'écran : à décider avec la question 7.

### 4.4 Audit et accès temporaire du siège

```mermaid
stateDiagram-v2
  [*] --> Planifie: planification par le siège (programmé ou ciblé)
  Planifie --> EnCours: ouverture de l'audit par le contrôleur
  EnCours --> Cloture: « Clôturer l'audit »
  Planifie --> Annule: annulation
  Cloture --> [*]
```

| Transition | Effets |
|---|---|
| → Planifié | Contrôleur désigné ; centre notifié ; audit ciblé : sous 30 jours après une escalade [P] |
| Planifié → En cours | **Ouverture de l'accès** du contrôleur à tous les fichiers du centre ; notification au centre ; chaque ouverture de fichier tracée avec le contexte PENDANT_AUDIT |
| En cours → Clôturé | **Fermeture automatique de l'accès** ; notification au centre ; points non traités rappelés ; génération du rapport **[?]** |

Constat par point : `A_TRAITER` → `CONFORME` | `A_SURVEILLER` | `ECART`, pré-rempli depuis les exports puis confirmé ou corrigé par le contrôleur.

### 4.5 Alertes et escalade (contrôle continu)

Famille SCORE, d'après l'échelle de l'écran 10 :

```mermaid
stateDiagram-v2
  [*] --> Information: une exigence passe sous 90 %
  Information --> Alerte: sous 80 % pendant 2 semaines
  Alerte --> Escalade: sous 70 % pendant 4 semaines, ou étalonnage échu
  Escalade --> Alerte: score remonté [à confirmer]
  Alerte --> Information: score remonté [à confirmer]
  Information --> Resolue: score au moins égal à 90 %
  Alerte --> Resolue: action clôturée et score rétabli [à confirmer]
  Escalade --> Resolue: audit ciblé réalisé et score rétabli [à confirmer]
```

Effets : Information → notification au centre ; Alerte → action créée, référent prévenu ; Escalade → siège alerté, audit ciblé sous 30 jours. Famille TECHNIQUE :

```mermaid
stateDiagram-v2
  [*] --> ImportManquant: aucun import depuis 3 jours
  ImportManquant --> Resolue: import reçu
```

Effets : message au gérant (envoi à 07:00 dans l'exemple), score **suspendu** pour ne pas pénaliser à tort. Le sens exact de « suspendu » et la reprise du calcul sont à définir **[?]**.

### 4.6 Import Cosium / Wizzville

```mermaid
stateDiagram-v2
  [*] --> Attendu: planification de la nuit
  Attendu --> Recu: fichier reçu (automatique ou dépôt manuel)
  Attendu --> Manquant: rien reçu depuis 3 jours (relance technique)
  Recu --> EnControle: lecture
  EnControle --> Controle: format, période, centre connu et volumes cohérents
  EnControle --> Rejete: contrôle en erreur
  Controle --> ASurveiller: rapprochement Cosium et Wizzville incomplet
  ASurveiller --> Controle: dossiers rapprochés
  Manquant --> Recu: fichier tardif reçu
```

Les statuts « Terminé » (= Contrôlé), « Manquant » et « À surveiller » sont ceux du prototype ; « Reçu », « En contrôle » apparaissent dans le dépôt manuel ajouté à l'écran 3.

### 4.7 Invitation

```mermaid
stateDiagram-v2
  [*] --> Envoyee: « Envoyer l'invitation »
  Envoyee --> Acceptee: lien suivi, mot de passe défini
  Envoyee --> Expiree: délai dépassé
  Envoyee --> Annulee: annulation par le gérant
  Expiree --> Envoyee: renvoi
```

Délai de validité (par exemple 7 jours) et règles de renvoi **[H]**.

### 4.8 Parcours de certification d'un centre

```mermaid
stateDiagram-v2
  [*] --> AutoEvaluation
  AutoEvaluation --> Recevabilite: auto-évaluation terminée
  Recevabilite --> AuditSurSite: dossier accepté
  AuditSurSite --> Rapport: audit clôturé
  Rapport --> Certifie: décision favorable (certificat valable 3 ans)
  Certifie --> AuditsSuivi: un audit de suivi par an
  AuditsSuivi --> AuditSurSite: renouvellement
```

Le prototype ne dit pas qui fait avancer ces étapes ni d'où viennent les dates **[?]**, question 21.

---

## 5. Écrans

Numérotation = ordre du canevas. Les fichiers sont dans `prototype/`. Le « canevas » est l'espace de maquette ; les écrans 5 et 7 sont les variantes téléphone des écrans 4 et 6.

**Navigation d'ensemble [P]** : Connexion (11) → Mes centres (12) ou Vue centre (4) ou Cockpit réseau (1), selon le rôle. Cockpit réseau → Fiche centre (2) / Grille d'audit (8) / Imports (3). Vue centre → Tâche (6) / Preuves (9) / Mes centres (12). Mes centres → Équipe et accès (13) / Vue centre (4). Bienvenue (14) → Vue centre / Tâche / Équipe. Les entrées de menu « Engagements NF518 », « Écarts et actions », « Audits », « Preuves et documents » du cockpit pointent vers `#` : **écrans non conçus** (voir 5.15).

### 5.1 Cockpit réseau — `Main.dc.html` (écran 1)
- **Objectif** : vision de la conformité des 95 centres.
- **Données** : 4 KPI (conformité globale 86,4 %, centres en écart majeur 6/95, actions en retard 23, dossiers contrôlés 2 140) ; conformité par engagement, franchises contre succursales, repère à 90 % ; score global sur 6 mois ; plans d'actions (41 clôturées, 41 ouvertes dans les délais, 23 en retard) ; 8 centres prioritaires (score, écart principal, source, échéance) ; dates des dernières données Cosium et Wizzville.
- **Actions** : filtrer par périmètre (Tout 95, Franchises 65, Succursales 30 : boutons sans effet dans le prototype), ouvrir un centre.
- **Rôles** : siège qualité, référent, contrôleur, directeur régional (périmètre réduit [?]).

### 5.2 Fiche centre — `Fiche-centre.dc.html` (écran 2)
- **Objectif** : dossier de contrôle d'un centre.
- **Données** : identité (type, gérant, effectif), score et évolution, prochain audit et auditeur, 9 engagements avec preuve, source, score et statut (Conforme / Vigilance / Écart), plan d'actions du centre, dossiers à vérifier (codes pseudonymisés).
- **Actions** : « Ajouter une action » (sans effet dans le prototype).
- **Rôles** : siège qualité, référent, contrôleur, directeur régional.

### 5.3 Imports Cosium et Wizzville — `Imports.dc.html` (écran 3)
- **Objectif** : montrer comment les exports deviennent des scores, et suivre les imports de la nuit.
- **Données** : chaîne en 5 étapes (dépôt, contrôle, pseudonymisation, règles, cockpit) ; tableau de 12 règles (règle, source, donnée utilisée, seuil) ; dernière nuit (Cosium 94 fichiers sur 95, Wizzville 95 sur 95, Metz Gare manquant, 17 dossiers sans équivalent) ; rappel sur les données de santé.
- **Actions** : **dépôt manuel d'un export** (ajouté, voir 7) : choix du logiciel et du centre, glisser-déposer ou bouton, aperçu des premières lignes (CSV/XML/texte), téléchargement.
- **Rôles** : siège qualité, administrateur (dépôt) ; référent et contrôleur en lecture.

### 5.4 Vue centre (bureau) — `Vue-centre.dc.html` (écran 4)
- **Objectif** : accueil d'un responsable de centre, ton rassurant et orienté tâches.
- **Données** : anneau « 4/9 en bonne voie », parcours de certification en 6 étapes, 4 tâches de la semaine avec durée estimée, carte d'aide du référent, résumé des preuves (6 déposées, 1 à renouveler), 9 tuiles d'engagement (statut par score, barre).
- **Actions** : commencer une tâche, poser une question / écrire au référent (sans effet), gérer les preuves, changer de centre.
- **Rôles** : responsable de centre, gérant ; collaborateur avec vue limitée sans score **[D]**.

### 5.5 Vue centre (téléphone) — `Vue-centre-mobile.dc.html` (écran 5)
Même contenu en 390 px, barre de navigation basse (Accueil, Tâches, Preuves). Titre du fichier incohérent (« Vue centre téléphone »). Pas de tuile « Équipe » ni de lien vers Mes centres hormis « Changer ».

### 5.6 Tâche à remplir (bureau) — `Tache.dc.html` (écran 6)
- **Objectif** : saisir le contrôle d'efficacité à 6 mois d'un dossier, en 3 minutes.
- **Données** : code dossier, étapes (Dossier, Séance, Ressenti, Validation), informations déjà connues (délivrance Cosium, contrôle à 3 mois Wizzville), explication « pourquoi on vous le demande ».
- **Actions** : séance faite oui/non, date, évolution de l'audition (3 choix), ressenti du patient (5 choix), note libre, case « aucun nom de patient », **joindre une preuve** (ajouté), « Valider cette séance », « Continuer plus tard », enregistrement automatique.
- **Rôles** : responsable de centre, collaborateur assigné.

### 5.7 Tâche à remplir (téléphone) — `Tache-mobile.dc.html` (écran 7)
Étape 2 sur 4, mêmes champs (séance oui/non, date), barre d'actions collante Retour / Continuer. Ressenti, note et confirmation non dessinés. Pas de dépôt de preuve.

### 5.8 Grille d'audit du contrôleur — `Audit.dc.html` (écran 8)
- **Objectif** : conduire l'audit d'un centre engagement par engagement, y compris hors réseau.
- **Données** : audit du 15/12/2026, liste des 9 engagements avec état, formulaire de l'engagement 6 (constat issu des exports : 11 dossiers, 45 %, seuil 90 %), 5 points à vérifier pré-remplis, note avec visibilité, notes de l'audit.
- **Actions** : confirmer ou corriger chaque point (3 choix), rédiger une note partagée ou privée, créer une tâche pour le centre (échéance), « Valider et passer à la suivante », « Enregistrer », « Clôturer l'audit ». Mention « Enregistré, utilisable sans réseau ».
- **Rôles** : contrôleur uniquement.

### 5.9 Preuves et accès — `Preuves-acces.dc.html` (écran 9)
- **Objectif** : déposer les preuves et rendre lisible qui peut voir quoi.
- **Données** : 3 niveaux de visibilité (Centre, Réseau qualité, Privé qualité) ; liste des fichiers (titre, nom de fichier, taille, visibilité, date, statut) ; règles d'accès du siège (non modifiables) ; journal des ouvertures.
- **Actions** : **glisser-déposer ou bouton, choix de visibilité, Voir (aperçu dans un panneau), Télécharger** (ajoutés), « Envoyer au siège ».
- **Rôles** : gérant, responsable, collaborateur (ses dépôts et les preuves d'engagement de son centre) ; siège et contrôleur en lecture selon la visibilité.

### 5.10 Contrôle continu — `Controle-continu.dc.html` (écran 10)
- **Objectif** : repérer les dérives avant l'audit.
- **Données** : 4 KPI (760 règles évaluées, 31 alertes, 11 centres en dérive, 4 audits ciblés) ; heatmap des scores sur 12 semaines (6 centres montrés) avec tendance ; 5 alertes ouvertes ; échelle d'escalade en 4 niveaux ; règle d'échantillonnage.
- **Rôles** : siège qualité, référent, contrôleur.

### 5.11 Connexion — `Connexion.dc.html` (écran 11)
E-mail, mot de passe, « Mot de passe oublié ». Texte d'accueil et explication du parcours selon le rôle. Le bouton « Se connecter » est un simple lien vers Mes centres (pas d'authentification réelle).

### 5.12 Mes centres (franchisé) — `Mes-centres.dc.html` (écran 12)
3 KPI (score moyen 79 %, actions à rattraper 3, prochain audit), une carte par centre (score, statut, actions à rattraper, prochain audit, responsable, « Ouvrir ce centre »), tâches transverses. Le périmètre est limité aux centres de la société. **Rôle** : gérant.

### 5.13 Équipe et accès — `Equipe-acces.dc.html` (écran 13)
Matrice personne × centre avec le rôle ou « Aucun accès », dernière connexion, formulaire d'invitation (e-mail, rôle, centres), définitions des 3 rôles. **Rôle** : gérant.

### 5.14 Bienvenue — `Bienvenue.dc.html` (écran 14)
Premier lancement : 3 cartes (découvrir les 9 engagements, première tâche, inviter l'équipe) et engagements de l'application (ce que nous faisons / ne faisons jamais). **Rôles** : gérant, responsable, à la première connexion **[D]**.

### 5.15 Écrans absents du prototype, nécessaires **[D]**
Liste des centres du réseau ; détail d'un engagement et du référentiel ; page « Écarts et actions » (64 actions) ; liste des audits (12) et planification ; documents réseau ; administration des utilisateurs du siège ; paramétrage des seuils et du référentiel ; centre de notifications ; réinitialisation du mot de passe et acceptation d'invitation ; profil ; rapport d'audit.

### 5.16 Composants d'interface réutilisables **[P]**

| Composant | Où | Notes |
|---|---|---|
| Barre supérieure (logo, rôle, lien retour) | tous | Pastille de rôle, nom de l'utilisateur |
| Barre latérale de navigation | 1 | Repliée en haut sur petit écran |
| Carte KPI (libellé, valeur, delta coloré) | 1, 10, 12 | |
| Pastille de statut | tous | Variantes : vert, ambre, rouge, bleu-gris, orange doux, gris ; voir tokens |
| Barre de progression avec repère à 90 % | 1, 2, 4, 12 | |
| Anneau de progression | 4, 5 | |
| Heatmap (cellules colorées par seuil) | 10 | Palette à contraste renforcé à prévoir |
| Tableau à défilement horizontal | 1, 2, 3, 9, 13 | Grille CSS, largeur minimale |
| Zone de dépôt (glisser-déposer + bouton) | 3, 6, 9 | Ajoutée, accessible au clavier |
| Contrôle segmenté (3 états / 2 états) | 8 | Conforme / À surveiller / Écart ; Partagée / Privée |
| Carte radio large (min 52 px) | 6, 7 | |
| Indicateur d'étapes (4 étapes, 6 étapes) | 4, 6 | |
| Échelle d'escalade | 10 | |
| Barre d'actions collante (mobile) | 7 | |
| Carte d'aide « Un coup de main ? » | 4, 6 | |
| Liste de journal (qui, quoi, quand) | 9 | |
| Champs de formulaire (étiquette, 52 px) | 6, 11, 13 | |

**Tokens de design [P]** : marine `#30395C`, orange `#FF6701`, fond `#F1F2F6`, bords `#DADDE8`, texte secondaire `#5B6A7E` ; statuts : vert `#1E7A4C` sur `#E3F3EA`, ambre `#8A5A00` sur `#FCF0D4`, rouge `#B3261E` sur `#FBE4E1`, bleu-gris `#30395C` sur `#E4E7F3`, orange doux `#8A3300` sur `#FFE6D6`. Polices : Dosis (titres), Open Sans (texte). Cibles tactiles d'au moins 44 px (52 px pour les champs). Interface entièrement en français.

---

## 6. Gestion documentaire

### 6.1 Principe
La base PostgreSQL porte les **métadonnées et les droits** ; Dropbox ne contient que des **octets**, sous un compte applicatif unique. Les utilisateurs ne voient jamais Dropbox : tout passe par l'API de l'application.

### 6.2 `StorageService` abstrait

```ts
interface StorageService {
  put(key: string, body: Buffer /* lot 3 : Buffer plutôt que Readable, preuves limitées à 25 Mo */, meta: { size: number; contentType: string; sha256: string }): Promise<{ key: string }>;
  get(key: string): Promise<{ stream: Readable; size: number; contentType: string }>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;          // réservé aux purges de rétention
  move(from: string, to: string): Promise<void>;
  list(prefix: string): AsyncIterable<{ key: string; size: number; modifiedAt: Date }>;
}
```

Implémentations : `DropboxStorageService` (production et recette), `InMemoryStorageService` (tests unitaires). Aucune implémentation « disque du serveur applicatif » en production.

### 6.3 Arborescence Dropbox **[H]**
Chemins **opaques** (aucun nom de centre, de fichier ou de personne) : `/cockpit-nf518/{env}/documents/{centreId}/{documentId}/v{n}`, `/cockpit-nf518/{env}/imports/{source}/{AAAA}/{MM}/{importId}`, `/cockpit-nf518/{env}/rapports/{auditId}`. Le nom d'origine du fichier est conservé en base uniquement.

### 6.4 Envoi (upload)
1. Interface : zone de glisser-déposer et bouton « Choisir des fichiers » alimentant la même fonction ; envoi multiple ; barre de progression ; reprise par morceaux au-delà de 100 Mo (non attendu pour les preuves).
2. Serveur : authentification, contrôle du droit de déposer sur ce centre, validation `zod` (centre, visibilité, document existant ou nouveau).
3. Contrôles : liste blanche de formats **vérifiée sur le contenu** (pas seulement l'extension) ; taille maximale ; analyse antivirus (ClamAV conteneurisé) avant stockage **[H]**.
4. Preuves : PDF, PNG, JPG, DOCX, XLSX, CSV, 25 Mo maximum (valeurs du prototype). Exports : CSV, XLSX, XML, TXT, 50 Mo maximum.
5. Calcul `sha256`, écriture via `StorageService.put`, puis écriture en base de `Document` et `DocumentVersion` **dans une transaction** ; si l'écriture en base échoue, le fichier orphelin est purgé par une tâche de réconciliation.
6. Un nouveau dépôt sur un document existant crée une **nouvelle version** ; les versions précédentes restent consultables par le siège et le propriétaire.

### 6.5 Consultation et téléchargement
- `GET /api/documents/:id/view` → `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, flux relayé depuis Dropbox ; `GET /api/documents/:id/download` → `attachment`.
- Le serveur **relaie** le flux après contrôle des droits ; pas de lien Dropbox temporaire donné au navigateur (volumes faibles, droits et journal toujours appliqués).
- Aperçu sans téléchargement : PDF (visionneuse intégrée), images, CSV/XML/texte (premières lignes), Office converti en PDF par LibreOffice en tâche de fond (lot ultérieur) ; sinon téléchargement seul.
- Chaque ouverture écrit une ligne `AccesDocument` (contexte ESPACE_CENTRE, ENVOYE_SIEGE ou PENDANT_AUDIT), visible dans le journal de l'écran 9.

### 6.6 Métadonnées, droits, cycle de vie
- Métadonnées : titre, engagement lié, échéance (obligatoire pour un certificat d'étalonnage), type, taille, empreinte, auteur, dates.
- Droits : évalués par une fonction `canAccessDocument(user, document, context)` unique, testée (matrice de la section 2.2). Visibilité `CENTRE` → équipe du centre ; `RESEAU_QUALITE` → qualité + directeur régional (succursales) ; `PRIVE_QUALITE` → qualité seule ; accès temporaire du contrôleur pendant un audit EN_COURS.
- Statuts : section 4.3. « À renouveler » dérivé de l'échéance, avec notification à J-60 et J-30 **[H]**.
- Suppression : logique pour l'utilisateur ; purge physique uniquement par la politique de conservation (section 8).
- Réconciliation nocturne : comparaison base ↔ Dropbox (fichiers manquants, orphelins).

### 6.7 Dépôt d'exports Cosium et Wizzville
Les exports suivent le même chemin que les autres fichiers (écran 3). Les exports contiennent des identifiants patients avant pseudonymisation : le moment et le lieu de la pseudonymisation conditionnent ce qui peut aller sur Dropbox, voir question 3.

---

## 7. Notifications et intégrations

### 7.1 Notifications **[D]**
Canaux : dans l'application et e-mail. Événements :

| Événement | Destinataire | Source |
|---|---|---|
| Invitation envoyée | Invité | [P] écran 13 |
| Accès du siège ouvert / fermé | Équipe du centre | [P] écran 9 |
| Alerte Information, Alerte, Escalade | Centre ; siège pour l'escalade | [P] écran 10 |
| Relance technique (import manquant depuis 3 jours) | Gérant, à 07:00 | [P] écran 10 |
| Action créée, assignée, échéance proche, en retard | Responsable | [D] |
| Note partagée (point à corriger) | Responsable du centre | [P] écran 8 |
| Fichier envoyé au siège, validé, refusé | Centre et qualité | [D] |
| Document à renouveler | Responsable | [D] |
| Audit planifié, ouvert, clôturé | Centre | [D] |

Besoins non définis : fournisseur d'e-mail, plages horaires, regroupement en résumé quotidien, préférences utilisateur **[?]**.

### 7.2 Intégrations

| Système | Mode | Notes |
|---|---|---|
| **Dropbox** | API serveur, compte applicatif unique, jeton de rafraîchissement | Stockage des octets uniquement ; voir section 6 et question 20 |
| **Cosium, Wizzville** | **Fichiers d'export uniquement.** Aucune connexion aux logiciels des centres, aucune modification de dossier patient [P] | Format, canal et fréquence à définir, question 4 |
| **E-mail (SMTP)** | Envoi transactionnel | Fournisseur à choisir |
| **Référentiel AFNOR / ISO 21388** | Saisie manuelle dans le référentiel | Les libellés et seuils sont « reconstitués » et à confirmer [P] |
| Exports (rapport d'audit, listes) | PDF/CSV générés par l'application | Non précisés dans le prototype [?] |

---

## 8. Exigences non fonctionnelles

### 8.1 Sécurité
- **Authentification** : e-mail et mot de passe (hash argon2id), politique de mot de passe, limitation des tentatives, verrouillage progressif, « mot de passe oublié » par lien à usage unique. **Double facteur recommandé** pour le siège qualité, le contrôleur et l'administrateur **[H]**.
- **Sessions** : cookies `HttpOnly`, `Secure`, `SameSite=Lax`, durée courte, révocation par `versionJeton`.
- **Autorisation** : contrôle de rôle **et de périmètre (centre, société, région) au niveau du service**, jamais seulement dans l'interface. Chaque requête de données passe par une règle de portée testée. Test de non-régression dédié « un utilisateur ne voit jamais un autre centre ».
- **Entrées** : validation `zod` sur chaque route ; fichiers contrôlés (6.4) ; en-têtes de sécurité (CSP, HSTS, nosniff, frame-ancestors) ; protection CSRF.
- **Secrets** : uniquement dans l'environnement (`.env`, `.env.example` documenté), jamais dans le code ni dans les journaux.
- **Journal d'activité** : écriture seule (aucune modification ni suppression par l'application), qui/quoi/quand/adresse/avant-après, conservé selon la durée à fixer ; consultable par l'administrateur et le siège qualité. Distinct du « journal des ouvertures » de fichiers, qui est visible des centres.

### 8.2 Données personnelles et données de santé
- Le prototype s'engage à ne **jamais afficher** de nom de patient et à travailler sur des **codes** ; l'écran 3 annonce que les identifiants sont remplacés « dès l'import ». Cela suppose une pseudonymisation par HMAC avec clé secrète hors base, **avant** tout stockage durable, et que la clé de rapprochement Cosium/Wizzville reste côté serveur **[H]**.
- Le formulaire de l'écran 6 saisit, par dossier, l'**évolution de l'audition** et la **satisfaction**, rattachées à un code dossier : ce sont potentiellement des **données de santé** (article 9 du RGPD), même pseudonymisées. Cela peut imposer un hébergement certifié **HDS**, ce que ni Dropbox ni un VPS standard ne garantissent. **À trancher avec le DPO avant le lot 7** (question 3).
- À prévoir : registre des traitements, analyse d'impact, contrat de sous-traitance et localisation des données avec OVHcloud et Dropbox, durées de conservation (exports bruts, preuves, journaux), procédure d'exercice des droits, purge programmée.
- Le texte libre (note, notes d'audit) et les fichiers déposés peuvent contenir des noms de patients malgré la consigne : case de confirmation obligatoire [P], rappel permanent dans l'interface, détection simple de motifs sur le texte libre **[H]**, pas d'inspection du contenu des PDF.

### 8.3 Sauvegardes et reprise **[H]**
- PostgreSQL : sauvegarde logique quotidienne chiffrée, conservée 30 jours, copiée hors du serveur (stockage objet OVHcloud) ; restauration testée chaque mois.
- Dropbox : historique des versions du compte ; réconciliation nocturne base ↔ Dropbox.
- Objectifs de départ : perte de données maximale de 24 h, reprise en moins de 4 h ; à relever si le métier l'exige (l'étude d'architecture OVHcloud donne des ordres de grandeur par scénario).

### 8.4 Performance et dimensionnement
- Brief : environ **90 utilisateurs internes**. Volume : 95 centres, environ 2 100 dossiers contrôlés par mois, 190 fichiers d'export et 760 évaluations par nuit. Largement compatible avec un seul serveur applicatif et une seule base.
- Cibles **[H]** : 95e centile des pages à moins de 500 ms hors fichiers ; aperçu d'un PDF lancé en moins de 2 s ; traitement nocturne complet en moins de 30 minutes. Scores précalculés (table `Score`) pour la heatmap et les courbes.
- Latence Dropbox : lecture en flux, métadonnées toujours en base, aucune liste Dropbox sur le chemin d'une page.
- **Écart de dimensionnement** : l'étude d'architecture OVHcloud suppose environ 400 utilisateurs ; question 2.

### 8.5 Fiabilité, exploitation, qualité
- Traitements de nuit (imports, évaluations, alertes, e-mails) dans un **processus worker séparé**, avec file basée sur PostgreSQL, reprise sur échec et idempotence (un import rejoué ne double rien).
- Journaux structurés, point de santé, alertes sur échec du traitement de nuit.
- Accessibilité : contrastes AA, cibles tactiles de 44 px, navigation clavier, libellés explicites ; interface responsive (vue centre et tâche utilisables sur téléphone).
- **Hors-ligne pour l'audit** : l'écran 8 annonce « utilisable sans réseau ». Exigence forte (application installable, synchronisation, conflits) à arbitrer, question 8.
- Tests : règles de workflow et droits en priorité (section 10 et `CLAUDE.md`).

---

## 9. Questions ouvertes et incohérences relevées

### Cadrage

1. **Périmètre fonctionnel.** Le brief parle de « gestion de dossiers, de documents et de workflows de validation » (BPM/ECM générique). Le prototype est un **cockpit de conformité NF518** : le « dossier » n'est qu'un dossier patient pseudonymisé d'un échantillon, et le seul vrai workflow de validation concerne les preuves. Confirmer qu'on construit bien le cockpit NF518, ou préciser les workflows de validation attendus.
2. **Nombre d'utilisateurs.** Brief : environ 90 ; étude d'architecture OVHcloud : environ 400 (95 centres). Quelle base retient-on pour le dimensionnement et le coût ? **Décision du client (28/11/2026) : environ 90 utilisateurs.**
3. **Données de santé et hébergement (HDS).** Où et quand pseudonymise-t-on ? Les exports bruts (avec noms) peuvent-ils transiter par Dropbox ? Le formulaire de séance (évolution de l'audition, satisfaction) relève-t-il de l'HDS ? L'étude OVHcloud signale déjà ce risque. **Décision du client (28/11/2026) : pas d'hébergement HDS ; les noms sont retirés avant tout dépôt (aucun export nominatif ne transite par Dropbox ni par l'application) ; seules des données pseudonymisées sont stockées. À confirmer par écrit par le DPO avant le lot 7, le formulaire de séance contenant une évolution de l'audition.**
4. **Arrivée des exports.** Format et colonnes réels des exports Cosium et Wizzville ; canal (dépôt automatique par centre, dossier Dropbox surveillé, SFTP, dépôt manuel) ; qui les produit ; heure de livraison. Un dépôt automatique par les centres contredit « les utilisateurs ne se connectent jamais à Dropbox » : comment est-il authentifié ? **Décision du client (28/11/2026) : dépôt manuel au début, par le siège ; l'automatisation viendra quand le format réel des exports sera connu (le format et les colonnes restent à fournir).**
5. **Définition du score.** Formule du score global et de celui par engagement ; pondération ; fenêtre « 90 jours glissants, plus sur un mois civil » (phrase ambiguë, écran 10) ; objectif de 90 % ; sens d'un score « suspendu ».

### Incohérences du prototype

6. **Seuils de statut différents selon les écrans. Décision du 28/11/2026 : un seul barème réglable (table `Parametre`), par défaut sous 70 « À prioriser », 70 à 89 « On s'y met », 90 et plus « Bien parti » (`src/lib/referentiel/bareme.ts`).** Cockpit : rouge sous 72 % (Toulon Mayol à 70 % apparaît rouge). Heatmap : 70 % est jaune. Mes centres : sous 70 « À prioriser », 70–89 « On s'y met », 90 et plus « Bien parti ». Vue centre : 90 et plus « Au top », 70–89 « Bien parti », 50–69 « On s'y met », sous 50 « À prioriser ». Un score de 64 % est donc « À prioriser » sur l'écran 12 et « On s'y met » sur l'écran 4. Le statut « Au top » n'est jamais atteint. Fiche centre : Conforme / Vigilance / Écart ; audit : Conforme / À surveiller / Écart / À traiter. **Fixer un vocabulaire et un barème uniques**, avec une déclinaison douce côté centre.
7. **Statut de document.** Des fichiers « Centre seulement » sont « Validés » (diplômes) : qui valide un fichier que le siège ne voit pas ? Existe-t-il un refus ? Qui valide (siège, référent, contrôleur) ?
8. **Hors-ligne.** « Enregistré, utilisable sans réseau » (écran 8) : exigence réelle ? Sinon retirer la mention.
9. **« En retard » avec échéance future.** Fiche centre : actions « En retard » dont l'échéance (12/12, 05/12) est postérieure à la date implicite du prototype (27/11). Statut manuel ou calculé ? Quelle est la règle ?
10. **Date d'échéance de l'audit.** L'écran 8 propose de créer une tâche « échéance au 12/12/2026 » alors que l'audit est le 15/12/2026 et que ses notes sont horodatées du 15/12. Les tâches créées en audit ont-elles une échéance antérieure à l'audit ?
11. **Compteurs et numéros figés.** « 3 sur 9 traités » alors que 4 engagements ne sont pas « À traiter » (écran 8) ; le formulaire de l'écran 8 est titré « 5 · Contrôle d'efficacité et suivi » alors que c'est le 6e engagement de la liste ; « 760 règles = 8 × 95 » contre 12 règles listées à l'écran 3 ; « 2 140 dossiers » contre 22 × 95 = 2 090 (écart de 50, peut-être les dossiers signalés) ; « 11 centres en dérive » non vérifiable (6 centres affichés) ; « 4/9 en bonne voie », « 18 jours », « cinq » codés en dur (écrans 4 et 5).
12. **Tendance de la heatmap** toujours rouge, même si la tendance est positive. À corriger au passage à des données réelles.
13. **Écrans dont le menu mène à `#`** : engagements, écarts et actions, audits, preuves et documents, centres. Le contenu de ces écrans est à concevoir.
14. **Cohérence des liens mobiles.** Les tâches de l'écran 5 pointent vers la tâche bureau (6), la barre basse vers la tâche mobile (7) ; l'écran 7 n'a pas ressenti, note, confirmation ; le titre de l'écran 5 est « Vue centre téléphone ».
15. **Dates sans année** (15/12, 12/12, 19/01…) ; **marqueurs non renseignés** `[PRÉNOM NOM]`, `[NOM DU RÉFÉRENT]`, `[À DÉSIGNER]`, `[TÉLÉPHONE]`.
16. **Texte d'accueil** « Vous allez adorer tout entendre ! » (écran 11) : slogan à valider ou à retirer.
17. **Promesse « Vous ne voyez que votre progression, sans comparaison »** (écran 14) à concilier avec les vues réseau du siège et avec le fait que le gérant voit plusieurs centres côte à côte (écran 12).

### Règles métier à préciser

18. **Action, tâche, « à rattraper »** : même objet vu de deux côtés ? Une action sur 11 patients est-elle une tâche ou 11 ? Qui peut en créer, réassigner, clôturer ?
19. **Cycle de vie des alertes** : clôture, retour en arrière, doublons, interaction avec « score suspendu » ; la relance technique est-elle un niveau de l'échelle ou une famille distincte (le prototype utilise les deux) ?
20. **Dropbox** : type de compte, quotas, région, jetons applicatifs, limites de débit, comportement en cas de panne (mode dégradé), sauvegarde de Dropbox lui-même.
21. **Parcours de certification** : qui renseigne les étapes et d'où viennent les dates ? Lien avec AFNOR (recevabilité, rapport) ? *Hypothèse mise en œuvre au lot 10 (à valider) : le siège qualité, le référent et l'administrateur renseignent les étapes et leurs dates à la main, dans l'ordre ; aucun lien automatique avec l'AFNOR.*
22. **Référentiel** : **résolu en partie le 28/11/2026** — le texte officiel (NF 518 r6) est intégré, avec versions du référentiel. Reste : saisir détail et preuves, relier les règles Cosium/Wizzville aux engagements officiels (les 12 règles du prototype visaient les 9 engagements reconstitués), et la grille d'audit complète.
23. **Échantillonnage** : définition d'un « appareillage récent », tirage stocké et rejouable, dossiers signalés en plus, règle identique franchises et succursales ?
24. **Succursales** : ont-elles des utilisateurs avec les mêmes rôles ? Le directeur régional peut-il agir ou seulement lire ? Les seuils diffèrent-ils (le cockpit montre deux séries) ? **Décision du client (28/11/2026) : directeur régional en lecture seule dans le périmètre de sa région** (implémenté : succursales de sa région).
25. **Équipements et personnel** : suit-on des données structurées (heures de formation par audioprothésiste, dates d'étalonnage) ou seulement des fichiers ?
26. **Authentification** : mot de passe seul ou double facteur ; connexion unique (SSO) ; qui crée les comptes du siège (le prototype ne montre que l'invitation côté franchisé). **Décision du client (28/11/2026) : mot de passe simple au lot 1** ; MFA prévu au lot 10 ; comptes du siège créés par l'administrateur technique (proposition).
27. **Notifications** : fournisseur d'e-mail, heures d'envoi (07:00), fréquence, préférences.
28. **Conservation et droits** : durées de conservation des exports, preuves, journaux et notes ; effacement d'un centre qui quitte le réseau.
29. **Rapport d'audit** : format, contenu, génération, signature ; qui le reçoit.
30. **Marque et textes** : « Idéal Audition » et « NF518 » sont des noms propres ; les textes pédagogiques sont « à valider avec la direction qualité ».

---

## 10. Proposition de découpage en lots de développement

Principe : **tranches verticales**, chacune livrable et testable (interface, service, base, tests). Les lots 3 à 9 supposent des données de démonstration (seed) tant que les vrais exports ne sont pas disponibles.

| Lot | Contenu (tranche verticale) | Écrans | Tests prioritaires | Dépend de |
|---|---|---|---|---|
| **0 — Fondations** | Dépôt, Docker et compose, Caddy, PostgreSQL et Prisma, CI, point de santé, kit d'interface (tokens, pastilles, tableau, carte, barre de progression), page de santé et gabarit de page | — | CI verte, build Docker | — |
| **1 — Comptes, rôles, périmètres** | Authentification, sessions, rôles globaux et par centre, règle de portée centralisée, redirection post-connexion, journal d'activité de base, seed | 11, coquille de 12 | Droits par rôle et par centre (matrice 2.2), « jamais un autre centre » | 0 |
| **2 — Réseau et référentiel** | Sociétés, régions, centres, engagements, règles, paramètres ; administration minimale ; liste des centres | liste centres (nouveau), 12 (données) | Intégrité, seuils paramétrables | 1 |
| **3 — Documents** | `StorageService`, adaptateur Dropbox, dépôt, versions, visibilités, aperçu et téléchargement, journal des ouvertures, statuts de document | **9** | Machine à états documentaire, `canAccessDocument`, antivirus simulé, adaptateur en mémoire | 1, 2 |
| **4 — Équipe et invitations** | Invitation par e-mail, acceptation, affectations par centre, matrice personne × centre, premières notifications | **13**, 14 | Cycle d'invitation, périmètre du gérant | 1, 2 |
| **5 — Imports** | Dépôt manuel et automatique d'exports, contrôles, pseudonymisation, rapprochement Cosium/Wizzville, statuts d'import, relance technique | **3** | Contrôles de fichier, idempotence, pseudonymisation stable | 2, 3 |
| **6 — Moteur de règles et scores** | Évaluation nocturne, scores par centre et par engagement, tendances, tableau « ma vue » | **4, 5, 12, 2, 1** | Calculs de taux, seuils et statuts, fenêtres | 5 |
| **7 — Actions et suivi patient** | Actions et tâches, formulaire de contrôle à 6 mois, séances par dossier, autosave, notifications associées | **6, 7** (et actions de 2) | Workflow action et séance, validation des champs | 6 |
| **8 — Contrôle continu** | Alertes et échelle d'escalade, relance technique, heatmap sur 12 semaines, création d'actions et d'audits ciblés | **10** | Transitions d'alerte (4.5), anti-doublons | 6, 7 |
| **9 — Audits** | Planification, grille par engagement, constats pré-remplis, notes partagées/privées, ouverture et fermeture de l'accès du siège, clôture, rapport | **8** | Audit (4.4) et accès temporaire, visibilité des notes | 3, 7, 8 |
| **10 — Parcours, durcissement, mise en production** | Parcours de certification, accueil, centre de notifications, sauvegardes et restauration, journal d'activité consultable, MFA, déploiement sur le VPS OVHcloud, supervision | 4 (parcours), 14 | Restauration testée, tests de charge légers | tous |
| **11 — Hors-ligne de l'audit (optionnel)** | Application installable, cache, file de synchronisation, résolution de conflits | 8 | Scénarios réseau coupé / rétabli | 9 |

**Recommandation d'ordre** : 0 → 1 → 2 → 3 (premier gain visible : dépôt et consultation de preuves) → 4 → 5 → 6 → 7 → 8 → 9 → 10. Le lot 3 peut passer avant le 2 si seule la gestion documentaire est urgente. **Les lots 5 et 7 sont bloqués par les décisions 3 et 4 de la section 9.**

---

## Annexe A — Données simulées et leur source réelle

| Donnée simulée (prototype) | Écrans | Source réelle |
|---|---|---|
| 8 centres prioritaires, 6 centres de la heatmap, 3 centres du franchisé | 1, 10, 12 | `Centre`, `Score` |
| Scores par engagement (franchise/succursale) | 1 | Agrégats de `Score` par type de centre |
| Score global sur 6 mois | 1 | `Score` quotidien (engagement null) |
| 12 règles et seuils | 3 | `Regle` |
| Dernière nuit d'import | 3 | `Import` |
| Preuve, action, dossier de la fiche | 2 | `Evaluation`, `Action`, `Dossier` |
| 4 tâches de la semaine, tâches transverses | 4, 5, 12 | `Action` filtrée sur l'échéance |
| Parcours en 6 étapes | 4 | `EtapeParcours` |
| Formulaire de séance, informations connues | 6, 7 | `SeanceControle`, `Dossier`, `Import` |
| Constats pré-remplis, notes | 8 | `Constat`, `NoteAudit` |
| Fichiers, journal des ouvertures | 9 | `Document`, `DocumentVersion`, `AccesDocument` |
| KPI, alertes, échelle, échantillon | 10 | `Alerte`, `Evaluation`, `Parametre`, `Echantillon` |
| Personnes, rôles, invitations | 13 | `Utilisateur`, `Affectation`, `Invitation` |
