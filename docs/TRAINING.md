# Formations — architecture et règles du pilote

## Parcours
- Marché → Formations (visible sans connexion à un compte). Catalogue des sessions ouvertes à venir, recherche et filtres domaine/ville/format/gratuité.
- Publier → Une formation : compte obligatoire, programme, organisateur, date (heure guinéenne), lieu public, durée, tarif FG (0 pour gratuit), capacité de 1 à 500 et photo facultative.
- Sur une formation : demander une inscription via nom, téléphone guinéen et message facultatif. Consentement avant soumission.
- Mon compte → Mes formations : sessions publiées et inscriptions personnelles ; formulaire de statut accepté/refusé par le formateur ou annulation par l'apprenant ; fermeture des nouvelles demandes sans supprimer celles existantes.
- Une inscription par compte et session ; une demande annulée/refusée ne peut pas être renouvelée à ce stade. Une demande n'est pas une réservation garantie. Aucune collecte de paiement.

## Backend
Appliquer backend/training-v6.sql après le schéma principal et l'authentification existante. Migration additive, aucune modification du grand livre.
- cg_trainings : lecture publique des formations ouvertes/fermées non masquées (projection des colonnes explicite), édition par propriétaire. Écritures par identifiant de compte authentifié et métadonnée serveur cg_login.
- cg_training_enrollments : partenaire de la demande uniquement, coordonnées invisibles aux visiteurs et autres comptes. Nom et activité ne sont pas publiés. Pas d'accès client en suppression ; les administrateurs peuvent supprimer un compte sur demande selon procédure.
- cg_training_reports : insertion authentifiée, aucune lecture par les clients. La modération reste humaine ; le champ hidden est réservé à l'administration.
- cg_internal : triggers non exposés, SECURITY DEFINER avec search_path vide. Verrou parent en confirmation/édition, vérification capacité et transitions, impossibilité de confirmer sa propre demande, date/lieu/prix/format verrouillés après une demande active.
- Photos publiques compressées, préfixe du propriétaire validé. Ne jamais mettre une preuve d'identité ou une information privée dans la photo ou le programme.
- Le stockage de compte en mémoire est vidé à la déconnexion/changement de compte ; le cache PWA ne contient que le code et les icônes, et le catalogue/inscriptions exigent un accès réseau. Le grand livre privé conserve son fonctionnement et sa synchronisation V5.1.

## Limites explicites
Maximum 500 places par session ; liste des demandes paginée 50 par page ; compte affiche jusqu'aux 100 sessions récentes et 200 demandes personnelles, à paginer avant changement d'échelle. Les annonces, sessions et demandes ne sont pas synchronisées hors connexion : une erreur réseau est affichée, jamais une confirmation fictive. Ni notifications temps réel, ni formateur vérifié, ni paiement, ni certificat, ni cours vidéo hébergé. Les confirmations nécessitent d'ouvrir l'application ou d'actualiser. Les formateurs doivent informer les inscrits d'une annulation ou modification substantielle. Une inscription n'est pas un contrat de paiement ; ne pas accepter de demande d'acompte suspecte. Définir politique de conservation/suppression et modération avant diffusion massive.

## Tests
`python tests/check-html.py` : modèle, échappement, HTML et isolation des routes.
`python tests/qa-training.py` : vrai backend, trois comptes synthétiques, navigateur mobile simulé ; archive la session de test et imprime les IDs techniques à supprimer administrativement. Exécuter uniquement sur une instance de test autorisée ou pilote avec accord explicite. Paramètres QA_URL, QA_CHROMIUM.
