// @vitest-environment node
import {afterEach,describe,it,expect,vi} from 'vitest';
import {createContentPreviewHandler,contentPreviewMethodNotAllowed} from '@/server/content-preview-http';
const origin='http://localhost:18081',id='wp:12',cookie='wordpress_logged_in_'+'a'.repeat(32)+'=owned',input={resource:'stories.rescue',version:'sha256:'+'a'.repeat(64),title:'구조 소식',html:'<p>내용</p>'};
const config=()=>({sourceOrigin:'http://localhost:18080',publicOrigin:origin,writesEnabled:false,prototypeEnabled:false});
const request=(body:string|Uint8Array=JSON.stringify(input),headers:Record<string,string>={},url=origin+'/api/cms/content/wp%3A12/preview')=>new Request(url,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json',...headers},body:typeof body==='string'?body:new Uint8Array(body)});
const privateHeaders=(r:Response)=>{expect(r.headers.get('cache-control')).toBe('private, no-store');expect(r.headers.get('vary')).toBe('Cookie');expect(r.headers.get('x-content-type-options')).toBe('nosniff');expect(r.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');};
afterEach(()=>vi.useRealTimers());
describe('read-only same-origin content preview handler',()=>{
 it('refuses anonymous input before configuration or upstream',async()=>{
  const cfg=vi.fn(config),factory=vi.fn();const response=await createContentPreviewHandler({config:cfg,sourceFactory:factory})(request('bad',{Cookie:''}),id);expect(response.status).toBe(401);expect(cfg).not.toHaveBeenCalled();expect(factory).not.toHaveBeenCalled();privateHeaders(response);
 });
 it.each<Record<string,string>>([{Origin:'https://evil.example'},{Origin:''},{'Sec-Fetch-Site':'cross-site'}])('requires same-origin CSRF proof before reading or fetching',async headers=>{
  const factory=vi.fn(),r=await createContentPreviewHandler({config,sourceFactory:factory})(request('bad',headers),id);expect(r.status).toBe(403);expect(factory).not.toHaveBeenCalled();privateHeaders(r);
 });
 it.each(['GET','HEAD','PUT','DELETE','OPTIONS','PATCH'])('rejects %s privately without source work',method=>{const r=contentPreviewMethodNotAllowed(method==='HEAD');expect(r.status).toBe(405);expect(r.headers.get('allow')).toBe('POST');privateHeaders(r);});
 it.each(['bad',JSON.stringify({...input,actor:7}),'{'+'"resource":"stories.press",'+JSON.stringify(input).slice(1),JSON.stringify(input).replace('"version":','"\\u0076ersion":"bad","version":')])('rejects malformed/extra/duplicate JSON before upstream',async body=>{
  const factory=vi.fn(),r=await createContentPreviewHandler({config,sourceFactory:factory})(request(body),id);expect(r.status).toBe(400);expect(factory).not.toHaveBeenCalled();privateHeaders(r);
 });
 it('returns only safe preview DTO and allows read-only mode',async()=>{
  const preview=vi.fn(async()=>({id,...input})),factory=vi.fn(()=>({preview}));
  const r=await createContentPreviewHandler({config,sourceFactory:factory})(request(),id);expect(r.status).toBe(200);expect(await r.json()).toEqual({id,...input});privateHeaders(r);expect(preview).toHaveBeenCalledWith(cookie,id,input,expect.any(AbortSignal));
 });
 it('rejects malformed UTF-8 and query parameters',async()=>{
  const factory=vi.fn();for(const req of [request(new Uint8Array([255])),request(JSON.stringify(input),{},origin+'/api/cms/content/wp%3A12/preview?url=https://evil')]){expect((await createContentPreviewHandler({config,sourceFactory:factory})(req,id)).status).toBe(400);}expect(factory).not.toHaveBeenCalled();
 });
 it('bounds a stalled request body and never waits on stream cancellation',async()=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>new Promise<void>(()=>{})),factory=vi.fn();const req=new Request(origin+'/api/cms/content/wp%3A12/preview',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:new ReadableStream({pull:()=>new Promise<void>(()=>{}),cancel}),duplex:'half'} as RequestInit);
  const pending=createContentPreviewHandler({config,sourceFactory:factory})(req,id);await vi.advanceTimersByTimeAsync(5000);const r=await pending;expect(r.status).toBe(503);expect(cancel).toHaveBeenCalled();expect(factory).not.toHaveBeenCalled();privateHeaders(r);
 });
 it.each(['length','mime','oversized'])('rejects invalid %s before source work',async kind=>{
  const factory=vi.fn();const headers:Record<string,string>=kind==='length'?{'Content-Length':'1'}:kind==='oversized'?{'Content-Length':'12648449'}:{'Content-Type':'text/plain'};
  const r=await createContentPreviewHandler({config,sourceFactory:factory})(request(JSON.stringify(input),headers),id);expect(r.status).toBe(400);expect(factory).not.toHaveBeenCalled();
 });
 it('shares body and source time in the same five-second operation',async()=>{
  vi.useFakeTimers();const payload=new TextEncoder().encode(JSON.stringify(input));
  const req=new Request(origin+'/api/cms/content/wp%3A12/preview',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:new ReadableStream({start(controller){setTimeout(()=>{controller.enqueue(payload);controller.close();},3000);}}),duplex:'half'} as RequestInit);
  const preview=vi.fn(async()=>{await new Promise<void>(resolve=>setTimeout(resolve,3000));return {id,...input};});
  const pending=createContentPreviewHandler({config,sourceFactory:()=>({preview})})(req,id);await vi.advanceTimersByTimeAsync(5000);expect((await pending).status).toBe(503);await vi.advanceTimersByTimeAsync(1000);expect(preview).toHaveBeenCalledTimes(1);
 });
});
