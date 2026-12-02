import { beforeEach,expect,it,vi } from 'vitest';
import {createHash} from 'node:crypto';
const state=vi.hoisted(()=>({list:vi.fn(),create:vi.fn(),get:vi.fn()}));
vi.mock('../google-drive',()=>({FOLDER_MIME:'application/vnd.google-apps.folder',getDriveClient:async()=>({drive:{files:state}})}));
import {storeBackupOnDrive,readBackupFromDrive,backupDriveId,BACKUP_DRIVE_FILTER} from '../backup-drive';
beforeEach(()=>{vi.clearAllMocks();state.list.mockResolvedValue({data:{files:[{id:'private-folder'}]}});});
it('uploads outside shared root and records only a verified reference',async()=>{
 const json='{"data":{}}';const bytes=Buffer.from(json);
 state.create.mockResolvedValue({data:{id:'file-1',size:String(bytes.length),md5Checksum:createHash('md5').update(bytes).digest('hex')}});
 expect(await storeBackupOnDrive('backup.json',json)).toBe('gdrive-backup:file-1');
 const input=state.create.mock.calls[0][0];expect(input.requestBody.parents).toEqual(['private-folder']);expect(input.requestBody.appProperties.ordertrackBackup).toBe('true');expect(input.requestBody).not.toHaveProperty('permissions');expect(BACKUP_DRIVE_FILTER).toContain('not appProperties');
});
it('refuses unverified uploads and does not report success',async()=>{
 state.create.mockResolvedValue({data:{id:'file-1',size:'1',md5Checksum:'bad'}});
 await expect(storeBackupOnDrive('backup.json','{}')).rejects.toThrow('Vérification');
});
it('verifies the checksum on every download',async()=>{
 const bytes=Buffer.from('{}');
 state.get.mockResolvedValueOnce({data:{appProperties:{ordertrackBackup:'true',sha256:createHash('sha256').update(bytes).digest('hex')}}}).mockResolvedValueOnce({data:bytes});
 expect(await readBackupFromDrive('gdrive-backup:file-1')).toEqual(bytes);
 state.get.mockResolvedValueOnce({data:{appProperties:{ordertrackBackup:'true',sha256:'bad'}}}).mockResolvedValueOnce({data:bytes});
 await expect(readBackupFromDrive('gdrive-backup:file-1')).rejects.toThrow('Intégrité');
});
it('refuses trashed or unmarked files and invalid references',async()=>{
 expect(backupDriveId('https://example.com/file')).toBeNull();expect(backupDriveId('gdrive-backup:../file')).toBeNull();
 state.get.mockResolvedValue({data:{trashed:true}});await expect(readBackupFromDrive('gdrive-backup:file')).rejects.toThrow('indisponible');
 expect(state.get).toHaveBeenCalledTimes(1);
});
