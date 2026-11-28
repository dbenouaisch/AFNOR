# ADR 0006 — Évaluation des règles et scores

Date : 28/11/2026. Statut : accepté, **formules à valider avec la direction qualité** (SPEC section 9, question 5).

## Décisions

- **Frontière avec les imports (lot 5, bloqué).** Le moteur ne lit pas de données de patient : il lit `Mesure`, des comptages quotidiens par règle et par centre (`numerateur`, `denominateur`). La chaîne d'import du lot 5 écrira ces lignes ; **en développement, un jeu de données simulé** (`genererMesuresSimulees`, lignes marquées `simulee`, refusé en production) les remplace.
- **Règles.** Neuf des douze règles du prototype sont reliées à des engagements officiels (`regles-prototype.ts`), **rapprochement à valider**. Trois (diplôme et formation, réclamations, satisfaction) relèvent des exigences d'organisation 2.1.2 à 2.1.4, pas encore modélisées : elles ne comptent dans aucun score.
- **Taux d'une règle** = somme des numérateurs ÷ somme des dénominateurs sur la fenêtre glissante de la règle (90 jours), plafonné à 100 %. Sans observation (dénominateur nul) la règle n'est pas évaluable : ni 0 % ni 100 % inventé.
- **Score d'un engagement** = moyenne simple des taux de ses règles évaluables. **Score global** = moyenne simple des engagements mesurés. Un engagement sans règle est « pas encore mesuré » et n'entre pas dans le score.
- **Suspension.** Règle sans mesure depuis plus de 3 jours (paramètre `evaluation.jours_sans_donnee`) : `suspendue`, écartée du calcul. Le score ne chute donc pas à tort ; il est calculé sur les autres règles, ou absent s'il n'en reste aucune.
- **Évaluation rejouable** : les résultats d'un jour sont remplacés (pas de doublon). `pnpm evaluer` la lance ; un bouton réservé à l'administrateur la lance à la main. **La planification nocturne en production reste à faire (lot 10).**
- **Tendance** : écart avec le score d'il y a 30 jours, moins d'un point = stable.
- **Statuts** : le barème réglable du lot 2 (70 et 90 par défaut), toujours lu en base.
- **Droits.** Le score n'est lu que pour les centres où `SCORE_CENTRE` s'applique à l'acteur : un collaborateur n'en voit aucun, même s'il est gérant ailleurs. Le cockpit réseau suit le périmètre `COCKPIT_RESEAU` (directeur régional : succursales de sa région).

## Écrans

Cockpit réseau (écran 1), Mes centres (12), vue centre (4) et fiche centre (2) partagent la page `/centres/[id]`. Le téléphone (5) est couvert par la mise en page adaptative, sans écran distinct.

## Limites connues

- Pas encore : actions en retard, dossiers contrôlés, parcours de certification, tâches de la semaine, carte du référent, heatmap et alertes du contrôle continu (écran 10).
- Les scores affichés en développement sont simulés. Aucune donnée réelle n'a été évaluée.
- Les écrans ont été regardés sur le jeu simulé, pas sur 95 centres.
