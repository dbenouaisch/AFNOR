# ADR 0013 : réglages de messagerie et de Dropbox en base

Date : 30/11/2026. Statut : appliqué.

## Contexte

La messagerie (SMTP, adresse de réponse) et Dropbox ne se réglaient que dans `instance.env`, donc par l'administrateur technique, avec un redémarrage. L'administrateur de l'installation (côté client) doit pouvoir les régler seul depuis l'écran Administration, organisé en cartes (« E-mails et notifications », « Intégrations et stockage »), sans accès au serveur.

## Décision

- **Stockage en base** : une ligne par réglage (messagerie, Dropbox). Les secrets (mot de passe SMTP, jeton de renouvellement Dropbox) sont **chiffrés** avec une clé dérivée de `SESSION_SECRET`.
- **Priorité** : la base d'abord, puis `instance.env`. Tant qu'aucune ligne n'existe, l'installation fonctionne comme avant. Une ligne de base **illisible ou cassée** produit une erreur visible, **sans repli** silencieux sur `instance.env` (un envoi ou un dépôt ne doit jamais partir par une voie que l'administrateur n'a pas choisie). Le bouton « Revenir à la configuration du serveur » supprime la ligne. Les scripts d'exploitation (`stockage:verifier`, `stockage:vider`) suivent la même résolution, base d'abord ; le conteneur `migrate` reçoit pour cela `DATABASE_URL` et `SESSION_SECRET`.
- **`instance.env` reste requis** : `MAIL_SMTP_URL`, `MAIL_EXPEDITEUR` et `DROPBOX_*` sont toujours exigés par Docker Compose (`${…:?}`) et par `scripts/instance.sh`, comme valeurs initiales et configuration de repli en l'absence de ligne en base.
- **Messagerie** : le mot de passe est obligatoire dès qu'un identifiant est saisi. Il n'est réutilisé pour un test que si serveur, port, identifiant et chiffrement sont inchangés ; sinon il est effacé et doit être retapé. Un secret devenu illisible est effacé si l'administrateur enregistre sans en saisir un nouveau. L'application ne refuse plus de démarrer sans messagerie (l'erreur apparaît à l'envoi) ; Compose exige toujours les variables de `instance.env`. L'écran refuse les serveurs internes (nom sans domaine, IPv4 de bouclage, privée ou lien-local : à régler dans `instance.env`) et le chiffrement « Aucun » avec un identifiant. Délais SMTP : 15 s pour la connexion et l'accueil, 20 s d'inactivité.
- **Dropbox par OAuth** : l'administrateur clique sur « Connecter » (requête POST), est envoyé chez Dropbox, puis revient sur `/administration/dropbox/retour`. Le `state` est aléatoire, lié à l'administrateur et valable 10 minutes. `DROPBOX_APP_KEY` et `DROPBOX_APP_SECRET` restent dans `instance.env` (propriété du propriétaire de l'application Dropbox, pas de l'administrateur du client).
- **Verrouillage** : dès qu'un document ou un import a un fichier, le compte Dropbox et le sous-dossier ne changent plus ; reconnecter le même compte reste permis. « Déconnecter » est refusé dès que des documents existent ; « Revenir à la configuration du serveur » est refusé quand des documents existent et que la ligne porte un compte ou un sous-dossier. Noms réservés pour le sous-dossier : `documents`, `imports`, `sonde`.
- **Interrupteur « Actif »** : inactif, Dropbox refuse les dépôts (503) mais les lectures continuent.
- **Test de connexion** : « En erreur » ne reflète que le dernier test. Le premier test avec un jeton de `instance.env` n'enregistre son compte que si un fichier existant y est visible.

## Alternatives écartées

- **Tout laisser dans `instance.env`** : l'administrateur du client dépend de l'administrateur technique pour chaque changement.
- **Secrets en clair en base** : inacceptable pour des sauvegardes copiées hors serveur.
- **Repli silencieux sur `instance.env` en cas de ligne cassée** : un envoi ou un dépôt partirait par une voie inattendue ; l'erreur visible est préférée.
- **Saisie manuelle du jeton Dropbox** : pas de contrôle du compte, jeton manipulé en clair par l'administrateur. L'OAuth identifie le compte.
- **Clé de chiffrement dédiée** : une variable de plus à conserver et à sauvegarder ; `SESSION_SECRET` existe déjà (rotation décrite dans `docs/exploitation.md`).

## Conséquences

- **Les secrets sont dans les sauvegardes de la base**, chiffrés ; la clé (`SESSION_SECRET`) n'y est pas.
- **Changer `SESSION_SECRET` rend ces secrets illisibles** : les cartes passent à « À redéfinir » et l'administrateur doit les ressaisir (mot de passe SMTP, nouvelle connexion Dropbox). À ne pas faire sans prévenir.
- **Limites acceptées** :
  - « En erreur » suit le dernier test seulement, pas l'état réel des dépôts (la sonde de nuit reste le contrôle de fond) ;
  - la carte « E-mails et notifications » n'a pas d'état « En erreur » : les envois réels en échec n'y apparaissent pas, seul le résultat d'un e-mail de test s'affiche ;
  - changer de compte Dropbox pendant le tout premier dépôt peut laisser ce fichier dans l'autre compte (fenêtre étroite, avant tout verrouillage) ;
  - le compte Dropbox de l'application doit être en mode « App folder » ; rien ne le vérifie côté Cockpit.
