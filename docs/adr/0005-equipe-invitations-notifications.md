# ADR 0005 — Équipe, invitations et notifications

Date : 28/11/2026. Statut : accepté. **Remplacée en partie par l'ADR 0013** (30/11/2026) : la messagerie se règle aussi depuis l'écran Administration (base d'abord, puis `instance.env`) ; l'application ne refuse plus de démarrer sans messagerie, mais Docker Compose exige toujours `MAIL_SMTP_URL` et `MAIL_EXPEDITEUR`.

## Décisions

- **Invitation** (`Invitation`) : jeton aléatoire de 256 bits ; **seule son empreinte SHA-256 est stockée**. Validité de 7 jours (SPEC 4.7, à confirmer). « Expirée » n'est pas un statut stocké : c'est une invitation envoyée dont la date est passée. Un renvoi génère un nouveau jeton et invalide l'ancien lien.
- **Droits** : tout passe par `EQUIPE_ECRIRE` et `EQUIPE_LIRE` de la matrice 2.2, vérifiés centre par centre côté serveur. Seul le gérant écrit ; le responsable lit son centre (case `[?]` conservée). Le gérant ne peut pas modifier son propre accès (pas de verrouillage involontaire).
- **Acceptation** : nouvelle adresse → compte créé (nom, prénom, mot de passe de 12 caractères minimum) et session ouverte. Adresse déjà inscrite → seules les affectations sont ajoutées, le mot de passe n'est jamais modifié et aucune session n'est ouverte sans mot de passe. L'usage est unique, y compris en cas d'acceptations simultanées. Les comptes du siège ne sont pas invitables par ce chemin.
- **Matrice** : limitée aux centres de l'acteur ; les rôles d'une personne dans d'autres sociétés restent invisibles. Retirer le dernier accès d'une personne coupe sa session.
- **Courrier** : `ServiceCourrier` avec trois implémentations : fichiers `.courriers-dev/` (développement, sans serveur de mail), mémoire (tests) et SMTP (production, bibliothèque `nodemailer`). **Dépendance justifiée** : écrire soi-même un client SMTP (TLS, authentification, encodage) serait plus risqué. Refus de démarrer en production sans `MAIL_SMTP_URL`, `MAIL_EXPEDITEUR` et `APP_URL`. Aucun fournisseur n'est choisi à ce jour.
- **Notifications** dans l'application (`Notification`) : invitation reçue (compte existant), invitation acceptée (pour l'inviteur), accès modifié ou retiré. Toujours filtrées par utilisateur. Aucune donnée de patient dans les textes.
- **Journal** : chaque action d'équipe est journalisée ; ni jeton ni mot de passe.

## Limites connues

- Aucun e-mail réel n'a été envoyé (SMTP non essayé) ; pas de page « mot de passe oublié » ni de renvoi de lien par l'invité lui-même.
- L'écran 14 affiche 8 critères et 29 engagements du référentiel officiel (le prototype disait 9). La carte « première tâche » attend le lot 7.
- Les notifications ne sont pas envoyées par e-mail ; pas de rappels d'échéance (J-60, J-30).
- Écrans vérifiés par requêtes avec session forgée, pas encore visuellement dans un navigateur.
