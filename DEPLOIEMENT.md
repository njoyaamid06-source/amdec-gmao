# Mettre AMDEC en ligne (serveur loué + Caddy)

Résultat : `https://votre-domaine` accessible depuis n'importe quel téléphone/PC, certificat HTTPS automatique,
base de données non exposée sur Internet.

## 1. Ce qu'il faut (à prévoir)
- **Un serveur Linux (VPS)** : Ubuntu 24.04, 2 Go de RAM minimum, hébergé en Europe (RGPD). Prix : à comparer chez
  plusieurs hébergeurs (Hetzner, OVH, Scaleway…), généralement quelques euros par mois.
- **Un nom de domaine** (ex. `amdec.fr`). Vérifier d'abord la disponibilité du nom et le risque de marque (INPI).

## 2. DNS
Chez votre vendeur de domaine, créer un enregistrement **A** : `amdec.fr` (ou `app.amdec.fr`) → adresse IP du serveur.
Attendre quelques minutes à quelques heures.

## 3. Préparer le serveur
Connexion : `ssh root@IP_DU_SERVEUR`, puis :
```bash
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
```
(Plus tard : créer un utilisateur non-root et désactiver la connexion SSH par mot de passe.)

## 4. Copier le projet
Depuis votre PC (PowerShell), dans le dossier du projet, **sans** `node_modules`, `.next`, `.env` :
`scp -r gmao root@IP:/opt/amdec` (ou via Git privé). Sur le serveur : `cd /opt/amdec`.

## 5. Secrets
```bash
cp .env.prod.example .env
openssl rand -hex 24   # à lancer 2 fois : POSTGRES_PASSWORD puis GMAO_APP_PASSWORD
openssl rand -base64 48  # JWT_SECRET
nano .env              # remplir DOMAIN, ACME_EMAIL et les 3 secrets
```
Le fichier `.env` ne doit jamais quitter le serveur. Le backend **refuse de démarrer** si la configuration est faible.

## 6. Lancer
```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f caddy   # attendre "certificate obtained"
```
Ouvrir `https://votre-domaine`, créer le premier compte (il crée l'organisation).

## 7. Vérifier
- `https://votre-domaine/api/health` → `{"status":"ok"}`
- `https://votre-domaine/api/docs` → introuvable (normal : désactivé en production)
- cadenas HTTPS sur le téléphone ; imprimer un QR code → il pointe vers votre domaine.

## 8. Sauvegardes (obligatoire)
```bash
./scripts/backup.sh        # test manuel : crée backups/gmao-....sql.gz
crontab -e                 # ajouter :  0 3 * * * cd /opt/amdec && ./scripts/backup.sh >> backups/backup.log 2>&1
```
Copiez régulièrement `backups/` **hors du serveur** (autre machine, stockage objet). Restauration : `./scripts/restore.sh backups/FICHIER.sql.gz`.
**Faites un test de restauration** avant d'avoir de vrais clients.

## 9. Mises à jour
```bash
./scripts/backup.sh
# copier les nouveaux fichiers, puis :
docker compose -f docker-compose.prod.yml up -d --build
```
Retour arrière : restaurer les anciens fichiers + `up -d --build`, et la sauvegarde si la base a changé.
Attention : `db/schema.sql` ne s'exécute qu'à la **première** création de la base ; un changement de structure
demandera une migration (à prévoir avant la première évolution du schéma avec de vraies données).

## Changements de structure de la base
Les évolutions de la base sont dans `db/migrations/` (fichiers numérotés, rejouables sans risque). Après une mise à jour, lancer
les nouveaux fichiers avec :
`docker compose -f docker-compose.prod.yml exec -T db psql -U postgres -d gmao < db/migrations/001_abonnement.sql`
(une base créée à neuf par `db/schema.sql` les contient déjà).

## 10. Surveillance
Créer un contrôle gratuit (UptimeRobot, Better Stack…) sur `https://votre-domaine/api/health` avec alerte e-mail.

## Assistant IA en production
Mettre `LLM_API_KEY` dans `.env`. Un plan **gratuit** convient pour tester seul ; avec de vrais clients, passer à un plan payant
(les offres gratuites peuvent servir à entraîner les modèles) et ajouter le fournisseur d'IA à la liste des sous-traitants
(RGPD : politique de confidentialité, contrat de sous-traitance). Les plafonds de messages protègent la facture.

## Reste à faire avant de vendre
- Réinitialisation du mot de passe par e-mail (envoi d'e-mails à configurer)
- Limitation de débit partagée (Redis) si plusieurs processus backend
- En-tête CSP (politique de contenu)
- Suppression de compte depuis l'application (exigée par les stores)
- Système de migrations de base de données
- RGPD : mentions légales, politique de confidentialité, contrat de sous-traitance (DPA) avec vos clients
