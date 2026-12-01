import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PgDialect } from 'drizzle-orm/pg-core';
import { SQL } from 'drizzle-orm';
const state=vi.hoisted(()=>({user:{id:1,role:'superadmin'} as {id:number;role:string}|null,projection:null as any,limit:0}));
vi.mock('@/lib/auth',()=>({getUserFromHeaders:async()=>state.user}));
vi.mock('@/db',()=>({db:{select:(projection:any)=>{
 state.projection=projection;
 return {from:()=>({orderBy:()=>({limit:(limit:number)=>({offset:async()=>{state.limit=limit;return [{id:1,type:'manual',status:'success',hasData:true},{id:2,type:'automatic',status:'error',hasData:false}];}})})})};
}}}));
import { GET } from '@/app/api/backup/history/route';
afterEach(()=>{state.user={id:1,role:'superadmin'};state.projection=null;});
it('computes availability in PostgreSQL instead of selecting JSON backup payloads',async()=>{
 const response=await GET(new NextRequest('http://localhost/api/backup/history'));
 expect(response.status).toBe(200);expect(state.projection.hasData).toBeInstanceOf(SQL);
 const compiled=new PgDialect().sqlToQuery(state.projection.hasData).sql;
 expect(compiled).toContain('octet_length');expect(compiled).toContain('backup_data');
 expect(state.projection).not.toHaveProperty('backupData');
 const result=await response.json();expect(result.history.map((r:any)=>r.hasData)).toEqual([true,false]);expect(state.limit).toBe(50);
});
it.each([['100000',100],['NaN',50],['0',1],['-4',1]])('bounds limit=%s to %i',async(value,expected)=>{
 expect((await GET(new NextRequest(`http://localhost/api/backup/history?limit=${value}`))).status).toBe(200);expect(state.limit).toBe(expected);
});
it('retains admin access control without querying backups',async()=>{
 for(const user of [null,{id:2,role:'commercial'}]){state.user=user;expect((await GET(new NextRequest('http://localhost/api/backup/history'))).status).toBe(user?403:401);expect(state.projection).toBeNull();}
});
