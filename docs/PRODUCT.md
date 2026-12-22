# Madina Marché — design produit et critères du pilote

## Identité et parcours
Madina Marché est le produit public ; Compta Guinée est le module privé accessible depuis Mon compte → Ma boutique. Le visiteur n'a pas besoin de compte pour rechercher une annonce, voir une vitrine ou contacter le vendeur. Les vendeurs choisissent explicitement ce qu'ils publient ; les coûts d'achat, stocks réels, crédits et loyers sont privés. Ne pas transformer le marché en tableau comptable.

## Références fonctionnelles (aucune copie d'interface)
- [Leboncoin : recherche](https://assistance.leboncoin.info/hc/fr/articles/360000590925-Comment-rechercher-une-annonce) : accueil de recherche, localisation, critères contextuels.
- [Vinted : trouver des articles](https://www.vinted.fr/help/143/35-trovare-gli-articoli) : catalogue visuel, favoris, recherches.
- [Wallapop : filtres](https://ayuda.wallapop.com/hc/es-es/articles/360002048677-Usar-filtros-de-b%C3%BAsqueda) : prix, état, tri et localisation.
- [Jiji Ghana : sécurité et achats](https://jiji.com.gh/safety-tips.html) : contact direct, vérification de l'objet, éviter les acomptes et signaler.
- [Baymard : filtres mobiles](https://baymard.com/blog/ecommerce-filter-ui) : filtres contextuels, réinitialisation lisible, zones tactiles confortables.
- [web.dev : Web Vitals](https://web.dev/articles/vitals) : objectifs LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 mesurés au 75e percentile. Objectifs à mesurer en conditions réelles ; aucun score garanti.
- [DataReportal : Guinée début 2025](https://datareportal.com/reports/digital-2025-guinea) : environ 3,96 millions d'internautes estimés (26,5 % de la population), environ 14,2 millions de connexions cellulaires (SIM et connexions, pas autant de personnes). Prioriser téléphones modestes, réseau irrégulier, interface sans installation obligatoire ni compte acheteur.

## V5.1 — choix
Une seule recherche visible, titre + description avec pagination serveur. Filtres de ville, catégorie, vente/location/service ; prix, état et tri dans un formulaire distinct. Les filtres appliqués sont visibles et réinitialisables. Cartes à photos réelles, prix FG, localité, favoris. Les photos nouvelles sont compressées à 900 px au plus et 250 kB, les listes sont paginées et les images chargées à la demande. Les transactions privées fonctionnent sur le téléphone hors connexion ; synchronisation automatique au retour du réseau. Les annonces et photos exigent Internet. Les comptes ne sont pas certifiés et aucun paiement n'est traité.

## Validation sur le terrain
Tester avec au moins 10 personnes : grossistes (cartons/pièces), vendeurs de friperie, particuliers, bailleurs, acheteurs. Leur demander sans démonstration de rechercher un article, contacter un vendeur, publier une photo, enregistrer une vente et reprendre le stock après une coupure. Objectifs du pilote (pas des résultats mesurés) : recherche et contact en moins de 30 s, publication en moins de 2 min, vente simple en moins de 30 s, au moins 8/10 participants autonomes. Vérifier lisibilité en lumière du jour, Android d'entrée de gamme, Safari iPhone réel, réseau 3G/4G irrégulier, et consommation de données. Recueillir le taux de recherche sans résultat, annonces actives et contacts utiles avec instrumentation respectueuse de la vie privée ; pas de traceur tiers à ce stade.

## Suite
Avant paiements et abonnements publics : modération opérationnelle, vérification facultative puis obligatoire selon risques, conditions de publication et confidentialité, sécurité indépendante, journal comptable serveur transactionnel, sauvegardes testées, notifications avec consentement. Paiement mobile uniquement via prestataire agréé et contrôle serveur/webhooks. Ne pas multiplier les fonctionnalités avant validation terrain.

## V6 — différence utile plutôt que multiplication des menus
[Fifoow](https://www.fifoow.com/) est une référence guinéenne : annonces, boutiques, gestion commerciale (stock, clients, facturation selon la fiche publique). Ne pas présenter ces fonctions comme une exclusivité de Madina Marché. La documentation publique consultée ne permet pas de confirmer un parcours de formation avec traitement d'inscriptions et capacité ; ce n'est pas une preuve d'absence.

Madina Marché met les formations à côté des catégories du marché : session datée, programme, frais FG, nombre de places, inscription, statut et confirmation par l'organisateur. Aucune inscription anonyme ni paiement en ligne. Les données privées restent distinctes du catalogue. Voir TRAINING.md.

Différenciation à valider avec les usagers : marché de gros (cartons et pièces, devis B2B, seuils et commandes groupées pour Nimba Distribution) ; parcours immobilier relié à la gestion des loyers ; formations commerciales et professionnelles ; achat/revente et activité quotidienne avec stock hors ligne. À l'avenir : profils vérifiés, signalements traités et paiement mobile via partenaire conforme. Ne pas annoncer une fonctionnalité future comme disponible.

Pilote formation : recruter 3 formateurs à Conakry/Dubréka et 15 apprenants, demander aux formateurs de publier une vraie session en autonomie, mesurer le taux demande → confirmation → présence, le temps de traitement et les abandons. Pas de garantie de succès commercial.

## V7 — marché prioritaire et boucle commerciale
Les catégories commencent par les produits du quotidien (alimentation, mode, électronique, maison) ; la formation passe en fin de catégories et reste accessible dans le compte. La barre mobile comporte Marché, Messages, Publier, Favoris, Compte. Les boutiques sont accessibles depuis le marché.
Inspirations fonctionnelles : [Leboncoin messagerie](https://assistance.leboncoin.info/hc/fr/articles/360000030780-Acc%C3%A8s-et-utilisation-de-la-messagerie) pour les conversations liées aux annonces, [WhatsApp click-to-chat](https://faq.whatsapp.com/5913398998672934/) pour le contact direct avec texte prérempli. Interface originale, adaptée au contexte FG. Fifoow propose déjà stock et facturation : ne pas prétendre à une exclusivité. La continuité catalogue → conversation → gestion commerciale → reçu hors connexion, dans une interface légère, constitue une proposition à tester.
Objectifs mesurables : 5 acheteurs et 5 vendeurs doivent pouvoir retrouver une conversation sans aide, répondre, bloquer un échange et partager un reçu PDF en moins d'une minute. Vérifier la réactivation réseau Android et iOS, les gros paniers, les crédits et les prix/cartons.
