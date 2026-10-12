// @vitest-environment node
import {beforeEach,afterEach,expect,it,vi} from 'vitest';
const h=vi.hoisted(()=>({resolve:vi.fn(),popups:vi.fn(),schedules:vi.fn(),animals:vi.fn(),drafts:vi.fn()}));
vi.mock('../src/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.resolve}}));
vi.mock('../src/server/owned-cms-popup-runtime',()=>({ownedCmsPopupRuntime:{list:h.popups}}));
vi.mock('../src/server/owned-cms-schedule-runtime',()=>({ownedCmsScheduleRuntime:{list:h.schedules}}));
vi.mock('../src/server/owned-cms-animal-runtime',()=>({ownedCmsAnimalRuntime:{list:h.animals}}));
vi.mock('../src/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({ownedDraftList:{listOwned:h.drafts}})}));
import {nativeGridRequest} from '../src/server/native-grid-http';
const origin='https://weact-next.devfor.link',proof={actorId:'demo',identityVersion:'sha256:'+'a'.repeat(64)};
function request(q='resource=popups',headers:Record<string,string>={}){return new Request('http://container:3000/api/cms/grid?'+q,{headers:{'x-forwarded-host':'weact-next.devfor.link','x-forwarded-proto':'https',cookie:'__Host-weact-cms='+'a'.repeat(64),...headers}});}
beforeEach(()=>{vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);h.resolve.mockResolvedValue(proof);h.popups.mockResolvedValue({items:[{id:'b',title:'나무',updatedAt:'2026-10-01T00:00:00Z',publication:'draft'},{id:'a',title:'보리',updatedAt:'2026-10-02T00:00:00Z',publication:'enabled'}]});h.drafts.mockResolvedValue({items:[],hasMore:false});});afterEach(()=>{vi.resetAllMocks();vi.unstubAllEnvs();});
it('filters and sorts only an authorized native server list and revalidates session',async()=>{const r=await nativeGridRequest(request('resource=popups&status=draft&q=나무&sort=title_desc'));expect(r.status).toBe(200);expect((await r.json()).items.map((r:{id:string})=>r.id)).toEqual(['b']);expect(h.popups).toHaveBeenCalledWith('a'.repeat(64));expect(h.resolve).toHaveBeenCalledTimes(2);expect(r.headers.get('Cache-Control')).toBe('private, no-store');});
it('searches private draft metadata with the exact current actor and SQL query',async()=>{expect((await nativeGridRequest(request('resource=story_drafts&q=기록&sort=title_asc'))).status).toBe(200);expect(h.drafts).toHaveBeenCalledWith('demo',50,{resource:'story_drafts',q:'기록',status:'all',sort:'title_asc'});});
it('rejects anonymous, cross-origin, duplicate or injected queries before storage',async()=>{expect((await nativeGridRequest(request('resource=popups',{cookie:''}))).status).toBe(401);expect((await nativeGridRequest(request('resource=popups',{origin:'https://evil.test'}))).status).toBe(403);for(const q of ['resource=popups&sort=DROP','resource=popups&q=a&q=b','resource=popups&actor=other'])expect((await nativeGridRequest(request(q))).status).toBe(400);expect(h.popups).not.toHaveBeenCalled();expect(h.drafts).not.toHaveBeenCalled();});
it('discards results when the current session authority changes while querying',async()=>{h.resolve.mockResolvedValueOnce(proof).mockResolvedValueOnce({...proof,identityVersion:'changed'});const r=await nativeGridRequest(request());expect(r.status).toBe(401);expect((await r.json()).items).toBeUndefined();});
