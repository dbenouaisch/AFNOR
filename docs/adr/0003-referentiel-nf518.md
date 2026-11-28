# ADR 0003 — Référentiel NF 518 officiel et barème réglable

Date : 28/11/2026. Statut : accepté (décisions du client en conversation).

## Contexte

Le prototype supposait 9 engagements « reconstitués » depuis l'ISO 21388. Le PDF officiel (_Règles de certification NF 518_, révision 6, applicable le 21/07/2025) structure la norme en 8 critères et 29 engagements de service.

## Décisions

- **Structure officielle** : `Referentiel` (version) → `Critere` → `Engagement`. Une nouvelle révision de la norme est une nouvelle ligne `Referentiel`, sans toucher aux anciennes données.
- Seuls les intitulés et les pages du PDF sont saisis. Les colonnes Détail, Moyen et Preuve, les exigences d'organisation (2.1.1 à 2.1.4) et le multisite (2.2) restent à intégrer.
- **Un seul barème de statuts**, réglable dans la table `Parametre` (défauts : 70 et 90). Aucun seuil en dur dans les écrans.
- **Administration réservée au rôle ADMIN** (matrice 2.2, action `ADMINISTRATION_ECRIRE`). Toute écriture passe par `src/lib/administration/service.ts`, qui vérifie le droit, valide avec zod et écrit au journal. Pas de suppression : un centre se désactive.

## Conséquences

- Les écrans à 9 tuiles du prototype deviennent 8 critères dépliables.
- Les règles Cosium/Wizzville (lot 6) devront être rattachées aux engagements officiels.
- Le seed refuse la production : le référentiel y sera semé par une commande dédiée au déploiement (lot 10).
