# Contrôle qualité V10
- `node tests/check-model.cjs` : modèle de gestion et tests de régression.
- `python tests/check-html.py` : HTML rendu.
- `python -m pip install playwright==1.56.0`, `python -m playwright install --with-deps chromium`, puis `python tests/qa-isolated.py` : navigateur local, 10 000 objets fictifs en mémoire, toutes les requêtes distantes interceptées, aucune écriture réelle.
- Les tests d'intégration qa-mobile.py, qa-chat.py et qa-training.py sont réservés à une base de test séparée. Configurez src/config.js et la CSP avec URL et clé publique de CETTE instance. Définissez MADINA_QA_SUPABASE_URL, MADINA_QA_SITE_URL et MADINA_QA_ALLOW_MUTATIONS=1. Les scripts refusent le projet de production connu. Ne lancez pas ces tests sur les clients réels.
- Le test de navigateur simulé ne valide pas les permissions PostgreSQL : les scripts d'intégration restent indispensables, ainsi que les tests iOS et Android physiques.
