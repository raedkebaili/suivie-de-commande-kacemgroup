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

## Deuxième lot — requêtes périodiques

- Notifications du tableau principal : aucune requête périodique quand l'onglet est masqué ; reprise immédiate au retour ; pas de chevauchement entre requêtes du même poller ; nettoyage de la minuterie et du listener au démontage. Les actions explicites de consultation restent disponibles. Une requête déjà lancée n'est pas annulée.
- Sauvegarde navigateur : pause des vérifications en arrière-plan, reprise au retour. Si GET /api/backup/auto indique schedule.due=false, aucun POST de déclenchement inutile. Si l'échéance est due ou si un ancien serveur ne fournit pas ce champ, la décision finale reste côté serveur. Une copie locale du dernier fichier peut toujours être récupérée selon les règles existantes.
- Statut des sauvegardes : calcul des deux compteurs directement en SQL au lieu de transférer tous les identifiants/types de l'historique à chaque vérification.
- Cron serveur, horaires, sauvegarde forcée admin, fréquence des notifications en premier plan et contrôles d'accès inchangés. Pas de migration, suppression ou cache d'authentification.
- Tests ajoutés : pause/reprise/nettoyage ; requête lente et reprise après échec ; aucune vérification de sauvegarde cachée ; pas de POST si échéance couverte ; POST conservé si échéance due.

Ces changements réduisent les requêtes et les réponses inutiles mais ne garantissent pas un volume mensuel précis. Le compteur Neon doit être comparé après déploiement sur la version utilisée. Les onglets multiples visibles restent des pollers indépendants ; leur coordination est une optimisation ultérieure.

## Troisième lot — nouvelles sauvegardes sur Drive

Les nouvelles sauvegardes manuelles et automatiques sont téléversées via la connexion OAuth Google Drive existante de l'application. Le transfert doit retourner une taille et une empreinte MD5 identiques aux octets envoyés avant l'enregistrement d'une réussite. Neon conserve seulement les métadonnées et une référence `gdrive-backup:<id>` dans le champ filepath existant, backup_data reste NULL. Aucun nouveau schéma ni migration.

Les fichiers sont placés dans un dossier **ORDERTRACK PRIVATE BACKUPS**, créé hors de la racine des documents partagés de l'application, sans permissions publiques ajoutées. Ils sont marqués par appProperties et exclus de la recherche globale Stockage. Les téléchargements exigent toujours Super Admin via l'API backup ; ils vérifient la marque et l'empreinte SHA-256. Le compte Google connecté et ses éventuels administrateurs restent capables d'accéder aux fichiers : utiliser un compte de confiance et ne pas partager ce dossier.

**Prérequis :** connecter le Google Drive de stockage dans l'application. Ce n'est pas le connecteur Drive d'Arena. Si Drive est indisponible, plein ou déconnecté, la nouvelle sauvegarde échoue explicitement ; aucun repli silencieux au stockage JSON en base et aucune ancienne sauvegarde n'est purgée en cas d'échec d'upload. Ne pas considérer ce changement comme une preuve de sauvegarde réelle tant qu'un test et une restauration sur copie ne sont pas réalisés.

Compatibilité : les sauvegardes déjà en base restent téléchargeables. Elles ne sont ni déplacées ni effacées automatiquement. Une migration de l'existant devra être explicite, vérifiée fichier par fichier, avant toute suppression des anciens JSON.

**Rétention et suppression :** la limite automatique et la suppression manuelle gèrent les entrées de l'historique ; les fichiers Drive ne sont PAS supprimés automatiquement. Ils doivent être gérés dans Drive, afin d'éviter qu'un échec de transaction supprime une copie externe. Une opération Drive peut réussir avant qu'une transaction PostgreSQL échoue ou soit retentée : des fichiers sans référence ou des doublons peuvent donc rester dans le dossier privé. Cette limite est préférée à une suppression risquée ; surveiller le quota Drive. L'historique protège la dernière référence réussie, mais seul le téléchargement vérifié confirme que le fichier externe existe encore.

La collecte d'une sauvegarde complète lit toujours les données métier depuis Neon. Cette modification économise surtout le stockage JSON en base et ses relectures ; elle ne supprime pas le trafic minimal nécessaire à la collecte. Les téléchargements depuis Drive passent encore par Vercel et consomment ses quotas. Aucun service payant ajouté, mais aucune garantie de volume gratuit illimité.
