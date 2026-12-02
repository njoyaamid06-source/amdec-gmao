# AMDEC sur téléphone : de l'application web aux stores

## 1. Disponible dès maintenant : installer le site comme une application (PWA)
AMDEC a déjà un manifeste, des icônes et un mode hors ligne. Avec une adresse **HTTPS** (tunnel de test ou nom de domaine) :
- **Android (Chrome)** : menu ⋮ → « Installer l'application » (ou « Ajouter à l'écran d'accueil »).
- **iPhone (Safari)** : bouton Partager → « Sur l'écran d'accueil ».
Aucun compte de store, aucun frais. C'est la voie idéale pour les **premiers clients pilotes**.

## 2. Publication sur Google Play et l'App Store (enveloppe Capacitor)
Principe : une petite application native (Capacitor) qui affiche AMDEC et ajoute des fonctions du téléphone.

### Ce qui est prêt dans le code
- Suppression de compte depuis l'application (page « Mon compte ») : exigée par les deux stores.
- Pages publiques « Confidentialité » et « Conditions d'utilisation » (modèles à compléter et à faire relire) : leurs adresses
  seront demandées par les stores.
- Mode hors ligne, interface adaptée au téléphone, nom et icônes AMDEC.

### Ce qu'il faut AVANT de commencer l'enveloppe
1. **AMDEC en ligne** sur un nom de domaine (voir `DEPLOIEMENT.md`) : l'application mobile a besoin d'une adresse stable.
2. **Nom commercial et logo** vérifiés (marque INPI, licence du logo) : les stores affichent le nom et l'icône.
3. **Compte développeur Google Play** : 25 USD, paiement unique. Pour un compte personnel créé après le 13/11/2023, Google
   impose un test fermé avec **12 testeurs pendant 14 jours consécutifs** avant la publication. Un compte d'organisation
   peut avoir des règles différentes : à vérifier dans la console au moment de l'inscription.
4. **Compte développeur Apple** : 99 USD par an. Compte « individuel » (votre nom comme vendeur) ou « organisation »
   (numéro D-U-N-S gratuit, site et e-mail au nom de l'entreprise).
5. **Pour iPhone : un Mac avec Xcode** (à ma connaissance, indispensable pour fabriquer et envoyer une application iOS ;
   un PC Windows ne suffit pas). Pour Android : Android Studio sur ton PC Windows.
6. **Un compte de démonstration** avec des données d'exemple, à fournir aux relecteurs des stores.

### Ce que l'enveloppe ajoutera
Apple refuse les applications qui ne sont que « un site dans une coque » (règle 4.2, fonctionnalités minimales). Pour s'en
distinguer, nous ajouterons de vraies fonctions du téléphone :
- **Scan de QR code avec l'appareil photo** (au lieu d'ouvrir l'appareil photo puis le navigateur).
- **Notifications** (nouvelle demande, OT assigné, OT en retard) : demande un compte Firebase (Android) et une clé Apple (iPhone).
- Le mode hors ligne déjà en place.
Même avec cela, la validation par Apple n'est jamais garantie ; prévoir des allers-retours avec les relecteurs.

### Ordre conseillé
1. Mise en ligne + 2 ou 3 entreprises pilotes avec l'installation PWA.
2. Enveloppe **Android** d'abord (PC Windows suffisant), test fermé de 14 jours, publication.
3. Enveloppe **iPhone** quand un Mac et le compte Apple sont disponibles.
4. Abonnements ensuite (règles des stores à étudier : vente d'un service aux entreprises, paiement via le site).

## 3. Ce qui reste à faire côté produit avant les stores
- Réinitialisation du mot de passe par e-mail ; compte e-mail d'envoi à configurer.
- Notifications (serveur d'envoi) ; scan QR natif.
- Textes légaux relus ; fiche des stores (description, captures d'écran, déclaration des données collectées).
