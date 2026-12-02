# Audit des transferts Neon — code et priorités

## Portée et limites

Audit statique des parcours sauvegardes, commandes, archives, notifications, présence, session, recherche, clients, suivi de production/expédition et synthèses. Le dépôt contient 156 occurrences de `select()` sans projection dans les API lors de cet audit : c'est un indicateur de surface à examiner, pas 156 bugs ou une mesure de trafic.

Aucun compteur Neon, plan d'exécution réel ou statistique pg_stat_statements n'est accessible dans cette session. Les conclusions ci-dessous distinguent mécanismes observés et estimation. Ni le panneau Network du navigateur ni la petite taille d'une réponse HTTP ne mesurent le volume PostgreSQL → Vercel. Aucune garantie de rester sous 5 Go sans mesure de l'utilisation réelle.

## Carte des risques constatés

| Priorité | Parcours | Mécanisme confirmé | État |
|---|---|---|---|
| Critique | Historique des sauvegardes | Ancien hasData sélectionnait tous les JSON complets | Corrigé 85d7e90 : booléen SQL |
| Haute | Sauvegardes | JSON complets stockés et relus depuis Neon | Nouvelles copies sur Drive depuis 66fa7b5 ; collecte complète toujours nécessaire ; anciens JSON non migrés |
| Haute | Commandes Live | Toutes les 10 s : portefeuille complet avec articles/composants/planning | Pause hors écran et exclusion du chevauchement du poller dans ce lot ; fréquence au premier plan inchangée |
| Haute | Archives | L'interface demande all=1 ; recherche/état filtrés en JavaScript après lecture de toute la feuille | Lecture intégrale des cellules encore présente par compatibilité ; annotations désormais limitées au résultat |
| Moyenne | Planning production | Lecture périodique toutes les 30 s même quand le navigateur était caché | Poller visible/non concurrent dans ce lot |
| Moyenne | Journal Watchdog | Jusqu'à 300 événements complets toutes les 15 s | Pause hors écran/non-chevauchement dans ce lot ; lecture répétée en premier plan encore présente |
| Moyenne | Commandes filtrées usine/télégestion/étude | IDs correspondants lus depuis PostgreSQL puis renvoyés dans un IN | Remplacé par sous-requêtes SQL dans ce lot |
| Moyenne | Session | Paramètre d'inactivité relu toutes les minutes même onglet caché | Pause hors écran/reprise immédiate ; sécurité serveur et expiration d'inactivité inchangées |
| Moyenne | Clients | Référentiel complet à chaque GET, sans pagination | À modifier avec tous les consommateurs, pas de limite arbitraire ajoutée |
| Moyenne | Synthèses matières/regroupements | Reconnaissance et agrégation côté application, catalogues et composants relus | À mesurer ; refonte/calcul SQL ou cache invalidé à étudier |
| Basse à moyenne | Présence, colonnes, bilans | Plusieurs pollers, généralement déjà protégés par visibilityState | Coordination multi-onglets et revalidation à étudier, sans altérer la présence |
| Basse par requête, répétitive | Authentification | Compte actif/rôle/agences revalidés côté base | Conserver : pas de cache qui retarde une révocation |

## Changements de ce lot

1. `OrdersView`, `PlanningProductionView`, `WatchdogView` : poller commun, pause quand `document.visibilityState=hidden`, reprise immédiate au retour, pas de chevauchement des requêtes de CE poller. L'option immediate=false conserve leur chargement initial existant sans requête initiale en double.
2. `auth-context` : même contrôle pour la lecture du paramètre d'inactivité, pas pour l'expiration elle-même. Aucun allongement du délai d'expiration, aucune suppression d'authentification.
3. `api/orders` : sous-requêtes SQL pour usine, télégestion et étude. Les périmètres agences et filtres existants s'appliquent toujours à la commande finale. Pas d'IDs intermédiaires rapatriés dans ces trois cas, y compris les correspondances vides.
4. `api/archive/rows` : couleurs et modifications lues après filtrage/pagination, seulement pour les IDs effectivement renvoyés. Résultat d'affichage, priorités d'état, édition et all=1 inchangés. Aucun transfert des annotations si le résultat est vide.

**Important :** une action manuelle et un poller peuvent encore se chevaucher ; le verrou du poller n'est pas un système global de déduplication. Les requêtes déjà parties ne sont pas annulées quand l'onglet devient caché. Le mode Live visible peut toujours être coûteux.

## Ordres de grandeur pour décider, pas des gains mesurés

