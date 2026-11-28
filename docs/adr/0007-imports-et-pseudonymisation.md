# ADR 0007 — Imports Cosium / Wizzville et pseudonymisation

Date : 28/11/2026. Statut : accepté, **format des fichiers provisoire** (SPEC section 9, question 4 : exemples d'exports non fournis).

## Décisions

- **Dépôt manuel par le siège** (décision du client, question 4) : droits `IMPORTS_DEPOT_MANUEL` (siège qualité, administrateur) pour déposer, `IMPORTS_LIRE` (qualité, contrôleur) pour consulter. Le dépôt automatique viendra plus tard ; il réutilisera la même fonction `deposerImport`.
- **Lecteur provisoire isolé** (`src/lib/imports/lecteur.ts`). Format d'échange défini par le projet, **pas** celui des logiciels : CSV UTF-8, séparateur `;`, colonnes `ref_dossier;date;regle;resultat`, une ligne par dossier, jour et règle (1 conforme, 0 non conforme). Quand des exemples réels arriveront, seul ce fichier sera remplacé. Hypothèse à vérifier : la même référence de dossier existe dans Cosium et Wizzville et sert au rapprochement.
- **Aucun nom de patient** (décision du client, question 3). Le fichier est à liste blanche de colonnes : toute colonne supplémentaire (nom, prénom, naissance, adresse, téléphone, e-mail…) fait rejeter tout le fichier. Une référence qui ressemble à un e-mail, un téléphone ou un numéro de sécurité sociale rejette aussi le fichier ; une référence sans chiffre (qui pourrait être un nom) invalide la ligne. Les messages d'erreur ne répètent **jamais** le contenu d'une ligne. Limite : un nom écrit avec des chiffres ne serait pas détecté, d'où la confirmation écrite du DPO attendue avant le lot 7.
- **Pseudonymisation avant tout stockage.** Référence → HMAC-SHA256 avec une clé secrète hors base (`PSEUDONYMISATION_CLE`), liée au centre : l'empreinte, jamais la référence, va en base (`Dossier.refHash`) ; le code lisible `P-XXXXXXXXXX` en dérive. Le fichier conservé dans le stockage est une **copie pseudonymisée**, à clé opaque `/cockpit-nf518/{env}/imports/{source}/{AAAA}/{MM}/{importId}`. Un fichier rejeté n'est pas conservé. La clé est à garder comme un secret de production : la changer rend les codes incomparables.
- **Écarts avec le SPEC (entités 13 et 14).** `Import.documentId` est remplacé par `cleStockage`, `nomOrigine`, `empreinte` : un export n'est pas une preuve de centre et ne doit pas apparaître dans les documents. `Import.centreId` est obligatoire (un fichier par centre ; l'export réseau viendra avec les vrais formats). `Dossier` porte une seule empreinte `refHash` et deux dates `vuCosiumLe` / `vuWizzvilleLe` au lieu de deux empreintes. `Regle.code` (nouveau) désigne la règle dans les fichiers.
- **Statuts** : table de transitions explicite (`statuts.ts`, testée), chaque passage est journalisé. Un nouveau fichier pour la même période remplace le précédent (retour à « Reçu ») ; un fichier rejeté retire les mesures de l'ancien.
- **Idempotence** : une seule ligne par (logiciel, centre, période) ; le même fichier (SHA-256) rejoué ne change rien. Un nouveau fichier de la même période remplace les mesures de l'ancien (`Mesure.importId`).
- **Mesures** : seuls des comptages (numérateur, dénominateur) par règle et par jour sont écrits ; ils remplacent les mesures simulées. Une règle « mixte » (Cosium et Wizzville) est acceptée des deux fichiers ; le dernier import l'emporte (limite connue). Les règles déclaratives ne passent pas par les imports.
- **Rapprochement** : quand Cosium et Wizzville ont tous deux livré pour un centre et une période, les dossiers présents d'un seul côté mettent les deux imports « à surveiller » ; l'écart revenu à zéro les remet « terminé ». Seule la période déposée est recalculée.
- **Manquants** : `surveillerImports` (lancé par `pnpm evaluer`, donc chaque nuit une fois planifié au lot 10) marque « manquant » un centre actif sans export exploitable depuis `evaluation.jours_sans_donnee` jours et notifie siège et administrateurs une fois par jour (`IMPORT_MANQUANT`). Une seule ligne « manquant » reste ouverte par centre et logiciel ; un export tardif la supprime. La relance du gérant par e-mail (SPEC) reste à faire.
- **Contrôle de volume** : seulement « non vide » et 200 000 lignes maximum ; pas de comparaison à l'historique tant qu'on ne connaît pas les volumes réels.

## Limites connues

- Format provisoire : aucun vrai export Cosium ou Wizzville n'a été lu.
- Pas de dépôt automatique, pas de lecture de dossier (`Dossier` ne sert qu'au rapprochement), pas d'export réseau.
- Antivirus simulé (ClamAV au lot 10).
