# Référentiel des franchisés et de leurs centres — conception

Date : 30/11/2026. Statut : validé le 30/11/2026.

## Intention

Le siège doit voir, en un écran, qui possède quelles boutiques du réseau et comment joindre chaque franchisé
(téléphone, e-mail). Ces informations sont aujourd'hui éparses : un gérant est rattaché centre par centre
(table `Affectation`), aucune table ne dit « qui possède quoi », et aucun téléphone n'est stocké.

Le référentiel devient la source unique (principe MDM) : un franchisé et ses centres sont saisis une fois,
au siège, et le reste de l'application en découle, à commencer par les accès.

## Faits métier (validés le 30/11/2026)

- Un franchisé est **une personne**. Il peut posséder **1 à n centres**.
- Un centre franchisé a **un seul propriétaire** à un instant donné.
- Le franchisé est **le responsable de ses boutiques** : rattacher une boutique lui en donne l'accès (rôle
  GERANT), la détacher le lui retire.
- Les succursales n'ont pas de franchisé ; elles ont un responsable salarié (rôle GERANT de son centre, déjà géré).
- L'e-mail du franchisé **est** son identifiant de connexion.

## Objectifs

1. Un écran « Franchisés » : liste des franchisés, leurs centres, téléphone, e-mail, état du compte.
2. Créer un franchisé, mettre à jour ses informations, lui rattacher ou détacher des centres.
3. Une table de référence des franchisés et un historique daté des possessions.
4. Des centres mieux décrits (code externe, adresse, téléphone).

## Non-objectifs

- Séparer la « personne » du « compte de connexion » (MDM strict) : écarté pour ne pas toucher à
  l'authentification. Possible plus tard.
- Contacts sans compte (franchisé jamais invité) : un franchisé a toujours un compte ou une invitation en cours.
- Gestion des sociétés juridiques (`Societe`) : inchangée, elle garde son rôle actuel.
- Écran côté franchisé : l'écran 12 « Mes centres » du SPEC n'est pas concerné ici.

## Anti-objectifs (ce qui serait un échec même si ça marche)

- L'e-mail du franchisé stocké à deux endroits, ou divergent de celui de connexion.
- Un rattachement qui ne donne pas l'accès, ou un détachement qui le laisse ouvert.
- Perdre l'historique de possession lors d'une revente.
- Un franchisé qui voit le centre d'un autre franchisé.

## Approches étudiées

- **A. Fiche Franchisé liée 1-1 au compte, centres rattachés (retenue)** : e-mail lu depuis le compte, propriété
  explicite, accès synchronisés. Coût : une migration, une synchronisation à tester finement.
- **B. Pas de nouvelle table, téléphone sur le compte** : rapide, mais confond propriétaire et gérant, pas de
  fiche avant acceptation de l'invitation, rien où ranger l'historique. Écartée.
- **C. Table Franchisé indépendante avec son propre e-mail** : e-mail en double, contraire à la demande. Écartée.

Choix de l'utilisateur : **A, complétée de quatre règles MDM** (ci-dessous).

## Les quatre règles MDM retenues

1. **Propriété datée** : une table `Possession` (franchisé, centre, début, fin). Le propriétaire actuel est la
   ligne sans fin. Un centre n'a jamais deux possessions ouvertes (contrainte en base). Une revente ferme une
   ligne et en ouvre une autre.
2. **Code centre externe et unique** : `Centre.code`, unique, pour rapprocher un centre des exports Cosium et
   Wizzville sans dépendre de son nom.
3. **Normalisation à l'entrée** : téléphone au format E.164 (+33…), e-mail en minuscules (déjà
   `normaliserEmail`), contrôle des doublons (e-mail, code centre).
4. **Responsable des données** : seuls le siège qualité et l'administrateur modifient le référentiel ; chaque
   modification est journalisée (`journaliser`, déjà en place).

## Modèle de données

```
Franchise                      (nouvelle)
  id            uuid
  utilisateurId uuid? unique  -> Utilisateur   (null tant que l'invitation n'est pas acceptée)
  emailInvite   string?        (e-mail de l'invitation en cours ; vidé à l'acceptation)
  telephone     string         (E.164)
  notes         string?
  entreeLe      date?          (entrée dans le réseau)
  actif         bool
  createdAt / updatedAt

Possession                     (nouvelle)
  id            uuid
  franchiseId   uuid -> Franchise
  centreId      uuid -> Centre
  debut         date
  fin           date?
  contrainte : au plus une Possession sans `fin` par centre (index unique partiel)

Centre                         (champs ajoutés)
  code          string? unique (code externe ; optionnel à la migration, puis renseigné)
  adresse       string?
  codePostal    string?
  telephone     string?        (E.164)
```

