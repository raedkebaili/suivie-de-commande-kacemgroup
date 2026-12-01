# Tableau de bord et copies de sauvegarde

## Modifications

- Retrait de la section « Délais et taux de retard — production / expédition » du tableau de bord. Les autres fonctions de dates/retards existantes ne sont pas supprimées. Aucun retour de DPM.
- Titre et périmètre explicites, bloc « À traiter maintenant » : reste à produire, produit non livré plafonné au besoin, reste à livrer.
- Calculs SQL par article, hors commandes annulées, avec le même périmètre agence serveur que les commandes du tableau de bord. Une surproduction/surlivraison d'un article ne compense pas un autre article.
- Ces quantités incluent prévisions et sur stock : elles décrivent le portefeuille, pas une autorisation de fabrication, une disponibilité qualité ou un planning.
- Volumes historiques cumulés conservés, avec mention que les annulations restent incluses dans ces anciens totaux.
- Série mensuelle : les six derniers mois ayant une activité, dans l'ordre chronologique (la requête précédente sélectionnait les six plus anciens mois).

## Sauvegardes : cause et correction

Le message cité est généré par le bouton de choix de dossier local, pas par le Cron HTTP. Le navigateur peut refuser le sélecteur s'il est appelé après une opération IndexedDB asynchrone : le clic n'a alors plus d'activation utilisateur valide. Le sélecteur est maintenant appelé immédiatement au clic.

La restauration facultative du dossier mémorisé ne bloque plus le démarrage du planificateur navigateur, même si IndexedDB ne répond pas ou si les permissions ont expiré. Le refus local n'est plus présenté comme une erreur générale des sauvegardes, mais comme une information distincte.

Le Cron serveur n'exige ni navigateur ouvert, ni dossier local. Il reste authentifié par CRON_SECRET et sa planification existante est inchangée : 21:00 UTC quotidiennement, en production Vercel. Aucun secret, réglage Vercel, horaire ni donnée de la base n'a été modifié par ce lot. Un navigateur ne peut pas fournir au Cron l'accès à un dossier de l'ordinateur : une copie locale automatique exige toujours un navigateur ouvert et une permission valide.

## Vérifications effectuées

TypeScript, ESLint et build Next.js : réussis. Suite complète : **487 tests sur 69 fichiers réussis**.

Nouveaux tests : section des retards absente et cartes de charge présentes ; sélecteur appelé avant IndexedDB ; annulation sans exception ; stockage local bloqué ne bloquant pas la minuterie ; route Cron refusant les appels non authentifiés, exécutant le service sans navigateur, retournant 500 en cas d'échec serveur.

Il s'agit de tests automatisés locaux, pas d'une preuve d'exécution Cron sur la base de production. Aucun succès de sauvegarde réelle n'est revendiqué.

## Recette utilisateur

1. Tableau de bord : vérifier que la section des taux de retard a disparu et que les trois quantités opérationnelles sont présentes. Comparer une commande partiellement produite/livrée ; les annulées n'entrent pas dans ce bloc.
2. Sauvegarde & Restauration : activer et enregistrer la sauvegarde automatique. Le dossier local est facultatif.
3. Cliquer « Tester maintenant ». Vérifier une entrée réussie et téléchargeable dans l'historique. Ce test crée une vraie sauvegarde serveur et ne teste pas le déclenchement planifié Vercel.
4. Pour une copie sur ordinateur, ouvrir directement l'application dans Chrome/Edge, hors iframe/aperçu intégré, puis choisir le dossier. Une annulation ne doit pas désactiver la sauvegarde serveur.
5. Pour le Cron : contrôler après l'heure prévue « Dernier appel Cron », « Dernière réussite » et l'historique sur le déploiement de production. Si aucun appel n'est reçu, inspecter la configuration Cron/CRON_SECRET et les journaux Vercel. Une erreur de base ou d'authentification doit être diagnostiquée séparément, sans demander un dossier local.
