# ADR 0009 — Audits (lot 8)

## Décisions

- **Cycle de vie** : Planifié → En cours → Clôturé, ou Planifié → Annulé (`src/lib/audits/regles.ts`). Chaque transition est journalisée et notifie le centre (gérant et responsable).
- **Accès du contrôleur** : jamais fourni par l'appelant. `auditEnCoursPour` (base de données) renvoie l'audit EN_COURS dont le contrôleur est l'acteur ; seul ce cas donne la portée `AUDIT` sur les fichiers « Centre ». La clôture ferme l'accès aussitôt. Chaque ouverture est tracée avec le contexte `PENDANT_AUDIT` et l'identifiant de l'audit.
- **Droits** (hypothèses, cases à valider) : `AUDIT_PLANIFIER` pour le siège qualité, le référent et l'administrateur ; `AUDIT_MENER` pour le contrôleur assigné ; `AUDIT_LIRE` pour le siège, le contrôleur et le centre. Le centre ne voit que l'audit et les notes partagées (« points à corriger »), jamais les constats détaillés ni les notes privées.
- **Un seul audit ouvert par centre** (planifié ou en cours).
- **Constats** : créés à l'ouverture, un par point, pré-remplis par le barème unique depuis le dernier score de l'engagement (conforme, à surveiller, écart), « à traiter » sans score. Le contrôleur confirme ou corrige.
- **Points de contrôle provisoires** : cinq pour « Contrôle d'efficacité et suivi » (formulations de l'équipe, non issues du référentiel), un point générique pour les autres engagements. À valider avec la direction qualité.
- **Tâche pour le centre** : stockée sur le constat (libellé, échéance libre). Elle deviendra une `Action` au lot 7.
- **Rapport** : un document du centre déjà déposé est rattaché à l'audit et passe au type « Rapport ». Le dépôt direct de rapport avec le chemin de stockage `/rapports/{auditId}` n'est pas fait.
- **Parcours de certification** : pour un audit _programmé_, l'ouverture met « Audit sur site » en cours, la clôture le met à fait, le rattachement du rapport met « Rapport » à fait. Si l'enchaînement du parcours l'interdit, rien n'est changé (le siège garde la main).

## Limites

- Pas de mode hors réseau (question 8 du SPEC).
- Pas de bouton « Valider et passer à la suivante » : chaque point s'enregistre séparément.
- Escalade et audit ciblé sous 30 jours : le type « ciblé » existe mais aucune escalade n'est modélisée (lot 7).
- Pas de génération automatique du rapport.

## Mise à jour : écarts comblés

- **Dépôt direct du rapport** : le contrôleur de l'audit (ou la qualité du siège), sur un audit en cours ou clôturé, dépose le fichier depuis l'écran d'audit (`POST /api/audits/{id}/rapport`). Le document est créé au type « Rapport », visible du centre, et rattaché à l'audit ; l'étape « Rapport » du parcours est synchronisée pour un audit programmé. Le droit de dépôt du contrôleur ne passe pas par `FICHIER_DEPOSER` : il est vérifié par `deposerRapportAudit` (paramètre interne `autoriseParAudit`, jamais lu depuis une requête).
- **« Valider et passer à la suivante »** : enregistre le point puis amène le point suivant à l'écran.
- Format, contenu, signature et destinataires du rapport restent à définir (question Q29 de la SPEC).

Limites restantes : mode hors-ligne (lot 11, optionnel).
