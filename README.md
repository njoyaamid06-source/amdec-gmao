# AMDEC : GMAO multi-entreprises

Application web de **gestion de maintenance assistée par ordinateur** (GMAO) pour des équipes de maintenance industrielle :
équipements, demandes d'intervention par **QR code**, ordres de travail, maintenance préventive, planning, indicateurs
(MTBF, MTTR), fonctionnement **hors ligne** sur téléphone et **assistant IA** en lecture seule.

Projet personnel d'ingénieur, conçu et développé de bout en bout (base de données, API, interface, déploiement).
Interface en français.

## Essayer la démo

**Démo en ligne : https://amdec-demo.duckdns.org**

Sur la page de connexion, cliquer sur **« Essayer la démo, sans compte »** (aucun compte à créer) :
une entreprise fictive avec 16 machines, 3 mois d'historique de pannes, des plans préventifs, des demandes à traiter et
des indicateurs. Trois profils : responsable maintenance, technicien (mobile), opérateur. Les données sont remises à zéro
chaque jour ; la gestion des comptes et l'abonnement sont désactivés dans la démo.

## Captures d'écran

| | |
|---|---|
| ![Tableau de bord](docs/img/tableau-de-bord.png) | ![Planning](docs/img/planning.png) |
| *Tableau de bord : MTBF, MTTR, retards, préventif* | *Planning par technicien* |
| ![Ordres de travail](docs/img/ordres-de-travail.png) | ![Maintenance préventive](docs/img/maintenance-preventive.png) |
| *Ordres de travail* | *Plans de maintenance préventive* |

Sur téléphone (technicien, hors ligne possible) :

<p>
  <img src="docs/img/mobile-ordres.png" alt="Liste des ordres de travail sur téléphone" width="240">
  <img src="docs/img/mobile-ordre-detail.png" alt="Détail d'un ordre de travail sur téléphone" width="240">
</p>

## Ce que le projet démontre

| Sujet | Mise en œuvre |
|---|---|
| **Multi-tenant sûr** | Une base PostgreSQL partagée, isolation par `organization_id` et **Row-Level Security** (rôle applicatif non-superuser, `FORCE RLS`, fonctions `SECURITY DEFINER` minimales). Un test vérifie qu'une entreprise ne voit jamais les données d'une autre. |
| **Règles métier réelles** | Habilitations requises pour intervenir, statuts d'ordre de travail contrôlés, clôture d'un préventif impossible sans checklist complète, replanification automatique des plans (calendrier ou compteur d'heures/cycles). |
| **Mobile et hors ligne** | PWA installable (Android, iPhone), service worker, données en IndexedDB, file d'actions rejouée au retour du réseau, gestion des conflits. |
| **QR codes** | Chaque machine a une étiquette imprimable ; un opérateur sans compte signale une panne depuis son téléphone. |
| **Assistant IA encadré** | Appel d'outils (fonction calling) sur des requêtes SQL fixes en lecture seule, propositions d'ordres de travail à **valider par l'utilisateur**, résultats traités comme des données (anti-injection de prompt), plafonds d'usage. Fournisseur interchangeable (Mistral, Gemini...). |
| **Abonnement** | Essai gratuit de 30 jours sans carte, passage en lecture seule à l'expiration, paiement Stripe (Checkout, portail client, webhooks signés). Testé en mode test Stripe. |
| **Conformité** | Suppression de compte depuis l'application, pages confidentialité et conditions, limitation de débit, refus de démarrer en production avec des réglages dangereux. |
| **Qualité** | Tests d'intégration automatisés exécutés à chaque commit (GitHub Actions), vérification des types TypeScript, build de production. |

## Technologies

- **Backend** : Python 3.12, FastAPI, PostgreSQL 16 (RLS, fonctions SQL), JWT
- **Frontend** : Next.js 15, React 19, TypeScript, Tailwind CSS, PWA
- **Infra** : Docker Compose (développement et production), Caddy (HTTPS automatique), scripts de sauvegarde et de restauration
- **Intégrations** : Stripe (paiement), API de modèles de langage compatible « chat completions »

## Lancer le projet

Prérequis : Docker Desktop.

```bash
cp .env.example .env     # puis remplacer JWT_SECRET par une longue valeur aléatoire
docker compose up --build
```

Une fois lancé sur votre ordinateur (ces adresses ne fonctionnent que sur votre propre machine ; pour voir le projet en ligne, utilisez la démo ci-dessus) :

- Interface : `http://localhost:3000`
- API et documentation interactive : `http://localhost:8000/docs`

Au premier lancement, créer un espace d'entreprise depuis la page d'inscription. L'assistant IA et le paiement sont
**facultatifs** : sans clés, le reste de l'application fonctionne normalement.

### Mode démonstration en local

Ajouter `DEMO_MODE=on` dans `.env`, relancer (`docker compose up -d --force-recreate backend`), puis cliquer sur un
profil de démo sur la page de connexion. Remise à zéro à la main : `docker compose exec backend python -m app.demo`.

### Tests

```bash
docker compose exec backend pip install pytest httpx
docker compose exec backend pytest -q app/tests
```

## Documentation

| Fichier | Contenu |
|---|---|
| [docs/REFERENCE.md](docs/REFERENCE.md) | Écrans, liste des routes de l'API, règles métier, mode hors ligne |
| [DEPLOIEMENT.md](DEPLOIEMENT.md) | Mise en production (serveur, HTTPS, sauvegardes) |
| [MOBILE.md](MOBILE.md) | Installation sur téléphone et publication dans les stores |
| [ABONNEMENT.md](ABONNEMENT.md) | Essai gratuit et paiement Stripe |

## État du projet

Prototype avancé, en cours de préparation pour des entreprises pilotes. Ce qui est vérifié par des tests automatisés :
l'API, l'isolation entre entreprises, les règles métier, la suppression de compte, la logique d'abonnement. Ce qui reste à
valider en conditions réelles : le déploiement public complet (HTTPS) et le paiement en mode production.

## Auteur

Amid, étudiant ingénieur à l'ENIB (systèmes embarqués, temps réel, réseaux).
Contact : _à compléter (e-mail, LinkedIn)_

## Droits

Code publié pour consultation et évaluation. Tous droits réservés : toute réutilisation ou redistribution nécessite
l'accord de l'auteur.
