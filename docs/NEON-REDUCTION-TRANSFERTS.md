# Réduction des transferts de la base — première correction

## Gaspillage confirmé dans le code

`GET /api/backup/history` sélectionnait `backup_history.backup_data` intégralement sous l'alias `hasData`, puis le convertissait en booléen en JavaScript. Le commentaire « sans contenu JSON » était faux pour le trajet PostgreSQL → application. La réponse HTTP petite ne permettait pas de voir ce trafic.

Correction : `coalesce(octet_length(backup_data), 0) > 0` évalué dans PostgreSQL ; seuls le booléen et les métadonnées sortent pour la liste. Le téléchargement explicite continue de lire le fichier complet. Limite de liste bornée à 1–100, défaut 50 et valeur invalide 50.

Aucune suppression de sauvegarde, migration SQL, désactivation du Cron, changement de permissions ou réduction de rétention. Pas de cache d'authentification ou de données confidentielles partagé entre comptes.

## Ordre de grandeur illustratif, pas une mesure Neon

Avec 20 sauvegardes de 8,85 Mo, une ouverture de la liste pouvait transférer environ 177 Mo de contenu JSON depuis la base ; 28 ouvertures représenteraient environ 4,96 Go, hors autres usages/protocole. Les sauvegardes réelles ont des tailles variables. Cet exemple montre le risque, mais ne prouve pas l'origine des 4,9 Go déclarés par l'utilisateur.

Le correctif élimine le JSON de CE parcours, pas tous les transferts de l'application. Il ne remet pas à zéro le quota déjà consommé et ne garantit pas de rester sous 5 Go mensuels.

## Vérifications exécutées

TypeScript et ESLint : réussis. Suite complète : **493 tests réussis sur 70 fichiers**. Build Next.js : réussi.

Six nouveaux cas : projection SQL booléenne sans contenu JSON ; limites excessive/invalide/nulle/négative ; refus d'accès sans requête aux sauvegardes pour un compte non autorisé. Tests de téléchargement/sauvegarde existants réexécutés dans la suite globale. Aucun téléchargement ou test sur base de production effectué.

## Étapes suivantes, sans abonnement supplémentaire

1. Confirmer que le déploiement contenant ce correctif est celui réellement utilisé, notamment en production. Un push sur la branche de session ne constitue pas une promotion en production.
2. Relever le compteur de transfert Neon après déploiement puis quotidiennement à usage comparable ; consulter les requêtes les plus coûteuses si les outils de l'hébergeur le permettent. Le connecteur Neon n'est pas disponible dans cette session, donc aucun compteur hébergeur n'est lu automatiquement.
3. Mesurer la pagination et les colonnes des listes commandes, archives, clients et bibliothèques. Projeter seulement les champs affichés, agréger/comptabiliser en SQL, charger les détails à la demande, sans casser les filtres/export ni le périmètre agence.
4. Suspendre les sondages de notifications/présence et de statut lorsque l'onglet est caché, puis recharger au retour ; coordonner les multiples onglets sans diminuer la sécurité ni l'exactitude des présences. À implémenter et tester séparément.
5. Mettre en cache les référentiels peu changeants avec invalidation et cloisonnement corrects ; ne jamais mettre en cache globalement des commandes privées ou supprimer la revalidation des droits.
6. Les exports complets, la collecte d'une sauvegarde quotidienne et son téléchargement consomment légitimement du trafic. Éviter les copies et téléchargements complets répétés inutiles, mais conserver la protection des données et une copie extérieure.

Ne pas compter sur gzip entre Vercel et le navigateur pour corriger un SELECT volumineux entre Neon et Vercel. Ne pas migrer de service ni souscrire à une offre payante sans accord explicite.
