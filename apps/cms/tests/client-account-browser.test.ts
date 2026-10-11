import {afterEach,expect,it,vi} from 'vitest';
import {clientAccountBrowserRead,clientAccountBrowserChange} from '@/lib/client-account-browser';
import type {ClientAccountPage} from '@/contracts/client-accounts';
const version='sha256:'+'a'.repeat(64),next='sha256:'+'b'.repeat(64),mutationId='00000000-0000-4000-8000-000000000001';
const page:ClientAccountPage={actor:{id:1,label:'담당자'},version,canEdit:false,delegation:{create:true,delete:true},clients:[]};
const input={operation:'create' as const,version,mutationId,login:'member',displayName:'새 담당자',password:'new raw ',reauthPassword:' actor raw'};
const receipt={actorId:1,operation:'create',targetId:2,version:next,mutationId,replayed:false};
const response=(value:unknown,status=200,headers={'Content-Type':'application/json'})=>new Response(JSON.stringify(value),{status,headers});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it('reads only the fixed same-origin account endpoint and validates the full projection',async()=>{
 const f=vi.fn(async()=>response(page));vi.stubGlobal('fetch',f);
 expect(await clientAccountBrowserRead(new AbortController().signal)).toEqual(page);
 expect(f).toHaveBeenCalledWith('/api/cms/client-accounts',expect.objectContaining({method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error'}));
});
it('sends one original UUID and raw credentials without exposing any native secret header',async()=>{
 const f=vi.fn(async()=>response(receipt));vi.stubGlobal('fetch',f);
 expect(await clientAccountBrowserChange(page,input,new AbortController().signal)).toEqual(receipt);
 expect(f).toHaveBeenCalledOnce();const [url,init]=f.mock.calls[0] as unknown as [string,RequestInit];
 expect(url).toBe('/api/cms/client-accounts/change');expect(JSON.parse(init.body as string)).toEqual(input);
 expect(init.headers).toEqual({'Content-Type':'application/json'});
});
it.each([401,403,409,422,503])('uses fixed errors for HTTP %s without server response text',async status=>{
 vi.stubGlobal('fetch',vi.fn(async()=>response({error:{message:'PRIVATE'}},status)));
 await expect(clientAccountBrowserRead(new AbortController().signal)).rejects.not.toThrow('PRIVATE');
});
it.each(['actor','version','uuid','target','extra'])('rejects an unbound %s mutation receipt',async which=>{
 const r={...receipt} as Record<string,unknown>;
 if(which==='actor')r.actorId=3;if(which==='version')r.version=version;if(which==='uuid')r.mutationId='00000000-0000-4000-8000-000000000002';if(which==='target')r.targetId=1;if(which==='extra')r.nonce='PRIVATE';
 vi.stubGlobal('fetch',vi.fn(async()=>response(r)));
 await expect(clientAccountBrowserChange(page,input,new AbortController().signal)).rejects.toThrow();
});
it.each(['mime','size','shape','utf8','bom','length'])('rejects malformed %s read response',async which=>{
 let r=response(page);if(which==='mime')r=response(page,200,{'Content-Type':'text/html'});if(which==='size')r=response({x:'x'.repeat(4*1024*1024+1)});if(which==='shape')r=response({...page,nonce:'PRIVATE'});if(which==='utf8')r=new Response(new Uint8Array([255]),{headers:{'Content-Type':'application/json'}});if(which==='bom')r=new Response(new Uint8Array([239,187,191,...new TextEncoder().encode(JSON.stringify(page))]),{headers:{'Content-Type':'application/json'}});if(which==='length')r=new Response(JSON.stringify(page),{headers:{'Content-Type':'application/json','Content-Length':'1'}});
 vi.stubGlobal('fetch',vi.fn(async()=>r));await expect(clientAccountBrowserRead(new AbortController().signal)).rejects.toThrow();
});
it('rejects expired source scope locally before sending credentials',async()=>{
 const f=vi.fn();vi.stubGlobal('fetch',f);
 await expect(clientAccountBrowserChange({...page,version:next},input,new AbortController().signal)).rejects.toThrow();expect(f).not.toHaveBeenCalled();
});
it('times out ignored fetch and cancels a late body without reading or retrying',async()=>{
 vi.useFakeTimers();let resolve!:(r:Response)=>void;const f=vi.fn(()=>new Promise<Response>(r=>{resolve=r;}));vi.stubGlobal('fetch',f);
 const result=clientAccountBrowserChange(page,input,new AbortController().signal);const check=expect(result).rejects.toThrow();
 await vi.advanceTimersByTimeAsync(5000);await check;
 const cancel=vi.fn(async()=>{}),getReader=vi.fn();resolve({body:{cancel,getReader}} as unknown as Response);await Promise.resolve();
 expect(cancel).toHaveBeenCalledOnce();expect(getReader).not.toHaveBeenCalled();expect(f).toHaveBeenCalledOnce();
});
it('supports the existing 1000-member projection above 64 KiB',async()=>{
 const value={...page,clients:Array.from({length:1000},(_,i)=>({id:i+2,label:'담'.repeat(200),disabled:false,delegation:{create:false,delete:false},protectedReasons:[]}))};
 expect(new TextEncoder().encode(JSON.stringify(value)).byteLength).toBeGreaterThan(65536);
 vi.stubGlobal('fetch',vi.fn(async()=>response(value)));expect(await clientAccountBrowserRead(new AbortController().signal)).toEqual(value);
});
it.each(['gzip','br','deflate'])('accepts decoded browser JSON with %s transport headers',async encoding=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(page),{headers:{'Content-Type':'application/json','Content-Encoding':encoding,'Content-Length':'1'}})));
 expect(await clientAccountBrowserRead(new AbortController().signal)).toEqual(page);
});
it('keeps mutation receipts within 64 KiB even though account reads allow 4 MiB',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>response({...receipt,padding:'x'.repeat(65537)})));
 await expect(clientAccountBrowserChange(page,input,new AbortController().signal)).rejects.toThrow();
});
