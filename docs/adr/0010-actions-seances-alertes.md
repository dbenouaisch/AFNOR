# ADR 0010 — Actions, séances de contrôle et alertes (lot 7)

## Contexte

Le DPO a donné son accord (28/11/2026) à la décision du client : pas d'hébergement HDS, aucun nom de patient dans l'application, uniquement des dossiers pseudonymisés. Accord reçu par e-mail le 28/11/2026 (le message est conservé dans la messagerie du client ; il n'a pas d'autre référence).

## Décisions

- **Action = tâche** : un seul objet vu du siège (« action ») et du centre (« tâche »), question 18. Une action peut porter sur plusieurs dossiers (table `ActionDossier`) : c'est **une** action, pas onze.
- **États** : Ouverte, En cours, Clôturée, Annulée (`src/lib/actions/regles.ts`). « En retard » est dérivé (échéance passée et action non terminée), jamais stocké.
- **Droits** (hypothèses) : création et annulation par un rôle du siège avec `ACTION_ECRIRE` ; remplissage et validation par le gérant, le responsable ou le collaborateur assigné (`TACHE_REMPLIR`) ; réouverture réservée au siège qualité et à l'administrateur (`ACTION_ROUVRIR`) avec motif obligatoire. Le collaborateur ne voit que ses tâches.
- **Tâche d'audit** : la tâche saisie sur un constat devient une action (origine audit), une seule par constat. Échéance obligatoire.
- **Séance de contrôle** : une ligne par dossier et par type (M3, M6, M12 ; l'écran ne saisit que M6). Enregistrement partiel permis ; validation exige date, évolution, ressenti et la case « aucun nom de patient ». La note libre est contrôlée (civilité suivie d'un nom, date, e-mail, téléphone). **Ce contrôle est un garde-fou, pas une garantie** : un prénom ou un nom écrit seul n'est pas détectable. Le journal d'activité ne reçoit ni la note ni les valeurs de santé.
- **Validation d'une action « contrôle d'efficacité »** : tous ses dossiers doivent avoir une séance terminée (réalisée complète, ou non réalisée).
- **Preuve jointe par un collaborateur** : `deposerDocument` accepte un `actionId` ; un collaborateur assigné à cette tâche peut alors déposer. Pas encore d'écran dédié ni de lien stocké entre le document et l'action.
- **Alertes de score** (`src/lib/alertes`) : Information sous 90 % ; Alerte si tous les scores des 14 derniers jours sont sous 80 % ; Escalade si ceux des 28 derniers jours sont sous 70 %. Effets : Information notifie le centre ; Alerte crée une action et prévient le référent et le centre ; Escalade prévient le siège (audit ciblé à planifier sous 30 jours). Une alerte ouverte par centre et exigence, jamais de doublon.
- **Retour du score** (hypothèses du SPEC « à confirmer ») : un niveau qui baisse est rétrogradé sans renotifier ; Information et Alerte se résolvent quand le score atteint 90 % ; une Escalade ne se résout que lorsqu'un audit ciblé a été clôturé depuis son ouverture et que le score est rétabli.
- **Famille technique** : un export manquant ouvre une relance technique, résolue à la réception.
- **Tâches de nuit** : `alertes.evaluation` (ordre 3) et `actions.rappels` (ordre 4) : rappel d'échéance à 2 jours (une fois), puis un rappel de retard (une fois).

## Limites

- « Étalonnage échu » (déclencheur d'Escalade) non géré.
- Score « suspendu » pendant un export manquant : seule l'alerte existe, le calcul du score n'est pas modifié.
- L'audit ciblé n'est pas créé automatiquement : il est proposé au siège, qui le planifie.
- Écran de tâche pour téléphone non dessiné ; pas d'enregistrement automatique pendant la frappe (boutons « Continuer plus tard » et « Valider »).
- Pas de séances M3 et M12 à l'écran, pas de source Wizzville pour les séances.
- Contrôle de la note libre limité aux motifs listés ci-dessus.

## Mise à jour : écarts comblés

- **Audit ciblé automatique.** À l'ouverture d'une Escalade, un audit `CIBLE` est planifié à J+21 (échéance de 30 jours moins une marge) avec le contrôleur actif le moins chargé. Sans contrôleur, ou si un audit est déjà ouvert pour le centre, le siège est prévenu et planifie à la main. Le créateur enregistré est le contrôleur (traitement automatique). **Hypothèses à valider avec la direction qualité** : délai de 21 jours, choix du contrôleur.
- **Étalonnage échu.** Un centre dont le dernier certificat d'étalonnage (document non refusé, non supprimé, rattaché à l'engagement de la règle `ETALONNAGE`) a une échéance passée passe directement en Escalade, quel que soit son score. Un centre sans certificat n'est pas concerné (le score de l'exigence s'en charge). L'escalade se résout comme les autres, par un audit ciblé clôturé.
- **Carte de chaleur sur 12 semaines** (écran « Alertes ») : score global moyen par centre et par semaine, les plus bas en premier. Le chiffre est toujours affiché en plus de la couleur.
- **Tâche sur téléphone** : formulaire en colonne, champs de 16 px et cibles de 44 px ; **enregistrement automatique** (partiel, sans validation) 1,5 s après la dernière saisie.
- **Séances de 3, 6 et 12 mois** affichées (une section par séance existante ; à défaut, 6 mois).
- **Preuve liée à la tâche** : `Document.actionId` conserve le lien ; la tâche liste les preuves que l'utilisateur a le droit de lire, et un dépôt est possible depuis l'écran.

Limites restantes : séances M3 et M12 jamais créées automatiquement ; pas de mode hors-ligne.
