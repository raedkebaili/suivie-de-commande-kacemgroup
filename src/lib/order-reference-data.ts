import { apiFetch } from './api';
import type { Agency, Client, Material, MaterialCategory, ClientRecouvrementAssignment } from './types';
/** Référentiels de l'écran Commandes, indépendants des filtres du portefeuille.
 * Pas de cache global : chaque lecture conserve l'authentification serveur.
 * Chaque réponse réussie est appliquée même si un autre référentiel échoue.
 */
export async function loadOrderReferences(signal:AbortSignal,apply:{
 agencies:(rows:Agency[])=>void;clients:(rows:Client[])=>void;
 categories:(rows:MaterialCategory[])=>void;materials:(rows:Material[])=>void;
 recouvrement:(rows:ClientRecouvrementAssignment[])=>void;
 factories:(rows:{id:number;code:string;name:string;active:boolean}[])=>void;
}){
 const read=async<T>(url:string,consume:(data:T)=>void)=>{
  try{const data=await apiFetch<T>(url,{signal});if(!signal.aborted)consume(data);}catch{/* Conserver le dernier référentiel valide. */}
 };
 await Promise.all([
  read<{agencies:Agency[]}>('/api/agencies',d=>apply.agencies(d.agencies)),
  read<{clients:Client[]}>('/api/clients',d=>apply.clients(d.clients)),
  read<{categories:MaterialCategory[]}>('/api/material-categories',d=>apply.categories(d.categories.filter(c=>c.active))),
  read<{matieres:Material[]}>('/api/matieres',d=>apply.materials(d.matieres)),
  read<{assignments:ClientRecouvrementAssignment[]}>('/api/recouvrement/client-states',d=>apply.recouvrement(d.assignments)),
  read<{factories:{id:number;code:string;name:string;active:boolean}[]}>('/api/factories',d=>apply.factories(d.factories)),
 ]);
}
