import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { NextRequest } from 'next/server';
const state=vi.hoisted(()=>({user:{id:1,username:'admin',role:'superadmin'} as any,latest:99,pending:false,failAudit:false,ids:[] as number[],transactions:0,deletes:0,audits:[] as any[],locked:false}));
vi.mock('@/lib/auth',()=>({getUserFromHeaders:async()=>state.user}));
vi.mock('@/db',()=>({db:{transaction:async(callback:any)=>{
 state.transactions++;
 let stagedDelete=false;const audits:any[]=[];
 const result=await callback({
  execute:async()=>{state.locked=true;},
  select:()=>({from:()=>({where:()=>({
   orderBy:()=>({limit:async()=>state.latest?[{id:state.latest}]:[]}),
   for:async()=>state.ids.map(id=>({id,status:state.pending?'pending':'success'})),
  })})}),
  delete:()=>({where:()=>({returning:async()=>{expect(state.locked).toBe(true);stagedDelete=true;return state.ids.map(id=>({id}));}})}),
  insert:()=>({values:async(value:any)=>{if(state.failAudit)throw new Error('audit failed');audits.push(value);}}),
 });
 if(stagedDelete)state.deletes++;state.audits.push(...audits);return result;
}}}));
import { DELETE } from '@/app/api/backup/history/route';
const request=(body:unknown)=>new NextRequest('http://localhost/api/backup/history',{method:'DELETE',body:JSON.stringify(body)});
beforeEach(()=>{Object.assign(state,{user:{id:1,username:'admin',role:'superadmin'},latest:99,pending:false,failAudit:false,ids:[1,2],transactions:0,deletes:0,audits:[],locked:false});});
afterEach(()=>vi.restoreAllMocks());
it('refuses unauthenticated and non-admin users before accessing the database',async()=>{
 for(const user of [null,{id:2,role:'commercial'}]){state.user=user;expect((await DELETE(request({ids:[1],confirmation:'SUPPRIMER'}))).status).toBe(user?403:401);}
 expect(state.transactions).toBe(0);
});
it.each([{}, {ids:[],confirmation:'SUPPRIMER'}, {ids:['1'],confirmation:'SUPPRIMER'}, {ids:[-1],confirmation:'SUPPRIMER'}, {ids:[1.2],confirmation:'SUPPRIMER'}, {ids:[1]}, {ids:Array.from({length:101},(_,i)=>i+1),confirmation:'SUPPRIMER'}])('rejects invalid requests: %j',async body=>{
 expect((await DELETE(request(body))).status).toBe(400);expect(state.transactions).toBe(0);
});
it('deletes only selected copies and audits IDs, never backup contents',async()=>{
 const response=await DELETE(request({ids:[1,2],confirmation:'SUPPRIMER'}));expect(response.status).toBe(200);expect(await response.json()).toEqual({deleted:2});
 expect(state.deletes).toBe(1);expect(state.audits).toEqual([{userId:1,username:'admin',action:'DELETE_BACKUPS',details:'{"ids":[1,2]}'}]);
});
it('protects the last recoverable backup, atomically refusing the entire selection',async()=>{
 expect((await DELETE(request({ids:[1,99],confirmation:'SUPPRIMER'}))).status).toBe(409);expect(state.deletes).toBe(0);expect(state.audits).toEqual([]);
});
it('refuses in-progress copies',async()=>{
 state.pending=true;expect((await DELETE(request({ids:[1],confirmation:'SUPPRIMER'}))).status).toBe(409);expect(state.deletes).toBe(0);
});
it('returns zero for already-removed selections',async()=>{
 state.ids=[];const response=await DELETE(request({ids:[1],confirmation:'SUPPRIMER'}));expect(await response.json()).toEqual({deleted:0});expect(state.audits).toEqual([]);
});
it('fails the transaction if audit insertion fails',async()=>{
 vi.spyOn(console,'error').mockImplementation(()=>{});state.failAudit=true;
 expect((await DELETE(request({ids:[1],confirmation:'SUPPRIMER'}))).status).toBe(500);expect(state.deletes).toBe(0);
});
