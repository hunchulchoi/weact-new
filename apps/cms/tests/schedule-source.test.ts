import {beforeEach,describe,it,expect,vi} from 'vitest';
const h=vi.hoisted(()=>({resolve:vi.fn(),access:vi.fn(),list:vi.fn()}));
vi.mock('../src/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.resolve}}));
vi.mock('../src/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({access:{resolve:h.access}})}));
vi.mock('../src/server/owned-cms-schedule-runtime',()=>({ownedCmsScheduleRuntime:{list:h.list}}));
import {ScheduleSource} from '../src/server/schedule-source';
const cookie='__Host-weact-cms='+'a'.repeat(64);
beforeEach(()=>{vi.clearAllMocks();h.resolve.mockResolvedValue({actorId:'actor-1'});h.access.mockResolvedValue({actorId:'actor-1',resource:'schedules',view:true});});
describe('native schedule menu source',()=>{
 it('accepts only the Next session cookie and explicit schedule view grant',async()=>{const result=await new ScheduleSource().authenticate(cookie);expect(result).toEqual({session:{token:'a'.repeat(64)},actorLabel:'CMS 담당자'});expect(h.access).toHaveBeenCalledWith('actor-1','schedules');});
 it('fails closed when schedule view is not explicitly granted',async()=>{h.access.mockResolvedValueOnce({actorId:'actor-1',resource:'schedules',view:false});await expect(new ScheduleSource().authenticate(cookie)).rejects.toMatchObject({code:'FORBIDDEN'});});
 it('delegates list through the native token',async()=>{h.list.mockResolvedValue({items:[]});await expect(new ScheduleSource().list({token:'a'.repeat(64)})).resolves.toEqual({items:[]});expect(h.list).toHaveBeenCalledWith('a'.repeat(64));});
});
