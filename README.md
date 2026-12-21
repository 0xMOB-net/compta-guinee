# Compta Guinée — pilote 3.0
Application PWA en français et en francs guinéens (FG), conçue pour les commerçants, grossistes et prestataires.
 
- Catalogue d'articles, services, catégories, favoris, prix et seuils d'alerte.
- Vente express multi-articles, espèces, Mobile Money, virement et crédits.
- Conditionnement de gros : exemple 12 pots par carton, ventes et entrées par carton ou pot, avec conversion automatique du stock.
- Entrées, distributions sans chiffre d'affaires, pertes/ajustements.
- Bilans journaliers, sur 7 jours, mensuels ou dates personnalisées, par article : stock initial, entrées, ventes, distributions, pertes et stock final. Courbe de stock par article et CSV.
- Caisse, dépenses, règlements, reçus, sauvegarde JSON/restauration et export CSV.
- Profil commercial et couleurs personnalisables.
- PWA locale, installable et utilisable hors connexion après le premier chargement et mise en cache.

## Installation
GitHub Pages : branche `main`, dossier racine. Aucune compilation nécessaire. Sur Android (Chrome), menu → Installer l'application ou Ajouter à l'écran d'accueil. Sur iPhone (Safari), Partager → Sur l'écran d'accueil.

## Données & limites
Les données résident dans le navigateur/appareil (localStorage). Aucun compte ni synchronisation, sauvegarde distante ou abonnement actuellement. Exporter une sauvegarde JSON régulièrement ; à tout changement d'appareil ou domaine, la restaurer. Le pilote ne constitue pas un système de comptabilité certifié. La marge brute est estimée à partir des coûts enregistrés lors des ventes.

GitHub Pages est utilisé pour le test gratuit de ce prototype, pas l'exploitation d'un SaaS commercial. Pour le lancement commercial et les abonnements, choisir un hébergement adapté et ajouter une authentification, un espace isolé par entreprise, une base de données, des sauvegardes et une gestion des droits côté serveur. Aucun domaine personnalisé n'a été acquis.

## Tests
```sh
node --check app.js
node --check pro.js
node --check wholesale.js
node check-model.cjs
python3 -m http.server 8000
```
Ouvrir http://localhost:8000. Pour l'installation PWA réelle, utiliser HTTPS.
