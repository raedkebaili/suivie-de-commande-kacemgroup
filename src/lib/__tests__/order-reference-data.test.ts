import {afterEach,expect,it,vi} from 'vitest';
import {loadOrderReferences} from '../order-reference-data';
import {apiFetch} from '../api';
vi.mock('../api',()=>({apiFetch:vi.fn()}));
afterEach(()=>vi.resetAllMocks());
const handlers=()=>({agencies:vi.fn(),clients:vi.fn(),categories:vi.fn(),materials:vi.fn(),recouvrement:vi.fn(),factories:vi.fn()});
function responses(){vi.mocked(apiFetch).mockImplementation(async(url)=>{
 if(url==='/api/material-categories')return {categories:[{id:1,active:true},{id:2,active:false}]};
 return {agencies:[],clients:[],matieres:[],assignments:[],factories:[]};
});}
it('reads each reference once with cancellation, preserving active-category filtering',async()=>{
 responses();const controller=new AbortController();const apply=handlers();await loadOrderReferences(controller.signal,apply);
 expect(apiFetch).toHaveBeenCalledTimes(6);
 for(const [,options] of vi.mocked(apiFetch).mock.calls)expect(options?.signal).toBe(controller.signal);
 expect(apply.categories).toHaveBeenCalledWith([{id:1,active:true}]);
 for(const handler of Object.values(apply))expect(handler).toHaveBeenCalledTimes(1);
});
it('does not apply responses for an obsolete account or unmounted screen',async()=>{
 responses();const controller=new AbortController();const apply=handlers();const pending=loadOrderReferences(controller.signal,apply);controller.abort();await pending;
 for(const handler of Object.values(apply))expect(handler).not.toHaveBeenCalled();
});
it('keeps successful references when a single endpoint fails',async()=>{
 responses();vi.mocked(apiFetch).mockRejectedValueOnce(new Error('offline'));const apply=handlers();await loadOrderReferences(new AbortController().signal,apply);
 expect(apply.agencies).not.toHaveBeenCalled();expect(apply.clients).toHaveBeenCalledTimes(1);expect(apply.materials).toHaveBeenCalledTimes(1);
});
