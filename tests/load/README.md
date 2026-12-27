# Tests de charge isolés V16

Lancer `npm ci` puis `npm test` depuis ce dossier. Le script crée une instance PostgreSQL 17 locale éphémère avec des annonces fictives. Il ne contacte jamais Supabase. Résultats de référence : 100 000 annonces, 2 940 lectures, 0 erreur SQL, p95 18,59 ms pour 30 clients concurrents sur la machine de test.
