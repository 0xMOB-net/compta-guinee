# Madina Marché — V8.0 (pilote)
[Ouvrir l'application](https://0xmob-net.github.io/compta-guinee/)

PWA en français et francs guinéens (FG), installable depuis le navigateur Android/iOS.
Madina Marché est l'écran d'accueil public. Mon compte → Ma boutique ouvre la gestion privée. Le bouton Marché ramène au canal public.

La V8 modernise l’identité, le marché public, la navigation et l’espace de gestion. Les comptes, données, annonces et clés de stockage V7 sont conservés sans migration.

La V7 ajoute les conversations privées entre acheteurs et vendeurs, les liens WhatsApp contextualisés et les reçus PDF hors connexion. Voir [MESSAGING.md](docs/MESSAGING.md). La V6 ajoute un espace Formations avec publication et inscriptions, en plus de la recherche optimisée de V5.1. Voir [architecture des formations](docs/TRAINING.md). Voir [choix produit et protocole terrain](docs/PRODUCT.md).

## Organisation
    index.html               Point d'entrée et politique de sécurité
    manifest.webmanifest     Installation PWA
    sw.js                    Cache hors ligne versionné
    src/
      app.js                 Modèle local, stockage séparé, shell, base des opérations
      pro.js                 Commerce, caisse, ventes, rapports, personnalisation
      wholesale.js           Conditionnements et distribution
      config.js              URL et clé publique Supabase uniquement
      market.js              Annonces, recherche, vitrine et compte
      chat.js                Messagerie privée, historique, blocage
      receipts.js            Reçus PDF locaux et partage
      trainings.js           Sessions publiques, inscriptions, gestion des places
      rentals.js             Biens et loyers
      sync.js                Synchronisation privée, révisions et conflits
      navigation.js          Routage public/privé, intégration et démarrage
      style.css              Design responsive
    backend/                 Schéma et migrations SQL, fonction compte
    tests/                   Tests modèle, balises et parcours mobiles
    docs/                    Architecture, limites, maintenance
    .github/workflows/       Contrôle qualité

Les anciens fichiers V4.1 présents à la racine du dépôt ne sont plus chargés par V5. Ils sont conservés provisoirement pour compatibilité avec les anciens caches. Modifier exclusivement les sources dans src/.

## Démarrer en local

    python3 -m http.server 8080

Ouvrir http://localhost:8080. Ne pas utiliser file:// pour le service worker. Les annonces communiquent avec le Supabase pilote réel : ne publier que des annonces réelles ou clairement techniques à retirer.

    node tests/check-model.cjs
    python3 tests/check-html.py

Le test mobile live utilise Playwright (tests/qa-mobile.py) dans GitHub Actions sur Ubuntu 24.04. Il crée un unique compte fictif et retire ses annonces. Nettoyer le compte technique après le test.

## Données, sécurité et limites
Les comptes du marché utilisent un identifiant choisi, mot de passe de 12 caractères minimum et code de secours. Les numéros vendeurs ne sont pas vérifiés. Les écritures Supabase sont protégées par RLS ; ne jamais publier une clé service_role. Les photos et annonces publiques sont visibles de tous.
La comptabilité est locale et séparée par compte sur un même navigateur, avec un espace invité. Les anciennes données restent intactes et sont copiées uniquement après confirmation par leur propriétaire. Pour un compte connecté, la synchronisation privée se déclenche au démarrage, après une modification, au retour du réseau et toutes les 60 secondes lorsque l'application est visible. Les versions divergentes nécessitent une décision explicite et les deux copies sont conservées sur l'appareil avant remplacement. Elle n'est pas garantie lorsque l'application est fermée ; les annonces et les photos nécessitent Internet. Export JSON recommandé. Pas de chiffrement local ni de gestion d'équipe. La copie distante est limitée à 2 Mo par compte (seuil client 1,9 Mo). L'option « Rester connecté » conserve le jeton de session dans le navigateur : décocher sur un appareil partagé. L'installation PWA n'exige aucun compte ChatGPT.
Les signalements sont enregistrés pour modération. Aucun paiement, abonnement, livraison ou séquestre en ligne n'est implémenté.
Avant ouverture commerciale : audit indépendant, vérification des contacts, modération, sauvegardes, règles de confidentialité et de publication, hébergement approprié et intégration serveur d'un prestataire de paiement.
