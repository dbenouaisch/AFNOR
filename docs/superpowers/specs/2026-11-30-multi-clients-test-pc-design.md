# Cockpit NF518 : une installation par client, et un environnement de test sur le PC

Date : 30/11/2026 · Dépôt : `dbenouaisch/AFNOR` · À placer dans `docs/superpowers/specs/` lors de la mise en œuvre.

## 1. Intention

Le Cockpit Qualité NF518 a été construit pour Idéal Audition. Un 2ᵉ client est en vue. Deux besoins immédiats :

1. **Tester avec Idéal Audition** : Idéal doit pouvoir utiliser l'application depuis Internet, sur une installation Docker hébergée sur le PC (Mac) du propriétaire du projet, et y saisir ses données de test.
2. **Pouvoir vendre l'outil à d'autres clients** : chaque client a sa propre installation, avec sa propre base PostgreSQL, ses propres documents et ses propres secrets. On peut installer, vider et remettre à neuf un client sans toucher aux autres.

Le circuit de travail voulu :

```
Maquette (claude.ai, canvas « Cockpit Qualité NF518 ») : référence visuelle, inchangée
Développement : Claude Code sur claude.ai (sessions cloud) ──PR──▶ GitHub main
Test : GitHub (branche test) ──▶ Docker sur le PC ──▶ https://ideal-test.<domaine>  (Idéal y accède)
Plus tard : même chose sur un VPS OVH pour la production
```

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**

- Une installation = un client + un environnement (ex. `ideal-test`, `clientb-test`). Chacune a son projet Docker, son volume PostgreSQL, son dossier Dropbox, ses secrets, son adresse web.
- Plusieurs installations tournent en même temps sur le même PC sans conflit.
- Accès depuis Internet par Cloudflare Tunnel, sans port ouvert sur la box.
- Le nom du client (marque affichée) est un réglage, plus écrit en dur.
- Un script simple pour : créer un client, mettre à jour une installation depuis GitHub, la vider et la remettre à neuf, la sauvegarder.
- Le même dispositif doit pouvoir être reproduit tel quel sur un VPS OVH.

**Non-objectifs**

- Pas d'application « multi-locataires » (une seule base partagée entre clients).
- Pas de déploiement automatique à chaque envoi sur GitHub pour l'instant : la mise à jour du PC est lancée à la main (une commande).
- Pas d'environnement de développement hébergé en continu sur claude.ai : le dev se fait dans des sessions Claude Code cloud (environnement temporaire avec PostgreSQL pour les tests).
- La maquette sur claude.ai n'est pas branchée à la base et n'est pas modifiée.
- Pas de haute disponibilité : si le PC est éteint, le test est indisponible.
- **Pas d'adaptation au métier du 2ᵉ client** : il exerce un autre métier que l'audioprothèse. Le modèle franchises/succursales, le référentiel NF 518, les imports Cosium/Wizzville restent tels quels. Rendre l'application générique pour un autre métier est un **projet séparé**, à cadrer quand son métier sera connu. Ce projet-ci prépare seulement le terrain : installations séparées et identité du client réglable.

**Anti-objectifs (échec même si « ça marche »)**

- Des données ou documents d'un client visibles ou modifiables depuis l'installation d'un autre.
- Une remise à neuf qui efface autre chose que l'installation visée.
- Le PC exposé directement sur Internet (port ouvert sur la box).
- Casser le déploiement mono-client déjà documenté pour OVH (`docs/exploitation.md`) sans le remplacer.

## 3. Existant (relevé dans le dépôt)

- Next.js 16 + Prisma 7 + PostgreSQL 16. `docker/docker-compose.prod.yml` : db, migrate, app, clamav, worker, sauvegarde, caddy. Secrets dans `docker/prod.env`.
- `name: cockpit-nf518` écrit en dur dans le compose : deux installations se marcheraient dessus.
- Caddy publie 80/443 en dur (`HTTP_PORT`/`HTTPS_PORT` réglables, mais une seule installation peut les prendre).
- Stockage : `src/lib/stockage/cles.ts`, racine fixe `/cockpit-nf518/<env>/…`, `<env>` déduit de `NODE_ENV` (`prod` en production). Une installation de test en mode production écrirait donc dans `/cockpit-nf518/prod/`, comme la future production.
- « Idéal Audition » est écrit en dur dans une vingtaine de fichiers sous `src/app` (titres de pages, en-tête, écrans de connexion et de sécurité), et probablement dans les modèles de courriels.
- Production : Dropbox, SMTP et ClamAV obligatoires ; le jeu de démonstration est refusé ; la commande de création du premier administrateur n'existe pas encore.
- CI GitHub Actions (`.github/workflows/ci.yml`) ; une seule branche, `main`.

