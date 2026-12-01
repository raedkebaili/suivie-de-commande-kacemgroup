# Suppression manuelle des anciennes sauvegardes

Dans **Sauvegarde & Restauration → Historique des sauvegardes**, le Super Admin peut cocher une ou plusieurs copies puis cliquer **Supprimer la sélection**. La case d'en-tête sélectionne uniquement les copies supprimables de la page courante. La sélection est réinitialisée au changement de page. Boutons Précédentes / Plus anciennes, 20 entrées par page.

Une confirmation précise le nombre de copies et le caractère définitif. Annuler n'envoie aucune requête de suppression. Les sauvegardes automatiques et manuelles sont éligibles, ainsi que les entrées en erreur. Les entrées pending et la copie la plus récente marquée success avec un contenu non vide sont protégées. Ce critère de protection ne constitue pas une vérification de restauration du contenu.

API `DELETE /api/backup/history` : authentification et rôle superadmin côté serveur ; tableau de 1 à 100 identifiants entiers positifs et confirmation SUPPRIMER ; transaction commune à la suppression et au journal d'activité. Même verrou consultatif que le service de sauvegarde automatique, protection recalculée au moment de la suppression. Si une copie protégée/en cours est sélectionnée : 409 et aucune suppression de la sélection. Les identifiants déjà supprimés sont ignorés et le nombre réellement supprimé est retourné.

Aucune suppression automatique n'est déclenchée par ce développement. Aucune migration. Les commandes, utilisateurs, historiques métier et paramètres ne sont pas remplacés. Seules les lignes sélectionnées de backup_history et leur contenu embarqué sont supprimés ; un événement DELETE_BACKUPS est ajouté au journal. Les fichiers téléchargés ou copiés dans un dossier local ne sont pas effacés.

La liste continue de calculer hasData et la protection en SQL, sans rapatrier les JSON de sauvegarde. Supprimer des copies réduit leur stockage logique et le volume de futurs téléchargements possibles ; cela ne rembourse pas le transfert Neon déjà consommé et ne garantit pas une réduction proportionnelle de l'espace disque physique PostgreSQL.

## Vérifications exécutées

TypeScript, ESLint et build Next.js réussis. **512 tests réussis sur 73 fichiers**. Tests ajoutés : accès, validation/confirmation, succès avec journal, dernière copie protégée, copie en cours, sélection déjà supprimée, échec de transaction simulé ; interface : sélection excluant les copies protégées/pending, annulation, confirmation, IDs envoyés et pagination. Les tests de transaction utilisent un mock, pas une certification de concurrence sur PostgreSQL de production. Aucune sauvegarde réelle n'a été supprimée pour les tests.

## Recette

1. Ouvrir l'historique avec un compte Super Admin ; vérifier la mention Dernière copie protégée et sa case désactivée.
2. Choisir une vieille copie dont on accepte réellement de perdre le contenu serveur. La télécharger d'abord si elle doit être conservée ailleurs.
3. Cliquer Supprimer la sélection puis Annuler : la copie reste présente.
4. Recommencer et confirmer : message avec nombre supprimé, liste et compteurs rechargés.
5. Utiliser Plus anciennes pour accéder aux copies non présentes dans les vingt premières entrées.
