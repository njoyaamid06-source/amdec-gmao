# AMDEC : référence technique

Détails d'implémentation (écrans, API, règles métier, hors ligne). Vue d'ensemble : voir le [README](../README.md).

## Interface (phase 1)

Next.js (React, TypeScript, Tailwind), dossier `IHM_Gmao/`. Écrans disponibles :

| Page | Qui | Rôle |
|---|---|---|
| `/login`, `/register` | public | Connexion, création de l'espace d'une entreprise |
| `/equipements` | tous | Liste, recherche, filtre par site |
| `/equipements/nouveau` | admin | Ajout d'une machine |
| `/equipements/{id}` | tous (état : admin) | Fiche, changement d'état, **étiquette QR imprimable** |
| `/sites` | admin | Liste et ajout des sites |
| `/r/{token}` | **public** | Page ouverte par le QR code : signalement sans compte |

Les écrans grisés « bientôt » dans le menu (demandes, ordres de travail, tableau de bord...) sont les prochaines phases.

- Le jeton de connexion est conservé dans le navigateur (`localStorage`). C'est suffisant pour le MVP ;
  un cookie `httpOnly` sera préférable avant une mise en production large.
- **Tester le QR code avec un téléphone** : `localhost` désigne le téléphone lui-même. Mets l'adresse IP de ton PC
  (ex. `192.168.1.20`) dans `PUBLIC_BASE_URL` et `CORS_ORIGINS` (fichier `.env`) et dans `NEXT_PUBLIC_API_URL`
  (`docker-compose.yml`), puis `docker compose up --build`. PC et téléphone doivent être sur le même Wi-Fi.

## Multi-tenant

Une base partagée, isolation par `organization_id` + Row-Level Security PostgreSQL.
L'API se connecte avec le rôle `gmao_app` (non-superuser), sinon la RLS ne s'applique pas.
Chaque requête authentifiée pose `app.current_org` dans sa transaction (`app/db.py`).
Les accès sans organisation connue (inscription, connexion, QR public) passent par des
fonctions SQL `SECURITY DEFINER` volontairement minimales.

## Endpoints disponibles