**Source de l'e-mail** : `Utilisateur.email` quand le compte existe ; `Franchise.emailInvite` tant que
l'invitation est en cours. Les deux ne coexistent jamais (règle vérifiée par le service).
Le nom et le prénom viennent du compte ; avant acceptation, ils sont saisis sur la fiche puis repris à la
création du compte. Décision du builder : stocker nom/prénom provisoires sur `Franchise`, vidés à l'acceptation.

## Comportements

- **Créer un franchisé** : nom, prénom, e-mail, téléphone, au moins un centre FRANCHISE sans propriétaire
  actuel. Crée la fiche, les possessions, et envoie l'invitation (rôle GERANT sur ces centres, mécanisme
  d'invitation existant). L'e-mail ne doit appartenir à aucun compte du siège ni à un autre franchisé.
- **Accepter l'invitation** : comportement existant (affectations GERANT créées) + lier la fiche au compte.
- **Rattacher un centre** : refusé si le centre est une succursale ou a déjà un propriétaire. Ouvre une
  possession et crée l'affectation GERANT dans la même transaction (si le compte existe ; sinon l'invitation
  en cours est étendue à ce centre).
- **Détacher un centre** : ferme la possession (fin = aujourd'hui) et supprime l'affectation GERANT, dans la
  même transaction. Les autres rôles de la personne sur ce centre ne sont pas touchés (il n'y en a pas en principe).
  Interdit de détacher le dernier centre : on désactive le franchisé à la place.
- **Transférer (revente)** : détacher puis rattacher à l'autre franchisé, en une seule opération.
  L'équipe du centre (responsables, collaborateurs) **garde ses accès** (décision du 30/11/2026) : seule
  l'affectation GERANT change de titulaire.
- **Modifier l'e-mail** : met à jour `Utilisateur.email` (unicité vérifiée), révoque ses sessions
  (`versionJeton`), notifie l'ancienne et la nouvelle adresse. Journalisé.
- **Modifier téléphone, notes** : simple mise à jour, journalisée.
- **Désactiver un franchisé** : ferme toutes ses possessions, retire ses affectations GERANT, désactive son
  compte. Réactivation possible sans centre puis rattachement.

## Droits

- Nouvelle action `FRANCHISE_GERER` : SIEGE_QUALITE et ADMIN (portée RESEAU).
- Lecture de l'écran : mêmes rôles + REFERENT_QUALITE et CONTROLEUR en lecture seule (action
  `FRANCHISE_LIRE`). DIRECTEUR_REGIONAL : non (il ne voit que les succursales).
- Tous les contrôles côté serveur ; refus d'accès à l'écran = page « Accès refusé » (convention de l'application), fiche inconnue = 404.

## Écran « Franchisés » (menu Réseau)

```
┌ Franchisés ─────────────────────────────────────────────────────────────┐
│ 41 franchisés · 65 centres franchisés · 3 centres sans propriétaire       │
│ [Rechercher nom, e-mail, centre…]          [+ Nouveau franchisé]         │
├──────────────────────────────────────────────────────────────────────────┤
│ Franchisé           Contact                       Centres        Compte  │
│ Marie Dupont        06 12 34 56 78 · m.dupont@…   Roanne, Firminy Actif  │
│ Paul Martin         07 …           · p.martin@…   Lyon 3          Invité │
└──────────────────────────────────────────────────────────────────────────┘
Fiche (panneau ou page /franchises/[id]) :
  identité et contact (modifiables), centres actuels [Détacher] [Transférer],
  [+ Rattacher un centre] (liste des centres franchisés sans propriétaire),
  historique des possessions, état du compte et de l'invitation.
```

Indicateurs en tête (répondent à une question) : nombre de franchisés actifs, centres franchisés,
**centres franchisés sans propriétaire** (à traiter), invitations en attente.
Style : celui des pages existantes (cartes KPI, tableaux, pastilles, `coquille.module.css`).

## Migration des données existantes

Pour chaque centre FRANCHISE, si exactement un compte y est GERANT : créer (ou réutiliser) la fiche de ce
compte avec téléphone vide, et une possession ouverte datée du jour de migration. Sinon (zéro ou plusieurs
gérants) : pas de possession, le centre apparaît « sans propriétaire » à traiter par le siège.
`Franchise.telephone` est donc **optionnel** en base, mais exigé par le formulaire.

## Contraintes

- Prisma 7, PostgreSQL 16 ; l'index unique partiel s'écrit en SQL dans la migration.
- Pas de nouvelle dépendance (validation E.164 maison, simple).
- Aucune donnée patient.
- Tests : unitaires (normalisation, droits) et intégration (rattacher, détacher, transférer, modifier l'e-mail,
  migration, concurrence sur un même centre).

## Laissé au builder

- Page dédiée `/franchises/[id]` ou panneau latéral : page dédiée par défaut (liens partageables).
- Validation du code centre (format libre, unique, majuscules).
- Ordre des colonnes, tri par défaut (nom).