## 4. Approches envisagées

Accès depuis Internet (choix du propriétaire : **A**) :

|                 | Approche                                                                                                   | Pour                                                                                                                                    | Contre                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **A (retenue)** | Cloudflare Tunnel : un conteneur `cloudflared` ouvre une connexion sortante ; une adresse par installation | Aucun port ouvert, IP cachée, HTTPS automatique, résiste aux changements d'IP, filtre d'accès par e-mail possible, transposable sur VPS | Domaine géré chez Cloudflare ; Cloudflare voit le trafic (à mentionner à Idéal) |
| B               | Ports 80/443 de la box vers le PC + Caddy partagé + DNS dynamique                                          | Aucun tiers                                                                                                                             | PC exposé, dépend de la box et du fournisseur d'accès                           |
| C               | VPN (Tailscale)                                                                                            | Le plus fermé                                                                                                                           | Chaque testeur d'Idéal doit installer une application                           |

Séparation des clients :

|             | Approche                                                                                                   | Décision                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Retenue** | Une installation Docker complète par client (projet Compose, base, volumes, secrets distincts), même image | Isolation forte, remise à neuf = supprimer les volumes d'un projet                                             |
| Écartée     | Une base partagée avec une colonne « client » (multi-locataires)                                           | Risque de fuite entre clients, refonte des 33 tables et des droits ; utile seulement à des dizaines de clients |
| Écartée     | Une base PostgreSQL par client dans un seul serveur PostgreSQL partagé                                     | Gain de mémoire faible, remise à neuf et sauvegarde plus délicates                                             |

## 5. Ce qui est décidé

### 5.0 Réponses du propriétaire (30/11/2026)

- **Données** : Idéal mettra de **vraies données** sur l'installation de test. Elles doivent être protégées comme en production (voir 5.7).
- **2ᵉ client** : autre métier. Hors périmètre ici, voir non-objectifs.
- **Testeurs** : **quelques personnes du siège** d'Idéal. Les invitations et alertes par courriel leur sont réellement envoyées (SMTP réel) ; c'est voulu.

### 5.1 Une installation = un dossier sur le PC

```
~/cockpit-instances/                (hors Google Drive)
  ideal-test/
    instance.env      ← secrets et réglages de cette installation (non versionné)
  clientb-test/
    instance.env
```

Le code vient d'un clone du dépôt sur le PC (hors Google Drive), positionné sur la branche `test`. Toutes les installations utilisent ce même clone et la même image.

### 5.2 Modifications du dépôt

1. **Compose paramétré** : le nom de projet vient de la commande (`docker compose -p cockpit-<instance>`), plus de `name:` figé. Caddy ne publie plus de port : c'est `cloudflared` qui le joint par le réseau Docker. Le déploiement OVH mono-client doit rester possible (Caddy avec ports publiés en option, ou fichier compose complémentaire).
2. **Identité de l'installation** : nouvelles variables, obligatoires en production :
   - `CLIENT_ID` (ex. `ideal`), `ENVIRONNEMENT` (ex. `test`, `prod`).
   - `CLIENT_NOM` (ex. « Idéal Audition »), utilisé partout où le nom est aujourd'hui écrit en dur (titres, en-tête, courriels). Le logo du client suit le même principe si un logo est affiché.
3. **Stockage par client** : la racine Dropbox devient `/cockpit-nf518/<CLIENT_ID>/<ENVIRONNEMENT>/…`. Le contrôle de santé et la réconciliation de nuit ne regardent que cette racine. Un seul compte applicatif Dropbox peut servir à toutes les installations (dossiers séparés) ; un compte par client reste possible puisque les clés sont par installation.
4. **Premier administrateur** : la commande existe déjà (`scripts/creer-admin.ts`, `pnpm admin:creer <email> <prénom> <nom>`, mot de passe temporaire affiché). Il suffit de la brancher dans `instance.sh`.
5. **Tunnel** : un service `cloudflared` par installation, dans le compose (activé par un profil), avec le jeton du tunnel dans `instance.env`. _Choix laissé au constructeur_ : un tunnel par installation (plus simple à isoler, retenu par défaut) ou un tunnel partagé avec une règle par adresse.

### 5.3 Script d'exploitation `scripts/instance.sh`

