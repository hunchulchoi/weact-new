import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {logoutRequest} from '@/server/logout-http';
import {CmsSourceError} from '@/server/wordpress-source';
const ORIGIN='http://127.0.0.1:18082';
const COOKIE='wordpress_logged_in_'+'a'.repeat(32)+'=signed%7Ctoken';
beforeEach(()=>{
  vi.stubEnv('WEACT_API_BASE_URL','http://weact-new-nginx-1');vi.stubEnv('WEACT_CMS_ALLOW_STAGE_HTTP','1');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',ORIGIN);vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','disabled');
});
afterEach(()=>vi.unstubAllEnvs());
function request(body='{}',changes:RequestInit={},path='/api/cms/logout'){
  return new Request(ORIGIN+path,{method:'POST',headers:{Cookie:COOKIE,Origin:ORIGIN,'Content-Type':'application/json'},body,...changes});
}
function source(){return {logout:vi.fn(async()=>({loggedOut:true as const}))};}
describe('current-session logout HTTP',()=>{
  it('works with content writes disabled and expires only the selected cookie',async()=>{
    const s=source();const r=await logoutRequest(request('{}',{headers:{Cookie:'irrelevant=secret; '+COOKIE,Origin:ORIGIN,'Content-Type':'application/json'}}),s);
    expect(r.status).toBe(200);expect(await r.json()).toEqual({loggedOut:true});expect(s.logout).toHaveBeenCalledExactlyOnceWith(COOKIE);
    expect(r.headers.get('set-cookie')).toBe(COOKIE.split('=')[0]+'=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
    expect(r.headers.get('cache-control')).toBe('private, no-store');expect(r.headers.get('vary')).toBe('Cookie');expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  });
  it.each(['GET','HEAD','DELETE'])('rejects %s before source access',async(method)=>{
    const s=source();const r=await logoutRequest(request('{}',{method,body:undefined}),s);expect(r.status).toBe(405);expect(r.headers.get('allow')).toBe('POST');expect(s.logout).not.toHaveBeenCalled();
  });
  it.each([undefined,'https://foreign.invalid','null'])('rejects foreign or absent Origin %s',async(origin)=>{
    const s=source();const headers:Record<string,string>={Cookie:COOKIE,'Content-Type':'application/json'};if(origin!==undefined)headers.Origin=origin;
    expect((await logoutRequest(request('{}',{headers}),s)).status).toBe(403);expect(s.logout).not.toHaveBeenCalled();
  });
  it.each(['[]','null','{"actor":7}','{"token":"secret"}','{"x":1,"x":2}','{',' '.repeat(257)+'{}'])('refuses nonempty/invalid JSON',async(body)=>{
    const s=source();expect((await logoutRequest(request(body),s)).status).toBe(400);expect(s.logout).not.toHaveBeenCalled();
  });
  it('refuses query, wrong media type and malformed credentials without source access',async()=>{
    const s=source();expect((await logoutRequest(request('{}',{},'/api/cms/logout?actor=7'),s)).status).toBe(400);
    expect((await logoutRequest(request('{}',{headers:{Cookie:COOKIE,Origin:ORIGIN,'Content-Type':'text/plain'}}),s)).status).toBe(400);
    expect((await logoutRequest(request('{}',{headers:{Cookie:'other=secret',Origin:ORIGIN,'Content-Type':'application/json'}}),s)).status).toBe(401);expect(s.logout).not.toHaveBeenCalled();
  });
  it.each([401,403,503])('preserves upstream failure %s without clearing cookies or private diagnostics',async(status)=>{
    const s={logout:vi.fn(async()=>{throw new CmsSourceError(status===401?'AUTH_REQUIRED':status===403?'FORBIDDEN':'SOURCE_UNAVAILABLE',status);})};
    const r=await logoutRequest(request(),s);expect(r.status).toBe(status);expect(r.headers.has('set-cookie')).toBe(false);expect(await r.text()).not.toContain('token');
  });
  it('fails closed on malformed success and on source exception',async()=>{
    for(const s of [{logout:vi.fn(async()=>({loggedOut:false}))},{logout:vi.fn(async()=>{throw new Error('password=private');})}]){
      const r=await logoutRequest(request(),s as never);expect(r.status).toBe(503);expect(r.headers.has('set-cookie')).toBe(false);expect(await r.text()).not.toContain('private');
    }
  });
  it('expires the production cookie with Secure',async()=>{
    vi.stubEnv('WEACT_API_BASE_URL','https://weact-new.devfor.link');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-new.devfor.link');
    const r=await logoutRequest(new Request('https://weact-new.devfor.link/api/cms/logout',{method:'POST',headers:{Cookie:COOKIE,Origin:'https://weact-new.devfor.link','Content-Type':'application/json'},body:'{}'}),source());
    expect(r.status).toBe(200);expect(r.headers.get('set-cookie')).toContain('; Secure');
  });
  it('refuses cross-site metadata even with a matching Origin',async()=>{
    const s=source();expect((await logoutRequest(request('{}',{headers:{Cookie:COOKIE,Origin:ORIGIN,'Content-Type':'application/json','Sec-Fetch-Site':'cross-site'}}),s)).status).toBe(403);expect(s.logout).not.toHaveBeenCalled();
  });
  it('aborts a stalled input before native session destruction',async()=>{
    const s=source(),controller=new AbortController();
    const stream=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode('{'));}});
    const req=new Request(ORIGIN+'/api/cms/logout',{method:'POST',headers:{Cookie:COOKIE,Origin:ORIGIN,'Content-Type':'application/json'},body:stream,signal:controller.signal,duplex:'half'} as RequestInit);
    const pending=logoutRequest(req,s);controller.abort();expect((await pending).status).toBe(503);expect(s.logout).not.toHaveBeenCalled();
  });
});
