# Architecture — guide développeur

## Parcours
- Public : annonces, boutiques, favoris, publier et Mon compte.
- Privé : Mon compte → Ma boutique, stock, caisse, ventes, bilans et logements. Retour via le bouton Marché.
- Publication manuelle uniquement ; jamais de publication implicite du stock ou des écritures comptables.

## Frontend
HTML/CSS/JS sans compilation ni dépendance externe. Le point d’entrée index.html définit l’ordre des scripts classiques dans src/. Les modules complètent les fonctions précédentes ; conserver cet ordre tant qu’ils ne sont pas migrés en ES modules. Les handlers data-action et data-nav utilisent la délégation. Échapper les saisies dynamiques avec esc(). Le CSP interdit les scripts externes et inline.

## Persistance
Le mode invité conserve compta-guinee.data.v1. Les comptes ont une clé locale distincte compta-guinee.data.v1.account.UUID. Une reprise explicite des anciennes données est possible dans un compte vide. La session du marché est dans sessionStorage ; la comptabilité locale n'est pas chiffrée, ni synchronisée automatiquement. Une sauvegarde cloud privée volontaire est liée au compte.

## Backend
Supabase dédié. Les fichiers backend/ documentent le schéma et les migrations, ainsi que la fonction de compte déjà déployée. RLS et autorisation propriétaire, marque de compte serveur pour les écritures. Ne jamais publier les clés secrètes et ne jamais réinitialiser la base pilote.

## Déploiement et développement
GitHub Pages depuis main. Pour chaque évolution, adapter les chemins dans index.html ET sw.js et augmenter le cache versionné. Vérifier la mise à jour des anciennes installations et le hors ligne. Exécuter node tests/check-model.cjs puis python tests/check-html.py. GitHub Actions teste Chromium et WebKit simulés.

## Suite avant exploitation commerciale
ES modules et lint/format, environnement de préproduction, audit indépendant, monitoring sécurisé, modération, sauvegardes, vérification des contacts, confidentialité, gestion cloud de l'accès comptable et intégration serveur des paiements. Aucun paiement ne doit être traité uniquement dans le navigateur.