Rôles : **A** = admin, **T** = technicien, **D** = demandeur. L'état du compte et le rôle sont relus
en base à chaque requête (un compte désactivé perd l'accès immédiatement).

| Méthode | Route | Qui | Description |
|---|---|---|---|
| POST | `/auth/register` | public | Crée une organisation + son admin |
| POST | `/auth/login` | public | Connexion (JWT) |
| GET | `/auth/me` | tous | Utilisateur courant |
| GET/POST | `/users` | A (liste : A, T) | Liste / création d'un compte |
| PATCH | `/users/{id}` | A | Rôle, activation, réinitialisation du mot de passe |
| GET/POST | `/habilitations` | A (liste : A, T) | Catalogue d'habilitations |
| PUT/DELETE | `/users/{id}/habilitations/{hid}` | A | Accorder (avec expiration) / retirer |
| GET/POST | `/sites` | tous / A | Sites |
| GET/POST | `/equipments` | tous / A | Liste filtrable / création |
| GET/PATCH | `/equipments/{id}` | tous / A | Détail / modification |
| GET | `/equipments/{id}/qr.png` | tous | QR code à imprimer |
| GET | `/public/qr/{token}` | public | Nom de la machine |
| POST | `/public/qr/{token}/requests` | public | Demande d'intervention sans compte |
| GET/POST | `/requests` | tous (D : les siennes) | Liste / nouvelle demande |
| POST | `/requests/{id}/accept` | A | Crée l'ordre de travail |
| POST | `/requests/{id}/reject` | A | Rejette avec motif |
| GET/POST | `/work-orders` | A, T | Liste filtrable (`status`, `kind`, `mine`, `overdue`, `date_from`, `date_to`...) / création |
| GET | `/work-orders/{id}` | A, T | Détail (checklist, temps, pièces) |
| PATCH | `/work-orders/{id}` | A | Modification, (ré)assignation |
| POST | `/work-orders/{id}/status` | A, T | Changement de statut (voir règles) |
| POST/PATCH | `/work-orders/{id}/checklist[/{item}]` | A, T | Ajouter / cocher un point |
| POST | `/work-orders/{id}/time` | A, T | Saisir du temps passé |
| POST/DELETE | `/work-orders/{id}/parts[/{part}]` | A, T | Pièces utilisées |
| GET/POST | `/preventive-plans` | A, T (création : A) | Plans préventifs (calendrier ou compteur) |
| PATCH | `/preventive-plans/{id}` | A | Modifier, activer / désactiver un plan |
| POST | `/preventive-plans/generate?lead_days=N` | A | Crée les OT préventifs arrivés à échéance |
| GET | `/plan-templates` | A | Modèles de plans |
| GET/POST | `/equipments/{id}/meter-readings` | A, T | Relevés de compteur (heures, cycles) |
| GET | `/dashboard?days=30` | A | MTBF, MTTR, retards, préventif réalisé |

### Règles métier

- Un technicien n'agit que sur ses OT ou sur les OT non assignés ; démarrer un OT non assigné se l'assigne.
- **Habilitation requise** : impossible d'assigner ou de démarrer un OT si le technicien n'a pas
  l'habilitation, ou si elle est expirée.
- Statuts : `open` → `in_progress` ⇄ `waiting_part` → `closed`. Annulation et réouverture : admin uniquement.
- Un OT préventif ne peut être clôturé que si toute sa checklist est cochée.
- Clôturer un OT préventif replanifie automatiquement son plan.

## Tests

```bash
docker compose exec backend pip install pytest httpx
docker compose exec backend pytest -q app/tests
```

## Historique des tranches (archive)

1. Plans préventifs (API) + tâche planifiée qui appelle `generate_preventive_work_orders()`
   pour chaque organisation + relevés de compteur
2. Tableau de bord (fonctions SQL `kpi_equipment`, `kpi_preventive_compliance`,
   vue `v_overdue_work_orders` déjà prêtes)
3. Planning par technicien (vue calendrier)
4. Frontend Next.js (PWA, hors ligne)

## À faire avant la production

- Changer les mots de passe `gmao_app` (dans `schema.sql`) et `postgres`, et le `JWT_SECRET`.
- Limiter le débit des routes publiques (`/public/*`) et de `/auth/*`.
- Stockage des photos (S3 compatible, URLs pré-signées) : la colonne `photo_url` est prête,
  l'upload n'est pas encore implémenté.
- Modèles de plans **réglementaires** : à renseigner après vérification des périodicités exactes.
- MTBF : calculé en supposant la machine disponible 24h/24 (à affiner avec des calendriers de production).


## Tester avec un téléphone (HTTPS, installation, hors ligne)

Le navigateur n'appelle qu'**une seule adresse** : l'interface (port 3000). Elle transmet `/api/...` au backend.
Les QR codes encodent l'adresse utilisée par la page qui les affiche : plus rien à régler dans `.env`.

1. Installer cloudflared (une fois) : `winget install --id Cloudflare.cloudflared`
2. Lancer AMDEC : `docker compose up -d --build`
3. Ouvrir le tunnel : `cloudflared tunnel --url http://localhost:3000` → il affiche une adresse `https://xxx.trycloudflare.com`
4. Ouvrir cette adresse **sur le PC** (QR codes) puis **sur le téléphone**.
5. Installer : Android/Chrome → menu ⋮ « Installer l'application » ; iPhone/Safari → Partager → « Sur l'écran d'accueil ».
6. Hors ligne : se connecter en technicien, attendre « Prêt hors ligne », passer en mode avion.

L'adresse change à chaque lancement du tunnel (réimprimer les QR depuis la fiche machine, ouverte via la nouvelle adresse).

## Mode hors ligne

- **Pages** : le service worker (`IHM_Gmao/public/sw.js`) garde les pages visitées ; réseau d'abord, copie locale sinon.
- **Données** : `lib/offline.ts` garde dans IndexedDB la dernière réponse de chaque lecture et prépare à l'avance les ordres du technicien (toutes les 5 min).
- **Actions hors ligne** : démarrer / mettre en attente / clôturer, cocher la checklist, temps passé, pièces, signalement par QR. Elles sont appliquées localement, mises en file d'attente, puis envoyées dans l'ordre au retour du réseau.
- **Conflit** : si le serveur refuse une action (ordre annulé entre-temps…), un bandeau rouge la signale ; « Ignorer » recharge l'état réel.
- **Pas hors ligne** : créer un ordre, un équipement, un plan, gérer l'équipe.
- **HTTPS obligatoire** pour les pages sur téléphone (sauf `localhost`). Sans HTTPS : les données sont gardées, mais un rechargement sans réseau échoue.
- Test : ouvrir `http://localhost:3000` sur le PC, se connecter en technicien, attendre « Prêt hors ligne », puis `docker compose stop backend ihm` et recharger.


## Suppressions (administrateur)

Le serveur protège l'historique : il refuse avec un message clair plutôt que de fausser les statistiques.

| Élément | Supprimable si… | Sinon |
|---|---|---|
| Site | aucune machine rattachée | déplacer les machines |
| Équipement | aucun ordre de travail ni sous-équipement (plans, relevés et demandes partent avec) | le passer « Hors service » |
| Ordre de travail | « ouvert » ou « annulé », sans temps saisi (la demande d'origine redevient « à traiter ») | l'annuler |
| Demande | non traitée ou rejetée | supprimer l'ordre lié |
| Plan préventif | toujours (les ordres déjà générés restent) | « Désactiver » pour seulement l'arrêter |
| Habilitation | aucun plan ni ordre ne l'exige | changer leur exigence |
| Point de checklist, temps passé | ordre non clôturé ; temps : le sien (ou admin) | |
| Utilisateur | jamais supprimé : « Désactiver » (conserve l'historique) | |


## Mise en production
Voir `DEPLOIEMENT.md` (serveur loué + Caddy, HTTPS automatique, sauvegardes).

## Assistant IA
Page **Assistant IA** (administrateurs et techniciens) : questions en français sur les équipements, les OT, les retards, les
indicateurs. L'assistant est en **lecture seule** ; il peut *proposer* la création d'un OT, qui n'existe qu'après le clic
sur « Valider et créer » (avec les droits normaux de l'utilisateur).

Activation : créer une clé sur https://console.mistral.ai, la mettre dans `.env` (`LLM_API_KEY=...`), puis
`docker compose up -d --build` (le build est nécessaire une première fois : nouvelle dépendance `httpx`).
Plafonds : 60 messages par utilisateur et par jour, 300 par organisation (`AI_USER_DAILY_LIMIT`, `AI_ORG_DAILY_LIMIT`).
Données envoyées au fournisseur : uniquement le résultat des questions posées (équipements, titres/descriptions d'OT,
noms des techniciens assignés), jamais l'ensemble de la base. Fournisseur interchangeable : `LLM_BASE_URL` et `LLM_MODEL`
(tout service compatible « chat completions » avec appel d'outils).

## Application mobile
Voir `MOBILE.md` (installation PWA dès maintenant, puis Android/iPhone via Capacitor).

## Abonnement et essai gratuit
Voir `ABONNEMENT.md` (essai 30 jours, lecture seule à la fin, paiement Stripe). **Base existante : lancer une fois la migration `db/migrations/001_abonnement.sql`.**
