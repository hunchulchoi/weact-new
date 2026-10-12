// @vitest-environment node
import {beforeEach,afterEach,expect,it,vi} from 'vitest';
const h=vi.hoisted(()=>({resolve:vi.fn(),save:vi.fn()}));
vi.mock('../src/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.resolve}}));
vi.mock('../src/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({legacyCmsWrites:{save:h.save}})}));
import {catalogSaveRequest} from '../src/server/catalog-save-http';
import {CmsSourceError} from '../src/server/cms-source-error';
const origin='https://weact-next.devfor.link',token='a'.repeat(64),proof={actorId:'demo',identityVersion:'sha256:'+'a'.repeat(64)};
function request(body='{}',patch:Record<string,string>={}){return new Request('http://container:3000/api/cms/catalog/save',{method:'POST',headers:{'x-forwarded-host':'weact-next.devfor.link','x-forwarded-proto':'https',origin,cookie:'__Host-weact-cms='+token,'content-type':'application/json',...patch},body});}
beforeEach(()=>{vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);h.resolve.mockResolvedValue(proof);h.save.mockResolvedValue({id:'legacy:example'});});afterEach(()=>{vi.clearAllMocks();vi.unstubAllEnvs();});
it('uses the current native actor and draft repository behind the trusted proxy',async()=>{const r=await catalogSaveRequest(request());expect(r.status).toBe(200);expect(h.save).toHaveBeenCalledWith('demo',{});expect(h.resolve).toHaveBeenCalledTimes(2);expect(r.headers.get('Cache-Control')).toBe('private, no-store');});
it('rejects cross-origin or mismatched forwarded hosts before reading storage',async()=>{expect((await catalogSaveRequest(request('{}',{origin:'https://evil.test'}))).status).toBe(403);expect((await catalogSaveRequest(request('{}',{'x-forwarded-host':'evil.test'}))).status).toBe(400);expect(h.save).not.toHaveBeenCalled();});
it('rejects malformed and duplicate-key input without reaching draft storage',async()=>{for(const b of ['{','{"id":"first","id":"second"}'])expect((await catalogSaveRequest(request(b))).status).toBe(400);expect(h.save).not.toHaveBeenCalled();});
it('does not save without a native session',async()=>{expect((await catalogSaveRequest(request('{}',{cookie:''}))).status).toBe(401);expect(h.save).not.toHaveBeenCalled();});
it('keeps optimistic conflict and permission failures explicit',async()=>{for(const [code,status] of [['CONFLICT',409],['FORBIDDEN',403]] as const){h.save.mockRejectedValueOnce(new CmsSourceError(code,status));const r=await catalogSaveRequest(request());expect(r.status).toBe(status);expect((await r.json()).error.code).toBe(code);}});
