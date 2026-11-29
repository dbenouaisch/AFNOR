# ADR 0004 — Documents et stockage

Date : 28/11/2026. Statut : accepté.

## Décisions

- **Métadonnées et droits en base, octets dans le stockage.** `Document` (état), `DocumentVersion` (immuable : une nouvelle dépose crée une version), `AccesDocument` (journal des ouvertures, écriture seule).
- **`StorageService`** avec trois implémentations : mémoire (tests), disque local `.stockage-dev` (développement, jamais en production) et Dropbox (production). Le contenu passe en `Buffer` et non en flux à l'écriture : les preuves sont limitées à 25 Mo, ce qui simplifie les contrôles. La lecture reste un flux.
- **Clés opaques** : `/cockpit-nf518/{env}/documents/{centreId}/{documentId}/v{n}`. Le nom d'origine du fichier reste en base ; il n'est jamais écrit dans le journal d'activité (il peut contenir un nom de patient).
- **Dropbox par l'API HTTP directe** (`fetch`), sans bibliothèque : peu d'appels, jeton de rafraîchissement, une nouvelle tentative sur 429, renouvellement du jeton sur 401. Adaptateur testé contre un faux serveur ; **aucun compte Dropbox réel n'a encore été essayé**.
- **Une seule fonction de droit** : `canAccessDocument` (matrice 2.2). Les listes, le journal des ouvertures et la lecture passent tous par elle.
- **Lecture relayée par le serveur** avec `nosniff`, `Content-Security-Policy: sandbox`, `Cache-Control: private, no-store`. Document inconnu et document interdit donnent la même réponse 404.
- **Contrôle du format sur le contenu** (signatures PDF, PNG, JPEG, archives Office, CSV en UTF-8), 25 Mo maximum, l'extension annoncée devant correspondre. **Antivirus simulé** (chaîne EICAR) ; ClamAV conteneurisé au lot 10.
- **Dépôt par API multipart**, un fichier par requête, avec contrôle de l'en-tête `Origin` en plus du cookie SameSite=Lax.

## Limites connues

- Le collaborateur ne peut pas déposer avant le lot 7 (droit « tâche assignée »).
- Pas de réconciliation nocturne base/Dropbox, pas de suppression logique à l'écran, pas de rappel d'échéance à J-60 et J-30 (notifications) : lots suivants.
- Aperçu : PDF et images par le navigateur ; Word et Excel en téléchargement seul.

## Mise à jour du 29/11/2026 : homogénéité et surveillance

- Toutes les clés sont construites dans `src/lib/stockage/cles.ts` (documents, imports, sonde). Les imports réutilisent les dépendances des documents (stockage, antivirus).
- `Import.empreinte` devient `Import.sha256` dans le code (la colonne garde son nom, `@map`). `Import.cleStockage` reste facultative : un import refusé ou en échec n'a pas de copie.
- Deux tâches de nuit : `stockage.sonde` (écrire, relire, supprimer) et `stockage.reconciliation` (fiches sans fichier : échec ; fichiers sans fiche : comptés, jamais supprimés).
- `pnpm stockage:verifier` : essai de bout en bout sur le stockage configuré. Jamais exécuté sur le vrai Dropbox.
- Reste à décider : la durée de conservation par type de fichier.
