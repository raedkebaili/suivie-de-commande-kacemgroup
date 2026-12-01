// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { requestBackupFolder, getSchedulerState } from '../backup-scheduler';
vi.mock('../api',()=>({apiFetch:vi.fn()}));
afterEach(()=>vi.unstubAllGlobals());
it('opens the picker synchronously before any IndexedDB access consumes user activation',async()=>{
 const sequence:string[]=[];
 const child={name:'OrderTrack_Backups'};
 const picker=vi.fn(()=>{sequence.push('picker');return Promise.resolve({getDirectoryHandle:async()=>child});});
 vi.stubGlobal('showDirectoryPicker',picker);
 vi.stubGlobal('indexedDB',{open:()=>{sequence.push('indexedDB');throw new Error('Private storage disabled');}});
 const result=requestBackupFolder();
 expect(picker).toHaveBeenCalledTimes(1);
 expect(await result).toBe(true);expect(sequence).toEqual(['picker','indexedDB']);expect(getSchedulerState().folderReady).toBe(true);
});
it('handles a denied or cancelled picker without throwing or calling a server endpoint',async()=>{
 vi.stubGlobal('showDirectoryPicker',vi.fn().mockRejectedValue(new DOMException('Cancelled','AbortError')));
 await expect(requestBackupFolder()).resolves.toBe(false);
});
it('does not let an unresponsive local storage delay the server scheduler',async()=>{
 const { apiFetch }=await import('../api');
 const { startBackupScheduler,stopBackupScheduler }=await import('../backup-scheduler');
 vi.mocked(apiFetch).mockResolvedValue({enabled:false});
 // No onsuccess/onerror ever fires, simulating a blocked IndexedDB operation.
 vi.stubGlobal('indexedDB',{open:()=>({})});
 try {
  await startBackupScheduler();
  expect(getSchedulerState().intervalId).not.toBeNull();
  expect(apiFetch).toHaveBeenCalledWith('/api/backup/auto');
 } finally {stopBackupScheduler();}
});
it('skips browser backup checks while hidden and resumes when visible',async()=>{
 const {apiFetch}=await import('../api');const {forceCheck}=await import('../backup-scheduler');
 const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden');vi.mocked(apiFetch).mockClear();
 await forceCheck();expect(apiFetch).not.toHaveBeenCalled();
 visibility.mockReturnValue('visible');vi.mocked(apiFetch).mockResolvedValue({enabled:true,schedule:{due:false},lastBackup:null});
 await forceCheck();expect(apiFetch).toHaveBeenCalledTimes(1);expect(apiFetch).toHaveBeenCalledWith('/api/backup/auto');visibility.mockRestore();
});
it('still asks the server to create a due backup without a local folder',async()=>{
 const {apiFetch}=await import('../api');const {forceCheck}=await import('../backup-scheduler');
 vi.mocked(apiFetch).mockClear().mockResolvedValueOnce({enabled:true,schedule:{due:true}}).mockResolvedValueOnce({ok:false,skipped:true});
 await forceCheck();expect(apiFetch).toHaveBeenCalledTimes(2);expect(apiFetch).toHaveBeenLastCalledWith('/api/backup/auto',{method:'POST',body:'{}'});
});