- Live toutes les 10 s : 360 chargements/heure/onglet. Si le contenu réellement lu depuis Neon était de 250 Ko par chargement, cela ferait environ 90 Mo/heure et 720 Mo sur 8 h. 250 Ko est une hypothèse, pas une mesure de cette base.
- Journal toutes les 15 s : 240 lectures/heure. Pause hors écran : supprime les déclenchements de ce poller pendant les périodes cachées, pas son trafic visible.
- Une feuille de N lignes lue pour un résultat de n lignes conserve encore N cellules lues ; restreindre les seules annotations ne donne PAS une réduction N/n du transfert total.
- Un index améliore temps CPU/I/O, mais ne réduit pas nécessairement les octets renvoyés si le même SELECT renvoie les mêmes lignes. gzip HTTP ne répare pas un SELECT volumineux.

## Feuille de route à plus fort impact restant

1. **Mesurer sur la bonne version** : identifier le commit réellement utilisé sur le domaine de production. Relever le total Neon chaque jour à horaire fixe et le nombre d'utilisateurs actifs. Conserver une capture de référence ; ne pas lancer des exports complets répétés comme test de performance.
2. **Commandes** : concevoir une vue liste légère avec résumé SQL et détails articles/composants à la demande ; conserver un endpoint d'export complet et les groupes/filtres métier. Cela exige une modification coordonnée du client, pas une simple limite serveur qui masquerait des commandes.
3. **Archives** : pagination/recherche/états SQL ou recherche incrémentale, avec tests de parité des cellules JSON historiques malformées, du zéro français et des priorités manuel/fichier/auto. L'interface actuelle veut toute la feuille pour son affichage : ne pas modifier silencieusement ce contrat.
4. **Journal et notifications** : delta par curseur (ID/date), compteur SQL séparé, limites validées ; reconstruire l'historique complet à la demande. Aucun événement perdu/dupliqué à la reconnexion.
5. **Référentiels** : cache par version et invalidation après écriture. Les données dépendantes d'une agence doivent avoir une clé de périmètre ; ne jamais partager une réponse privée via un cache public/CDN.
6. **Multi-onglets** : coordination BroadcastChannel avec expiration/élection du leader et repli. Ne pas confondre page cachée et compte déconnecté ; préserver les délais de présence.
7. **Anciens backups** : transfert explicite fichier par fichier sur Drive avec vérification avant effacement de l'ancien JSON, sans l'embarquer dans les listes. Hors de ce lot ; requiert accès à la base et recette.

## Vérifications

TypeScript, ESLint et build Next.js réussis. **517 tests réussis sur 74 fichiers**, suite complète incluant filtres de workflow, exports archives intégraux au-delà de 500 lignes, édition/couleurs, sauvegardes et autorisations existantes. Nouveau test de non-duplication du chargement initial pour le poller. Aucun benchmark sur Neon réel, test d'intégrité de production ou montant d'économie revendiqué. Aucune migration, suppression de données, désactivation des sauvegardes ou offre payante ajoutée.

## Lot suivant — référentiels de Commandes

Constat supplémentaire : l'effet qui chargeait clients, matières, catégories, agences, usines et recouvrement dépendait de fetchOrders. Un changement de filtre/date recréait cette fonction et relançait les six lectures, bien que ces référentiels ne dépendent pas du filtre. Autre doublon : /api/production-planning/active était appelé dans fetchOrders, puis encore via un effet dépendant de dataVersion.

Correction : séparation de l'effet commandes et de l'effet référentiels ; ces derniers sont chargés au montage, au changement de compte/rôle ou lors d'un clic explicite sur Actualiser. Les changements de filtres et le mode Live ne rechargent pas les six référentiels. Chaque lecture utilise AbortSignal et ne peut pas appliquer une réponse après démontage/changement de compte. Une erreur sur un référentiel n'efface pas les autres. Pas de cache global ni partage entre utilisateurs.

Le bouton Actualiser relit commandes ET référentiels pour prendre en compte les modifications effectuées sur un autre poste. Les référentiels ne sont pas synchronisés en temps réel : une modification externe exige ce bouton ou un remontage de l'écran. Le planning actif est lu une seule fois par chargement réussi des commandes ; dataVersion est conservé pour les regroupements métier.

Gain structurel : six requêtes de référentiels évitées par changement de filtre, et une requête de planning actif évitée par chargement réussi des commandes. Les volumes réels dépendent de la taille des référentiels ; aucun nombre de Mo économisés n'est affirmé. Cette correction ne constitue pas encore une liste de commandes légère à détails différés.

Vérifications de ce lot : TypeScript, ESLint, build Next.js réussis ; **520 tests sur 75 fichiers réussis**. Trois nouveaux tests du chargeur : une lecture par endpoint, aucune application après annulation, succès indépendants en cas d'erreur partielle. Aucune migration, suppression ou modification de sauvegarde.
