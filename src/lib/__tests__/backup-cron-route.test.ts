import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
vi.mock('@/lib/automatic-backup',()=>({runAutomaticBackup:vi.fn()}));
import { runAutomaticBackup } from '../automatic-backup';
import { GET } from '@/app/api/backup/cron/route';
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
it('rejects absent or invalid cron credentials without running a backup',async()=>{
 vi.stubEnv('CRON_SECRET','cron-test');
 expect((await GET(new NextRequest('http://localhost/api/backup/cron'))).status).toBe(401);
 expect(runAutomaticBackup).not.toHaveBeenCalled();
});
it('runs on the server with no browser, directory picker or authenticated session',async()=>{
 vi.stubEnv('CRON_SECRET','cron-test');vi.mocked(runAutomaticBackup).mockResolvedValue({ok:true,id:1});
 const response=await GET(new NextRequest('http://localhost/api/backup/cron',{headers:{Authorization:'Bearer cron-test'}}));
 expect(response.status).toBe(200);expect(runAutomaticBackup).toHaveBeenCalledWith({source:'cron'});
});
it('reports a server failure rather than a local directory permission error',async()=>{
 vi.stubEnv('CRON_SECRET','cron-test');vi.mocked(runAutomaticBackup).mockRejectedValue(new Error('DB unavailable'));
 expect((await GET(new NextRequest('http://localhost/api/backup/cron',{headers:{Authorization:'Bearer cron-test'}}))).status).toBe(500);
});
