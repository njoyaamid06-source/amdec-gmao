# Abonnement et essai gratuit

## Ce qui est en place
- **Essai gratuit de 30 jours** à la création d'un espace, sans carte bancaire (réglable : `TRIAL_DAYS` dans `.env`).
- Un **bandeau** informe de l'essai restant ; la page **Abonnement** (administrateurs) permet de souscrire.
- **Fin d'essai sans abonnement = lecture seule** : les données restent consultables, rien n'est supprimé ; créer ou modifier
  est refusé avec un message clair. Payer et supprimer son compte restent possibles.
- Paiement par **Stripe** (page de paiement hébergée par Stripe : AMDEC ne voit jamais le numéro de carte). Si l'administrateur
  souscrit pendant l'essai, le premier prélèvement n'a lieu qu'à la fin de l'essai.
- **Portail client Stripe** : moyen de paiement, factures, résiliation.
- Paiement en retard : l'accès est conservé avec une alerte pendant que Stripe réessaie ; abonnement résilié ou impayé : lecture seule.
- Une seule formule pour l'instant (un prix mensuel défini dans Stripe). Des formules et des plafonds (utilisateurs, équipements)
  pourront s'ajouter ensuite.

## Mise à jour d'une base existante (obligatoire une fois)
Les nouvelles colonnes d'abonnement n'existent pas dans une base déjà créée. Dans le dossier du projet (PowerShell) :
```
Get-Content db\migrations\001_abonnement.sql | docker compose exec -T db psql -U postgres -d gmao
```
Les entreprises existantes reçoivent 30 jours d'essai à partir de ce moment (si la migration a déjà été lancée avec 14 jours : voir plus bas). Sur le serveur : voir l'en-tête du fichier.
Une base neuve (créée avec `db/schema.sql`) contient déjà tout.

## Tester l'essai sans Stripe
Sans clés Stripe, tout fonctionne sauf le paiement en ligne. Pour voir la lecture seule, terminer l'essai à la main :
```
docker compose exec db psql -U postgres -d gmao -c "UPDATE organizations SET trial_ends_at = now() - interval '1 day'"
```
(pour revenir : `... trial_ends_at = now() + interval '30 days'`).

## Activer le paiement (Stripe, mode test d'abord)
Je n'ai pas pu tester contre un vrai compte Stripe : les échanges avec Stripe sont testés avec une simulation. Teste donc
en **mode test** (cartes fictives, aucun vrai paiement) avant de passer en production.
1. Créer un compte sur stripe.com et rester en **mode test**.
2. *Catalogue de produits* : créer le produit « AMDEC » avec un prix **récurrent mensuel** ; noter l'identifiant du prix
   (`price_...`).
3. *Développeurs → Clés API* : copier la clé secrète de test (`sk_test_...`).
4. *Paramètres → Facturation → Portail client* : enregistrer la configuration du portail (permettre de résilier et de
   mettre à jour le moyen de paiement), sinon le bouton « Gérer mon abonnement » échouera.
5. Webhook :
   - **En local** : installer la CLI Stripe, puis `stripe listen --forward-to localhost:8000/billing/webhook` ; elle affiche
     un secret `whsec_...`.
   - **Sur le serveur** : *Développeurs → Webhooks → Ajouter un point de terminaison* :
     `https://VOTRE-DOMAINE/api/billing/webhook`, événements `customer.subscription.created`,
     `customer.subscription.updated`, `customer.subscription.deleted` ; copier le secret de signature.
6. Dans `.env` :
```
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_ID=price_...
PLAN_PRICE_LABEL=29 € HT / mois      (texte affiché seulement ; le vrai prix est celui de Stripe)
```
7. `docker compose up -d --build` (dev) puis tester avec la carte de test Stripe `4242 4242 4242 4242`.

## Avant de facturer de vrais clients (à vérifier avec un comptable ou la CCI)
- Avoir un **statut** pour facturer (par exemple micro-entreprise) ; étudiant : se renseigner sur le statut étudiant-entrepreneur.
- **TVA** et mentions légales des factures (Stripe peut calculer la TVA : à configurer).
- **Conditions générales de vente** (à ajouter aux pages légales) et information sur la résiliation.
- Passer Stripe en mode production (clés `sk_live_...`, nouveau webhook, nouveau prix).

## Passer de 14 à 30 jours sur une base où la migration a déjà été lancée
La migration rejouée met à jour la valeur par défaut. Pour prolonger les essais déjà en cours à 30 jours depuis leur création :
```
docker compose exec db psql -U postgres -d gmao -c "UPDATE organizations SET trial_ends_at = created_at + interval '30 days' WHERE subscription_status IS NULL AND trial_ends_at < created_at + interval '30 days'"
```
(Les entreprises créées avant la migration n'ayant pas de vraie date de départ d'essai, elles passent à leur date de création + 30 jours ;
pour leur redonner 30 jours complets à partir d'aujourd'hui, remplacer `created_at` par `now()`.)
