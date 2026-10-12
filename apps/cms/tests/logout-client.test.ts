import {afterEach,describe,it,expect,vi} from 'vitest';
import {LOGOUT_ERROR,navigateAfterLogout,requestLogout} from '../src/lib/logout-client';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('same-origin logout transport',()=>{
 it('accepts the native endpoint empty 204 revocation receipt',async()=>{expect(await requestLogout(undefined,vi.fn(async()=>new Response(null,{status:204})))).toEqual({loggedOut:true});});
 it('sends exactly empty JSON with cookie credentials and no redirect following',async()=>{
  const fetcher=vi.fn(async()=>Response.json({loggedOut:true}));expect(await requestLogout(undefined,fetcher)).toEqual({loggedOut:true});
  expect(fetcher).toHaveBeenCalledOnce();expect(fetcher.mock.calls[0]).toEqual(['/api/cms/logout',expect.objectContaining({method:'POST',body:'{}',cache:'no-store',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/json'},signal:expect.any(AbortSignal)})]);
 });
 it.each([null,[],{},false,{loggedOut:false},{loggedOut:'true'},{loggedOut:true,cookie:'secret'}])('rejects malformed success %j with fixed Korean error',async value=>{await expect(requestLogout(undefined,vi.fn(async()=>Response.json(value)))).rejects.toThrow(LOGOUT_ERROR);});
 it.each([401,403,409,500,503])('never exposes status %i upstream errors',async status=>{await expect(requestLogout(undefined,vi.fn(async()=>Response.json({error:{message:'secret nonce cookie'}},{status})))).rejects.toThrow(LOGOUT_ERROR);});
 it('rejects duplicate JSON keys',async()=>{await expect(requestLogout(undefined,vi.fn(async()=>new Response('{"loggedOut":false,"loggedOut":true}',{headers:{'Content-Type':'application/json'}})))).rejects.toThrow(LOGOUT_ERROR);});
 it('rejects oversized or invalid UTF8 responses',async()=>{for(const bytes of [new TextEncoder().encode(' '.repeat(8193)),new Uint8Array([255,254])])await expect(requestLogout(undefined,vi.fn(async()=>new Response(bytes,{headers:{'Content-Type':'application/json'}})))).rejects.toThrow(LOGOUT_ERROR);});
 it('rejects advertised oversized responses before reading the body',async()=>{await expect(requestLogout(undefined,vi.fn(async()=>new Response('{"loggedOut":true}',{headers:{'Content-Type':'application/json','Content-Length':'99999'}})))).rejects.toThrow(LOGOUT_ERROR);});
 it('rejects HTML, redirects and raw network details',async()=>{for(const response of [new Response('<html>secret</html>'),Object.defineProperty(Response.json({loggedOut:true}),'redirected',{value:true})])await expect(requestLogout(undefined,vi.fn(async()=>response))).rejects.toThrow(LOGOUT_ERROR);await expect(requestLogout(undefined,vi.fn(async()=>{throw new Error('secret credentials');}))).rejects.toThrow(LOGOUT_ERROR);});
 it('settles promptly on abort even if fetch ignores cancellation',async()=>{const controller=new AbortController();const promise=requestLogout(controller.signal,vi.fn(()=>new Promise<Response>(()=>{})));controller.abort();await expect(promise).rejects.toThrow(LOGOUT_ERROR);});
 it('does not issue requests with an already aborted signal',async()=>{const controller=new AbortController();controller.abort();const fetcher=vi.fn();await expect(requestLogout(controller.signal,fetcher)).rejects.toThrow(LOGOUT_ERROR);expect(fetcher).not.toHaveBeenCalled();});
 it('always navigates to fixed admin path after logout',()=>{const navigate=vi.fn();navigateAfterLogout(navigate);expect(navigate).toHaveBeenCalledWith('/admin');});
 it('bounds a response body that never finishes using the request deadline',async()=>{
  const deadline=new AbortController();const timeout=vi.spyOn(AbortSignal,'timeout').mockReturnValue(deadline.signal);let reading!:()=>void;const began=new Promise<void>(resolve=>{reading=resolve;});
  const stream=new ReadableStream<Uint8Array>({pull(){reading();return new Promise<void>(()=>{});}});const promise=requestLogout(undefined,vi.fn(async()=>new Response(stream,{headers:{'Content-Type':'application/json'}})));
  await began;deadline.abort();await expect(promise).rejects.toThrow(LOGOUT_ERROR);expect(timeout).toHaveBeenCalledWith(10000);
 });

});
