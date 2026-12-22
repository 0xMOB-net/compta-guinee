# Compta Guinée + Madina Marché — pilote V4.1

Une PWA en français et francs guinéens avec deux espaces séparés :
- **Madina Marché** : annonces de particuliers, articles de grossistes, boutiques publiques, biens à vendre ou louer et services. Filtres, favoris, photos compressées, WhatsApp, appel, partage URL, signalements.
- **Gestion privée** : catalogue, stock, cartons, ventes, crédits, caisse, bilan, locations et loyers. Les données V3 sont conservées sur l'appareil (même clé de stockage). Publication manuelle : seules les informations explicitement confirmées deviennent publiques.
- Connexion par identifiant choisi et mot de passe (12 caractères minimum), code de récupération unique, sans SMS payant. Le numéro affiché est déclaré par le vendeur et n'est pas vérifié. Conservez le code. L'application n'envoie pas de SMS ni d'email.
- Comptabilité et loyers hors ligne, marché en ligne. Sauvegarde JSON et copie en ligne manuelle et isolée par compte. Pas de synchronisation automatique ou de multi-utilisateurs. Les données locales restent sur l'appareil, même après déconnexion du marché.
- Pour toute transaction, contacter le vendeur et vérifier le bien ; aucun paiement en ligne, livraison ou séquestre n'est implémenté.
- Les annonces et leurs photos sont publiques ; ne publiez ni pièces d'identité ni données privées. Les signalements sont enregistrés pour modération dans Supabase (pas de tableau de modération utilisateur pour le pilote).

## Hébergement
Branche main, racine GitHub Pages pour le prototype de test gratuit. Pour exploitation commerciale/abonnements, utiliser un hébergement adapté.
Supabase dédié : schéma dans schema.sql ; fonction de création/récupération du compte register.ts (déployée comme cg-register). config.js contient uniquement l'URL et la clé publishable. Ne jamais placer de clé secrète ou service_role dans le frontend.
La fonction de compte possède des quotas globaux et par identifiant/IP. Les limites gratuites, stockage et abus doivent être surveillés avant une ouverture à grande échelle. Les photos publiques peuvent rester accessibles via leur URL tant qu'elles sont stockées.
RLS et droits explicites sur les tables, données secrètes CG credentials/limits accessibles uniquement au serveur ; pas de politique client par conception.

## Tests
Migration complémentaire : hardening-v4.1.sql (droits d’écriture réservés aux comptes créés par cg-register).
Le contrôle mobile utilise qa-mobile.py et GitHub Actions (appareil Android et iPhone simulés). Compte de test fictif, aucun vrai client, aucune transaction. Nettoyage du compte de test dans Supabase après l’exécution.
`node check-model.cjs` (modèle V3 et V4).
Sur téléphone, ouvrir le lien HTTPS puis Installer/Sur l'écran d'accueil. Une première connexion est nécessaire.
Avant mise en production : tests d'installation Android/iOS, audit de sécurité externe, CAPTCHA/anti-abus avancé, système de modération, sauvegardes serveur, plan de révocation des sessions, vérification des contacts, conditions et politique de confidentialité, intégration paiement homologuée et webhooks vérifiés côté serveur.
