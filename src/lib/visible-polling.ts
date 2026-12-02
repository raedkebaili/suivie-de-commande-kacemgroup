/** Polling de lecture uniquement : pause en arrière-plan, reprise immédiate,
 * pas de requêtes concurrentes pour ce poller, nettoyage au démontage.
 * Ne remplace ni l'authentification serveur ni un Cron de sauvegarde.
 */
export function startVisiblePolling(task:()=>Promise<unknown>,intervalMs:number,immediate=true){
 let stopped=false;
 let running=false;
 const refresh=async()=>{
  if(stopped||running||document.visibilityState==='hidden')return;
  running=true;
  try{await task();}catch{ /* Le consommateur affiche ses propres erreurs. */ }
  finally{running=false;}
 };
 if(immediate)void refresh();
 const timer=window.setInterval(()=>{void refresh();},intervalMs);
 const resume=()=>{void refresh();};
 document.addEventListener('visibilitychange',resume);
 return ()=>{stopped=true;window.clearInterval(timer);document.removeEventListener('visibilitychange',resume);};
}
