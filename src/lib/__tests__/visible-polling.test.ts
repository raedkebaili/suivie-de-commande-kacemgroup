// @vitest-environment jsdom
import { afterEach,expect,it,vi } from 'vitest';
import { startVisiblePolling } from '../visible-polling';
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
it('does not poll hidden tabs and immediately resumes on return',async()=>{
 vi.useFakeTimers();let hidden=true;vi.spyOn(document,'visibilityState','get').mockImplementation(()=>hidden?'hidden':'visible');
 const task=vi.fn().mockResolvedValue(undefined);const stop=startVisiblePolling(task,30000);
 await vi.advanceTimersByTimeAsync(90000);expect(task).not.toHaveBeenCalled();
 hidden=false;document.dispatchEvent(new Event('visibilitychange'));expect(task).toHaveBeenCalledTimes(1);
 await vi.advanceTimersByTimeAsync(30000);expect(task).toHaveBeenCalledTimes(2);
 stop();document.dispatchEvent(new Event('visibilitychange'));await vi.advanceTimersByTimeAsync(60000);expect(task).toHaveBeenCalledTimes(2);
});
it('does not overlap slow requests and retries after a failed request',async()=>{
 vi.useFakeTimers();vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
 let reject!:(error:Error)=>void;
 const task=vi.fn().mockImplementationOnce(()=>new Promise((_,fail)=>{reject=fail;})).mockResolvedValue(undefined);
 const stop=startVisiblePolling(task,1000);
 await vi.advanceTimersByTimeAsync(5000);document.dispatchEvent(new Event('visibilitychange'));expect(task).toHaveBeenCalledTimes(1);
 reject(new Error('offline'));await vi.advanceTimersByTimeAsync(1000);expect(task).toHaveBeenCalledTimes(2);stop();
});
it('supports an existing initial load without duplicating it when polling starts',async()=>{
 vi.useFakeTimers();vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
 const task=vi.fn().mockResolvedValue(undefined);const stop=startVisiblePolling(task,10000,false);
 expect(task).not.toHaveBeenCalled();await vi.advanceTimersByTimeAsync(10000);expect(task).toHaveBeenCalledTimes(1);stop();
});
