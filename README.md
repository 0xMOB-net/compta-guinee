# Madina Marché — V15.0.0 (pilote public)
[Ouvrir l'application](https://0xmob-net.github.io/compta-guinee/)

PWA en français et francs guinéens (FG), installable depuis le navigateur Android/iOS.
Madina Marché est l'écran d'accueil public. Mon compte → Ma boutique ouvre la gestion privée. Le bouton Marché ramène au canal public.

La V9 ajoute l’administration, la vérification manuelle des contacts, les commandes avec paiement à la remise, les avis issus des commandes terminées, la reprise des brouillons et le cache public hors connexion. Les comptes, annonces, données et clés locales existants sont conservés. Appliquer backend/migration_v9.sql avant de publier la V9. La vérification contrôle la possession du contact, elle ne garantit pas la fiabilité du vendeur.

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
      marketplus.js          Commandes, vérifications, modération et cache public
      navigation.js          Routage public/privé, intégration et démarrage
      style.css              Design responsive
    backend/                 Schéma et migrations SQL, fonction compte
    tests/                   Tests modèle, balises et parcours mobiles
    docs/                    Architecture, limites, maintenance
    .github/workflows/       Contrôle qualité

Les anciens fichiers V4.1 présents à la racine du dépôt ne sont plus chargés par V5. Ils sont conservés provisoirement pour compatibilité avec les anciens caches. Modifier exclusivement les sources dans src/.

## Démarrer en local

    python3 -m http.server 8080

Ouvrir http://localhost:8080. Ne pas utiliser file:// pour le service worker. Attention : le fichier de configuration d'origine pointe vers le Supabase pilote. Ne pas utiliser cette version pour faire des tests d'écriture sur ce projet. Le contrôle automatisé isolé intercepte toutes les requêtes distantes.

    node tests/check-model.cjs
    python3 tests/check-html.py

L'ancien test mobile live utilisait Playwright (tests/qa-mobile.py) dans GitHub Actions sur Ubuntu 24.04. Il crée un unique compte fictif et retire ses annonces. Nettoyer le compte technique après le test.

## Données, sécurité et limites
Les comptes existants utilisent un identifiant, un mot de passe de 12 caractères minimum et un code de secours. Les contacts vendeurs peuvent recevoir un badge après contrôle manuel par un administrateur. L’authentification SMS n’est pas encore active : elle nécessite un prestataire SMS, une configuration Auth et une stratégie de rattachement des comptes existants. Les écritures Supabase sont protégées par RLS ; ne jamais publier une clé service_role. Les photos et annonces publiques sont visibles de tous.
La comptabilité est locale et séparée par compte sur un même navigateur, avec un espace invité. Les anciennes données restent intactes et sont copiées uniquement après confirmation par leur propriétaire. Pour un compte connecté, la synchronisation privée se déclenche au démarrage, après une modification, au retour du réseau et toutes les 60 secondes lorsque l'application est visible. Les versions divergentes nécessitent une décision explicite et les deux copies sont conservées sur l'appareil avant remplacement. Elle n'est pas garantie lorsque l'application est fermée ; les dernières annonces et photos publiques consultées peuvent être lues hors connexion, sans garantie d’actualité ; les brouillons sont locaux et une publication explicitement confirmée hors connexion est réessayée au retour du réseau lorsque l’application est ouverte. Export JSON recommandé. Pas de chiffrement local ni de gestion d'équipe. La copie distante est limitée à 2 Mo par compte (seuil client 1,9 Mo). L'option « Rester connecté » conserve le jeton de session dans le navigateur : décocher sur un appareil partagé. L'installation PWA n'exige aucun compte ChatGPT.
Les signalements sont enregistrés pour modération. Aucun paiement en ligne, suivi GPS ou abonnement payant n’est actif.
Avant ouverture commerciale : audit indépendant, vérification des contacts, modération, sauvegardes, règles de confidentialité et de publication, hébergement approprié et intégration serveur d'un prestataire de paiement.

## Feuille de route
- Authentification par téléphone vérifié : fournisseur SMS compatible Guinée, test réel, limitation des abus, rattachement sécurisé des comptes.
- Paiements : convention marchand et couverture GNF/Orange Money/MoMo confirmée par le prestataire, Edge Function serveur et vérification des notifications de paiement. Pas de clé secrète dans GitHub Pages.
- Livraison : partenaires, frais confirmés, preuve de remise et litiges.
- Vitrines et annonces sponsorisées : règles de modération, tarifs, activation après test.
- Écoles : module séparé avec accès par établissement, rôle du personnel, gestion des consentements et protection renforcée des données des mineurs. Ne pas utiliser les comptes du marché public pour exposer des dossiers scolaires.
- Flutter : conserver la même base et les mêmes règles d’accès lors du développement mobile.

## V10 — validation avant publication
La V10 est préparée pour un lancement pilote public après validation de la CI isolée et de la migration additive. Avant ouverture commerciale à grande échelle, tester aussi une vraie base de test, la restauration complète des sauvegardes et les téléphones physiques. Voir tests/README.md. Les comptes existants restent inchangés ; RC2 ajoute une colonne de galerie, à appliquer exclusivement après validation. Les favoris précédemment sans propriétaire sont conservés dans le mode invité. Aucun paiement réel activé.

### Galerie V10
- Galerie de 0 à 8 photos JPG compressées, couverture choisie, aperçu, retrait et navigation sur fiche produit.
- Migration additive `backend/migration_v10_gallery.sql` nécessaire avant activation de RC2 ; conserve `image_path` utilisé en V9. Appliquer seulement après sauvegarde des champs affectés, tests isolés et contrôle des données préexistantes.
- Brouillons par compte sur l'appareil (selon espace disponible), identifiants stables pour éviter les doubles créations après interruption. Photos publiques ; ne jamais publier de justificatifs.
- Retirer une photo de la galerie retire sa référence, mais ne supprime pas automatiquement son objet public : nettoyage contrôlé des objets orphelins à prévoir après validation de la migration et confirmation des références. Les anciens clients restent compatibles avec la couverture.
- Test navigateur isolé : API simulée et écriture strictement locale. Test SQL PostgreSQL éphémère : contraintes et politiques RLS. Aucun test ne modifie les comptes ou annonces de production.

### V10 — boutiques et messagerie
- Vitrine publique simplifiée, lien partageable `?boutique=ID`, catalogue indépendant (24 articles par page), recherche et tri dans la boutique. Pas de divulgation du stock, des coûts ni des ventes de la boutique.
- Filtres individuels retirables, tri indépendant. Favoris cohérents depuis la vitrine.
- Recherche et filtre de conversations non lues **parmi les conversations chargées**, réponses rapides modifiables avant envoi. Brouillons et identifiants de relance en mémoire vive uniquement : perdus à la fermeture/recharge, effacés au changement de compte, jamais conservés sur disque.
- Le retrait d'une annonce conserve ses photos pour une éventuelle republication. Nettoyage serveur des objets orphelins encore à valider. La migration galerie V10 reste le seul changement de schéma nécessaire.
- Test isolé navigateur : API simulée. Les tests de bout en bout sur une base Supabase distincte, la restauration complète et les appareils physiques restent nécessaires avant une ouverture commerciale à grande échelle.

### V10 — lancement pilote
- Commandes avec total, filtres achats/ventes/en cours, étapes de remise et relance idempotente dans la session. Le paiement se fait hors application à la remise. Le vendeur et l'acheteur conviennent du lieu et des frais de livraison.
- Mode économie de données masque les photos dans les cartes d'annonces. La fiche de détail reste accessible.
- Migration additive: sauvegarde privée des champs de couverture et d'horodatage concernés, verrou court, contrôles et deux index publics. Aucun objet photo supprimé; surveiller les références orphelines.
- Ne pas présenter la plateforme comme un intermédiaire de paiement ni comme un service de livraison garanti. Inscription par identifiant et mot de passe, pas de SMS actif. Aucune inscription d'enfants dans un espace scolaire.
- En cas d'incident, revenir au commit de l'ancienne interface sans supprimer la colonne galerie: compatibilité V9 maintenue. Les sauvegardes complètes hors projet et les tests physiques restent indispensables avant mise à l'échelle.

**Compatibilité de lancement :** détection en lecture seule de la colonne facultative de galerie. Si elle est absente, le catalogue, les boutiques et les commandes fonctionnent sans migration, avec une seule photo lors de la publication. Les brouillons à plusieurs photos sont conservés sans envoi jusqu'à activation. Aucun changement de la base réelle n'est nécessaire pour ce pilote.

## V11 — présentation du marché
- Catalogue sans cadres, visuels carrés conservant les photos d’origine, prix en gras, survol avec aperçu de l’action « Voir l’annonce ».
- Bannière compacte, catégories et navigation adaptées aux petits écrans. Animation neutralisée sur demande de mouvement réduit.
- Aucun changement de schéma, aucun ajout d’annonces fictives, aucune modification des comptes ou de leurs données.
- Version des assets et cache PWA mis à jour. Les tests isolés ne remplacent pas une validation physique sur les téléphones ni les tests d’intégration de la base.


## V12 — marché A+B et publication simplifiée

- Nom demandé à l’inscription et conservé dans les métadonnées Auth modifiables par l’utilisateur (jamais utilisées pour les autorisations ou les badges).
- Téléphone et ville à renseigner une seule fois dans « Mon profil public », ou lors de la première publication ; consentement de publication explicite à chaque annonce.
- Anciens comptes : les données de contact restent inchangées tant que leur propriétaire ne complète pas son profil. Les annonces existantes conservent leurs coordonnées lors de l’édition.
- Publication directe depuis le bouton Publier ; activités de formation accessibles dans leur espace. Photos, titre, prix, catégorie et description ; détails supplémentaires repliés.
- Aucun SMS ni paiement ; code de secours conservé en une seule étape car il reste l’unique solution de récupération.
- Accueil sans bannière publicitaire : recherche unique, catégories illustrées aux couleurs douces, alimentation en tête et photos de produits de format 4:5 sans recadrage.
- Studio des trois designs : madina-design-preview.html, comparaison fictive séparée du catalogue.

## V13 — vitrine premium et mosaïque

- Accueil crème, cartes blanches arrondies, prix lisibles, intitulés au premier plan ; aucune image de démonstration injectée dans le catalogue.
- Mosaïque responsive : alternance portrait et paysage, photos originales contenues sans recadrage, grille déposée dans l’ordre des résultats. En cas de navigateur sans observateurs ou d’un catalogue chargé très long, grille CSS classique.
- Le navigateur réajuste la grille au redimensionnement et au changement des cartes ; aucune nouvelle requête ni dépendance. Favoris, filtres, boutiques et parcours V12 restent inchangés.
- Actualisation du cache PWA ; aucune migration Supabase. L’installation existante et les données locales sont conservées. La galerie multi-photo reste soumise à l’activation facultative de la migration V10.

## V14 — catalogue élégant et régulier

- Fond blanc, palette forêt et or, photos de couverture 4:5 entières, sans cadre ni ombre autour des cartes.
- Deux colonnes sur mobile, trois à quatre sur tablette, cinq sur ordinateur ; plus de mesure JavaScript pour la grille. Catégories compactes, titre, prix GNF, lieu et vendeur.
- Aucune migration Supabase. Aucune mention de livraison si le vendeur ne l’a pas confirmée ; les frais restent à convenir dans les commandes.
- Tests de disposition, lecture, redimensionnement, favoris et parcours existants ; cache PWA V14.

## V14.1 — Catalogue de démonstration

- Accès par « Voir la démo » ou `?demo=1`. Les huit visuels WebP illustratifs générés et les prix fictifs sont locaux, isolés des annonces, contacts, commandes et favoris réels. Aucune insertion Supabase.
- « Vrai marché » remet les filtres à zéro et charge les annonces publiques habituelles. Recherche et filtres de la démonstration s’effectuent localement.

## V14.2 — Démonstration enrichie

- 28 annonces fictives sur huit catégories et plusieurs villes guinéennes, avec 20 nouveaux visuels WebP générés. Les catégories sont mêlées par défaut pour tester la diversité du marché ; recherche locale (ville incluse), tri, filtres, locations et prestations sont disponibles. Aucun changement de données ou de schéma Supabase.
- Images optimisées, chargement différé et cache à la consultation : les visiteurs du vrai marché ne téléchargent pas les images de démonstration. Tests des 28 visuels et filtres sur trois largeurs mobiles.

## V15 — Navigation mobile et cohérence

- Barre mobile flottante et compacte : Accueil, Favoris, Publier, Messages, Profil. Recherche unique en haut du marché, accès Boutiques sans compte, barre distincte pour la gestion privée.
- Badge de conversations non lues basé sur le compte connecté et les conversations chargées (signal + si la liste est partielle), réactualisé à intervalle modéré seulement lorsqu’une page publique est visible et connectée. Aucun message conservé sur disque.
- Mise à jour du cœur ciblée sans reconstruire toute la grille, rafraîchissement DOM évité si le catalogue est identique, invalidation des requêtes obsolètes, prise en compte du clavier virtuel, zones sûres et préférence de mouvement réduit.
- Pas de migration Supabase. Tests de navigation, alignement, accès public/privé, non-régression des annonces, messages, commandes, gestion, reçus et catalogue de démonstration.

## V16 — Photos, vitrines partageables et livraison

- Galerie de 1 à 8 photos, capture native de l’appareil photo sur mobiles compatibles, compression JPEG et choix de couverture. Les anciennes photos sont conservées. Les annonces restent utilisables si la galerie historique n’est pas encore migrée.
- Lien public de chaque boutique visible, copiable et partageable par WhatsApp et le partage système. Les nouveaux produits sont associés par défaut à la boutique visible (case à décocher pour une annonce personnelle).
- Le vendeur indique le mode de remise. Les services de livraison disposent d’un annuaire public filtrable par ville. Une commande doit être acceptée avant de choisir un livreur indépendant ; le livreur accepte ou refuse la demande. Le suivi est déclaré par les participants, sans GPS ni paiement intégré. Les frais et coordonnées de remise sont convenus en privé ; aucun envoi WhatsApp automatique.
- Migrations additives : `backend/migration_v16_gallery.sql`, puis `backend/migration_v16_delivery.sql`. Les demandes de livraison sont protégées par RLS ; la galerie contrôle la propriété et le format des chemins.
- QA réelle Supabase sur comptes et données fictifs : inscription, vitrine ouverte, deux photos, commande, choix du livreur, transitions et contrôle d’accès négatif. Annonces de test archivées, vitrine masquée et photos retirées.
- Charge locale isolée, PostgreSQL 17 : 100 000 annonces dont 87 097 publiques, 1 000 boutiques, 2 940 lectures sous RLS, aucune erreur ; p95 de 18,59 ms pour 30 clients concurrents sur cette machine. Reproduction : `cd tests/load && npm ci && npm test`. Ce test SQL local n’est pas une garantie de capacité Supabase gratuite ou de latence mobile.

## V17 — Intégrité de la livraison, sécurité et partage WhatsApp

- Une commande avec livraison active ne peut plus être annulée directement ni déclarée reçue avant que le livreur ait déclaré la remise. Les parties doivent d'abord régler ou annuler la demande de livraison. Les commandes sans livreur conservent leur parcours. Le retrait uniquement est validé par le serveur.
- Les changements simultanés d'une commande et de sa livraison sont sérialisés par verrou transactionnel. Le serveur fixe les acteurs et le prestataire. L'historique horodaté est alimenté par un trigger privé, consultable uniquement par les parties ; aucun client ne peut ajouter, modifier ou supprimer les événements. L'état des anciennes livraisons est repris comme un instantané, sans inventer des événements.
- Partage WhatsApp distinct du contact vendeur, accessible depuis la vitrine publique ou le compte, sans envoi automatique. Le lien canonique ne contient ni jeton de session ni filtre ou paramètre de démonstration ; une boutique masquée reste inaccessible depuis ce lien. La prévisualisation sociale reste générique sur l'hébergement statique.
- Migration additive `backend/migration_v17_delivery_integrity.sql`, à appliquer après V16. Le contrôle `tests/qa-db-delivery.sql` ne s'exécute que sur une base de test et annule les données synthétiques ; le workflow de QA instancie maintenant les mêmes migrations que la production. Le test de charge local utilise le schéma V17.

### Préparer NimbaGo (non activé)

Le contrat interne repose sur `cg_delivery_requests.id` (identifiant d'idempotence), `order_id`, `provider_code` (actuellement exclusivement `independent`), la machine d'états et `cg_delivery_events`. Ne pas confondre une remise déclarée avec une preuve de réception, un paiement ou une position GPS.

Pour l'intégration future : ajouter NimbaGo uniquement via une migration et un adaptateur serveur authentifié, sans clé privée dans la PWA. Introduire une table de correspondance privée des identifiants externes et une boîte d'envoi transactionnelle, des webhooks signés avec contrôle anti-rejeu et idempotence, une politique d'accès limitée au prestataire réellement affecté ; transférer les coordonnées strictement nécessaires seulement après consentement et acceptation du service. Conserver les livreurs indépendants. Les tarifs, le suivi GPS, les paiements et un tableau de dispatch NimbaGo ne sont pas encore implémentés. Ne pas élargir les permissions client pour connecter le prestataire.
