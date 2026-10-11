// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../src/app/api/cms/[...path]/route';
const origin='https://weact-new.devfor.link';
const cookie=`wordpress_logged_in_${'a'.repeat(32)}=signed%7Cvalue`;
const request=(path='workspace',extra:RequestInit={})=>new Request(origin+'/api/cms/'+path,{headers:{Cookie:cookie},...extra});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('Next-only private API boundary',()=>{
 it('rejects legacy WordPress cookies on workspace and content reads without calling the former source',async()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  for(const path of ['workspace','items?resource=stories.rescue','detail?resource=stories.rescue&id=legacy%3Ac1f25310-f478-4e61-9bc7-e3b120f153fd']){
   const r=await GET(request(path));expect(r.status).toBe(401);expect(r.headers.get('Cache-Control')).toBe('private, no-store');
  }
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('rejects legacy-cookie mutations and cross-origin requests before source access',async()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  expect((await POST(request('save',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:'{}'}))).status).toBe(401);
  expect((await POST(request('save',{method:'POST',headers:{Cookie:`__Host-weact-cms=${'a'.repeat(64)}`,Origin:'https://evil.example','Content-Type':'application/json'},body:'{}'}))).status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
 });
});
