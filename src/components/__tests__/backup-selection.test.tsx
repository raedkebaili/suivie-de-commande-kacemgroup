// @vitest-environment jsdom
import { afterEach,expect,it,vi } from 'vitest';
import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
import BackupView from '../BackupView';
import type { User } from '@/lib/types';
vi.mock('@/lib/api',()=>({apiFetch:vi.fn()}));
vi.mock('@/lib/backup-scheduler',()=>({requestBackupFolder:vi.fn()}));
import {apiFetch} from '@/lib/api';
const copies=[{id:99,filename:'latest.json',status:'success',type:'automatic',hasData:true,protected:true,createdAt:'2026-10-15T10:00Z',filesize:100,totalRecords:2}, {id:1,filename:'old.json',status:'success',type:'manual',hasData:true,createdAt:'2026-10-01T10:00Z',filesize:100,totalRecords:2}, {id:2,filename:'pending.json',status:'pending',type:'manual',hasData:false,createdAt:'2026-10-01T10:00Z',filesize:100,totalRecords:2}];
function setup(){
 vi.mocked(apiFetch).mockReset().mockImplementation(async(url,options)=>{
  if(options?.method==='DELETE')return {deleted:1};
  if(url.startsWith('/api/backup/history'))return {history:copies,hasMore:true};
  return {enabled:true,timeZone:'Africa/Tunis',schedulerMode:'server',schedule:{due:false,day:'2026-10-15'},time:'22:00',maxCount:30,totalBackups:3,totalAutoBackups:1};
 });
 render(<BackupView user={{id:1,username:'admin',role:'superadmin'} as User}/>);
}
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('selects only deletable rows and requires confirmation before sending selected IDs',async()=>{
 setup();await screen.findByText('old.json');
 expect((screen.getByLabelText('Sélectionner latest.json') as HTMLInputElement).disabled).toBe(true);
 expect((screen.getByLabelText('Sélectionner pending.json') as HTMLInputElement).disabled).toBe(true);
 fireEvent.click(screen.getByLabelText('Sélectionner toutes les sauvegardes de cette page'));
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);
 fireEvent.click(screen.getByText('Supprimer la sélection'));
 expect(vi.mocked(apiFetch).mock.calls.some(([,o])=>o?.method==='DELETE')).toBe(false);
 confirm.mockReturnValue(true);fireEvent.click(screen.getByText('Supprimer la sélection'));
 await waitFor(()=>expect(apiFetch).toHaveBeenCalledWith('/api/backup/history',{method:'DELETE',body:JSON.stringify({ids:[1],confirmation:'SUPPRIMER'})}));
 await screen.findByText('1 sauvegarde(s) supprimée(s). Les données métier sont inchangées.');
});
it('loads older history pages without downloading backup payloads or retaining selection',async()=>{
 setup();await screen.findByText('old.json');fireEvent.click(screen.getByLabelText('Sélectionner old.json'));
 fireEvent.click(screen.getByText('Plus anciennes'));
 await waitFor(()=>expect(apiFetch).toHaveBeenCalledWith('/api/backup/history?limit=20&offset=20'));
 expect(await screen.findByText('Page 2')).toBeTruthy();expect(screen.getByText('0 sélectionnée(s)')).toBeTruthy();
});
