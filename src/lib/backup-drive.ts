/** Backups live OUTSIDE the shared document root. Never create public permissions. */
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { getDriveClient, FOLDER_MIME } from './google-drive';
const PREFIX='gdrive-backup:';
export const BACKUP_DRIVE_FILTER="not appProperties has { key='ordertrackBackup' and value='true' }";
export function backupDriveId(path:string|null|undefined){
 if(!path?.startsWith(PREFIX))return null;
 const id=path.slice(PREFIX.length);return /^[a-zA-Z0-9_-]+$/.test(id)?id:null;
}
export async function storeBackupOnDrive(filename:string,json:string){
 const {drive}=await getDriveClient();
 const folders=await drive.files.list({q:`trashed=false and mimeType='${FOLDER_MIME}' and appProperties has { key='ordertrackBackupFolder' and value='v1' }`,fields:'files(id)',pageSize:1});
 let folderId=folders.data.files?.[0]?.id;
 if(!folderId){const folder=await drive.files.create({requestBody:{name:'ORDERTRACK PRIVATE BACKUPS',mimeType:FOLDER_MIME,appProperties:{ordertrackBackupFolder:'v1',ordertrackBackup:'true'}},fields:'id'});folderId=folder.data.id;}
 if(!folderId)throw new Error('Dossier de sauvegarde Drive indisponible');
 const bytes=Buffer.from(json,'utf8');
 const result=await drive.files.create({requestBody:{name:filename,parents:[folderId],appProperties:{ordertrackBackup:'true',sha256:createHash('sha256').update(bytes).digest('hex')}},media:{mimeType:'application/json',body:Readable.from(bytes)},fields:'id,size,md5Checksum'});
 if(!result.data.id || Number(result.data.size)!==bytes.length || result.data.md5Checksum!==createHash('md5').update(bytes).digest('hex'))throw new Error('Vérification du transfert Drive échouée');
 return PREFIX+result.data.id;
}
export async function readBackupFromDrive(path:string){
 const id=backupDriveId(path);if(!id)throw new Error('Référence Drive invalide');
 const {drive}=await getDriveClient();
 const meta=await drive.files.get({fileId:id,fields:'trashed,appProperties'});
 if(meta.data.trashed||meta.data.appProperties?.ordertrackBackup!=='true')throw new Error('Sauvegarde Drive indisponible');
 const response=await drive.files.get({fileId:id,alt:'media'},{responseType:'arraybuffer'});
 const bytes=Buffer.from(response.data as ArrayBuffer);
 if(createHash('sha256').update(bytes).digest('hex')!==meta.data.appProperties.sha256)throw new Error('Intégrité de la sauvegarde Drive invalide');
 return bytes;
}
