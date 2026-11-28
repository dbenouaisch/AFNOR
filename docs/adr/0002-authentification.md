# ADR 0002 : authentification et sessions

Date : 2026-11-28 · Statut : accepté · Lot 1

## Décision

- **Mot de passe seul** (question 26 de la spec tranchée par le client). Pas d'authentification à deux facteurs ni de SSO au lot 1 ; le MFA est prévu au lot 10.
- **Sessions maison** : JWT signé (HS256, bibliothèque `jose`) dans un cookie `httpOnly`, `SameSite=Lax`, `Secure` en production, durée 8 h. C'est la méthode du guide d'authentification de Next.js.
- **Hachage** : argon2id via `@node-rs/argon2` (binaires précompilés, aucune compilation native dans l'image Alpine).
- **Révocation** : le jeton porte `versionJeton`. L'acteur est rechargé en base à chaque requête ; compte désactivé, rôle retiré ou `versionJeton` incrémentée prennent effet immédiatement.
- **Limitation** : 5 échecs par 15 minutes, par e-mail et par adresse IP, compteur en mémoire (un seul conteneur).

## Écart par rapport au plan annoncé

Le plan prévoyait Auth.js. Sa version compatible avec l'App Router de Next 16 (v5) n'existe qu'en bêta ; la v4 stable vise l'ancien routeur. Choix : `jose` (stable) plutôt qu'une bêta en production. Un SSO futur pourra s'ajouter sans changer le modèle `Utilisateur`.

## Conséquences

- Pas de réinitialisation de mot de passe au lot 1 : un compte oublié est débloqué par l'administrateur.
- `SESSION_SECRET` (32 caractères minimum) est obligatoire pour l'application ; le changer déconnecte tout le monde.
