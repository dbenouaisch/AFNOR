# ADR 0011 : invitation des gérants et mots de passe

Date : 30/11/2026. Statut : appliqué ; les durées et les règles de droits sont des hypothèses à valider avec la direction qualité.

## Contexte

Les invitations (lot 4) étaient réservées au gérant d'un centre : personne ne pouvait inviter le premier gérant d'un franchisé hors base de données. Aucun écran ne permettait de changer, d'oublier ou de faire réinitialiser un mot de passe.

## Décisions

**Inviter les gérants.** Nouveau droit `GERANT_INVITER` (siège qualité et administrateur, tout le réseau). Un écran « Gérants » permet d'inviter un gérant (centre + e-mail), d'en inviter plusieurs par liste « centre;e-mail » (collée ou fichier `.csv`, 200 lignes au plus, chaque ligne traitée seule), de suivre les invitations (en attente, acceptée, expirée, annulée), de les renvoyer ou de les annuler. Le centre est reconnu par son nom, accents et majuscules ignorés ; un nom inconnu ou ambigu est refusé.

**Changer son mot de passe.** Écran Sécurité : ancien mot de passe (compté par le limiteur partagé), politique de longueur (12 caractères), refus de reprendre l'ancien. Les autres sessions sont révoquées (`versionJeton`), celle de l'appareil courant est rouverte, les liens de réinitialisation en attente sont annulés, un e-mail d'information part.

**Mot de passe oublié.** Réponse toujours identique, que l'adresse existe ou non. Lien à usage unique, valable 1 heure (hypothèse), jeton de 256 bits dont seule l'empreinte est stockée. Les demandes sont comptées par adresse et par IP (5 sur 15 minutes) ; au-delà, elles sont ignorées sans le dire. Un nouveau lien annule le précédent. Le double facteur reste demandé à la connexion suivante.

**Demander à quelqu'un de changer son mot de passe.** Droit `COMPTE_REINITIALISER`. Deux actions : envoyer un lien (le mot de passe actuel reste valable jusqu'à son usage) ou exiger un changement (sessions fermées tout de suite, et la personne ne peut rien faire d'autre que choisir un mot de passe à sa prochaine connexion). Cibles autorisées : jamais soi-même ; l'administrateur, tous les comptes ; le siège, les comptes des centres, jamais un compte du siège ; un gérant, les responsables et collaborateurs dont **tous** les accès sont dans ses propres centres, jamais un autre gérant. Personne ne voit jamais un mot de passe.

**Journal.** Chaque action est journalisée (`MOT_DE_PASSE_*`, `INVITATION_*`) sans mot de passe ni jeton.

## Limites

- L'envoi réel nécessite le fournisseur d'e-mail (`MAIL_SMTP_URL`) ; sans lui, les e-mails vont dans la boîte simulée du développement.
- La politique de mot de passe reste la longueur seule (question 26 du SPEC).
- La réinitialisation d'un compte avec double facteur ne désactive pas le double facteur ; un double facteur perdu reste traité par `pnpm mfa:reinitialiser`.
- Le délai de réponse de « mot de passe oublié » peut différer légèrement selon que le compte existe (envoi d'e-mail) : à surveiller si le sujet devient sensible.
