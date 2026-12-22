# Architecture — guide développeur

## Flux
- Public : Madina Marché (annonces/boutiques/favoris), publier, Mon compte. Recherche unique, filtres ville/type/catégorie. Aucun accès direct au stock depuis le menu public.
- Privé : Mon compte → Ma boutique (mode compte local ou invité). Accueil, stock, vente, rapports, autres opérations, loyers. Retour au marché via le bouton en haut.
- L'accès à la vente publique est un choix : publication manuelle depuis une annonce libre ou un article du stock. Le stock, les coûts d'achat, les crédits et les loyers ne sont jamais implicitement publiés.
- Un lien ?annonce=UUID ouvre la fiche correspondante dans le marché.

## Choix techniques
HTML/CSS/JS sans compilation ni dépendance frontend externe. Les scripts classiques sont chargés dans l'ordre index.html. Les modules hérités complètent les fonctions précédentes ; conserver cet ordre tant qu'ils ne sont pas migrés en ES modules. Les handlers data-action/data-nav utilisent la délégation d'événements. Toutes les saisies dynamiques affichées en HTML doivent passer par esc(). Le CSP interdit les scripts externes et inline.

## Persistance
Clé historique d'invité : compta-guinee.data.v1. Comptes : compta-guinee.data.v1.account.UUID. Les espaces ne sont jamais automatiquement fusionnés. Une copie des données invitées est proposée à un compte vide seulement, sur confirmation. La session du marché est conservée dans sessionStorage ou, si l’utilisateur coche « Rester connecté », dans localStorage. Elle ne chiffre pas les données locales. La récupération privée utilise cg_backups, liée à l’identifiant authentifié. sync.js compare les empreintes SHA-256 canoniques des snapshots locales et distantes et mémorise la dernière révision commune. Les écritures PATCH sont conditionnées par owner_id et version (compare-and-swap). Si les deux versions divergent, aucune fusion automatique ; une résolution explicite conserve les deux copies localement. Un deuxième appareil vide récupère automatiquement la version distante. La synchronisation est déclenchée par les opérations, online, focus, visibilitychange et un contrôle toutes les 60 s au premier plan. Aucune garantie en arrière-plan lorsque le navigateur est fermé. Le contrôle de stockage empêche un onglet périmé d’écraser une modification enregistrée ailleurs dans le même navigateur. Le plafond de la ligne est 2 Mo ; migrer vers un journal transactionnel serveur avant montée en charge.
Ne jamais envoyer les données comptables à une table publique.

## Backend
Supabase existant, pas de nouveau coût. backend/schema.sql puis backend/hardening-v4.1.sql pour installation vierge. backend/register.ts correspond à la fonction cg-register déjà déployée. Le serveur maîtrise les identifiants, les quotas et les codes de récupération. Ne pas réinitialiser une base existante. Les clés serveur restent dans les secrets de la fonction.
RLS exige le propriétaire et la marque de compte serveur pour les écritures. Les objets photos sont publics, les sauvegardes privées.

## Déploiement
GitHub Pages depuis main. Pour toute version, adapter les chemins dans index.html ET sw.js, augmenter le numéro de cache et la version des paramètres d'URL. Tester l'ancienne installation après mise à jour et l'accès hors connexion.
Pour la suite : décomposer les modules en ES modules, introduire lint/format (et TypeScript progressivement), tests navigateur systématiques, environnement de préproduction séparé, migration SQL versionnée, monitoring, modération, authentification renforcée et base comptable cloud avec contrôle d'accès. Aucun paiement ne doit être traité uniquement côté navigateur.