| Commande                               | Effet                                                                                                                                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `instance.sh creer <instance>`         | Crée le dossier, génère les secrets aléatoires dans `instance.env`, demande les valeurs à saisir (nom client, Dropbox, SMTP, jeton du tunnel)                                                 |
| `instance.sh deployer <instance>`      | Récupère la branche `test` (git pull), construit, migre, démarre                                                                                                                              |
| `instance.sh admin <instance> <email>` | Crée le premier administrateur                                                                                                                                                                |
| `instance.sh sauvegarder <instance>`   | Sauvegarde chiffrée immédiate de la base de cette installation                                                                                                                                |
| `instance.sh reinitialiser <instance>` | Demande de retaper le nom de l'installation pour confirmer, fait une sauvegarde, supprime les volumes de cette seule installation, vide son dossier Dropbox (ou le renomme), redémarre à neuf |
| `instance.sh etat`                     | Liste les installations, leur état et leur adresse                                                                                                                                            |

Le script agit toujours sur `-p cockpit-<instance>` ; il ne peut pas toucher un autre projet.

### 5.4 Branches et circuit de mise à jour

- `main` : reçoit les PR faites depuis les sessions Claude Code sur claude.ai ; la CI doit être verte.
- `test` : ce qui tourne sur le PC. On y avance `main` quand on veut faire tester une version (fusion `main` → `test`), puis `instance.sh deployer ideal-test`.
- Plus tard `prod` (ou des étiquettes de version) pour le VPS OVH.

### 5.5 Accès d'Idéal

- Adresse `https://ideal-test.<domaine>`. Domaine à acheter (≈10–15 €/an), DNS géré chez Cloudflare (offre gratuite).
- **Obligatoire** : une règle Cloudflare Access qui n'admet que les adresses e-mail listées une par une (quelques personnes du siège), par code reçu par e-mail, avant la page de connexion de l'application.
- Le PC ne doit pas se mettre en veille pendant les périodes de test.

### 5.6 Exigences du PC (Mac)

- Docker Desktop, avec assez de mémoire allouée : ClamAV seul demande environ 1,5 à 3 Go ; prévoir ≈4 Go par installation. Deux installations complètes demandent ≈8 Go à Docker.
- Images construites pour l'architecture du PC ; pour le VPS OVH plus tard, `linux/amd64`.
- Volumes Docker et `instance.env` hors Google Drive.
- Copie des sauvegardes hors du PC (dossier synchronisé ou S3) : réglage par installation existant (`SAUVEGARDE_COPIE_CMD`).

### 5.7 Protection des vraies données sur le PC

- Disque du Mac chiffré (FileVault) et session verrouillée automatiquement ; condition préalable vérifiée avant la première installation.
- Cloudflare Access obligatoire (5.5). Cloudflare voit passer le trafic : à mentionner à Idéal.
- Imports Cosium/Wizzville : autorisés, la pseudonymisation existante s'applique ; aucun nom de patient conservé (inchangé).
- Point à faire valider par Idéal et son DPO avant d'y mettre des données : l'hébergement de test sur ce PC (décision « pas d'HDS » encore non confirmée par écrit). Bloquant pour les vraies données, pas pour la construction.
- Remise à neuf : sauvegarde préalable chiffrée, puis le dossier Dropbox de l'installation est **supprimé** (pas renommé), pour ne pas laisser traîner de vraies données. Les copies de sauvegarde suivent leur durée normale de 30 jours.
- L'installation démarre **vide** : premier administrateur créé par `instance.sh admin`, puis centres et franchises chargés par le script existant `scripts/initialiser-franchises.ts` ou saisis dans l'application. Le jeu de démonstration reste refusé.
- Production future sur OVH : même mécanisme (une installation par client, `instance.sh`, tunnel Cloudflare) avec `ENVIRONNEMENT=prod` et une branche `prod`. Le mode Caddy avec ports 80/443 reste disponible en option. _(choix de Claude)_

## 6. Laissé au constructeur

- La forme exacte du compose (profils, fichier complémentaire) tant que le déploiement OVH mono-client reste possible.
- Un ou plusieurs tunnels Cloudflare (par défaut : un par installation).
- La migration des fichiers Dropbox déjà écrits sous l'ancienne racine (a priori aucun : rien n'est encore déployé).
- Le texte et la forme des invites du script.
- Rendre réglables, en plus du nom, les autres marques d'Idéal dans le code : adresse d'expédition `@idealaudition.fr`, texte des invitations, nom dans l'application de double authentification (`src/lib/auth/mfa.ts`).
- Les tests à ajouter (au minimum : clés de stockage par client, absence du nom « Idéal Audition » écrit en dur, script qui refuse une instance inconnue).
- La mise à jour de `docs/exploitation.md` et d'un ADR pour « une installation par client ».
