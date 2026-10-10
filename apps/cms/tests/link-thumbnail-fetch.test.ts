// @vitest-environment node
import {EventEmitter} from 'node:events';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({resolve4:vi.fn(),request:vi.fn()}));
vi.mock('node:dns/promises',()=>({resolve4:mocks.resolve4}));
vi.mock('node:https',()=>({request:mocks.request}));
import {fetchPublicThumbnail,LinkThumbnailFetchError} from '../src/server/link-thumbnail-fetch';
const ADDRESS='93.184.216.34',URL='https://weact.org/photo.png';
type Hop={status?:number;headers?:Record<string,string>;body?:Buffer[];peer?:string;port?:number;authorized?:boolean;complete?:boolean;stall?:boolean;mutatePeer?:boolean};
const hops:Hop[]=[],options:Array<Record<string,unknown>>=[];
beforeEach(()=>{
 vi.useRealTimers();hops.length=0;options.length=0;mocks.resolve4.mockReset().mockResolvedValue([ADDRESS]);mocks.request.mockReset();
 mocks.request.mockImplementation((opts:Record<string,unknown>,callback:(value:EventEmitter)=>void)=>{
  const hop=hops.shift()??{},socket=Object.assign(new EventEmitter(),{remoteAddress:hop.peer??ADDRESS,remotePort:hop.port??443,encrypted:true,authorized:hop.authorized??true});
  const res=Object.assign(new EventEmitter(),{statusCode:hop.status??200,headers:hop.headers??{'content-type':'image/png'},socket,complete:hop.complete??true,destroy:vi.fn()});
  const req=Object.assign(new EventEmitter(),{destroy:vi.fn(),end:vi.fn(()=>queueMicrotask(()=>{
   req.emit('socket',socket);socket.emit('connect');socket.emit('secureConnect');if(hop.stall)return;callback(res);
   for(const chunk of hop.body??[Buffer.from([137,80,78,71])]){if(hop.mutatePeer)socket.remoteAddress='127.0.0.1';res.emit('data',chunk);}res.emit('end');res.emit('close');
  }))});options.push(opts);return req;
 });
});
afterEach(()=>vi.useRealTimers());
describe('public thumbnail pinned transport',()=>{
 it.each(['image/jpeg','image/png','image/webp'])('accepts bounded binary %s without UTF8 decoding',async mime=>{
  const bytes=Buffer.from([0xff,0,0xfe,0x80]);hops.push({headers:{'content-type':mime,'content-length':'4'},body:[bytes]});expect(await fetchPublicThumbnail(URL)).toEqual({url:URL,bytes,mime});
  expect(options[0]).toMatchObject({agent:false,family:4,autoSelectFamily:false,rejectUnauthorized:true,servername:'weact.org'});
  expect(options[0]!.headers).toMatchObject({'Accept-Encoding':'identity'});expect(JSON.stringify(options[0]!.headers)).not.toMatch(/cookie|authorization|nonce|referer/i);
 });
 it.each(['text/html','image/svg+xml','image/gif','image/avif','image/png; charset=utf-8','application/octet-stream'])('rejects unsupported MIME %s',async type=>{hops.push({headers:{'content-type':type}});await expect(fetchPublicThumbnail(URL)).rejects.toBeInstanceOf(LinkThumbnailFetchError);});
 it.each([['declared',{'content-type':'image/png','content-length':String(2*1024*1024+1)},[]],['streamed',{'content-type':'image/png'},[Buffer.alloc(2*1024*1024),Buffer.alloc(1)]],['gzip',{'content-type':'image/png','content-encoding':'gzip'},[]],['partial',{'content-type':'image/png','content-length':'10'},[Buffer.alloc(1)]]] as Array<[string,Record<string,string>,Buffer[]]>)('rejects %s bounds failure',async(_label,headers,body)=>{hops.push({headers,body});await expect(fetchPublicThumbnail(URL)).rejects.toBeInstanceOf(LinkThumbnailFetchError);});
 it('allows exact2MiB and two independently validated redirects',async()=>{
  hops.push({status:302,headers:{location:'https://cdn.weact.org/a'}},{status:307,headers:{location:'/b'}},{body:[Buffer.alloc(2*1024*1024)]});const quota=vi.fn();const out=await fetchPublicThumbnail(URL,undefined,{beforeRequest:quota});expect(out.url).toBe('https://cdn.weact.org/b');expect(out.bytes.length).toBe(2*1024*1024);expect(mocks.resolve4).toHaveBeenCalledTimes(3);expect(quota.mock.calls).toEqual([['weact.org',0],['cdn.weact.org',1],['cdn.weact.org',2]]);
 });
 it.each([['privateDNS',['127.0.0.1']],['mixedDNS',[ADDRESS,'10.0.0.1']],['IPv6',['::ffff:'+ADDRESS]]])('rejects %s before HTTPS',async(_label,answers)=>{mocks.resolve4.mockResolvedValue(answers);await expect(fetchPublicThumbnail(URL)).rejects.toBeInstanceOf(LinkThumbnailFetchError);expect(mocks.request).not.toHaveBeenCalled();});
 it.each([{peer:'127.0.0.1'},{port:9000},{authorized:false},{mutatePeer:true},{complete:false}])('rejects invalid peer/TLS/completion %#',async hop=>{hops.push(hop);await expect(fetchPublicThumbnail(URL)).rejects.toBeInstanceOf(LinkThumbnailFetchError);});
 it('rejects redirect private address and third hop',async()=>{hops.push({status:302,headers:{location:'https://127.0.0.1/x'}});await expect(fetchPublicThumbnail(URL)).rejects.toBeInstanceOf(LinkThumbnailFetchError);expect(mocks.request).toHaveBeenCalledTimes(1);});
 it('keeps one total5s deadline and caller cancellation',async()=>{vi.useFakeTimers();hops.push({stall:true});const task=fetchPublicThumbnail(URL).catch(error=>error);await vi.advanceTimersByTimeAsync(5000);expect(await task).toBeInstanceOf(LinkThumbnailFetchError);const abort=new AbortController();abort.abort();await expect(fetchPublicThumbnail(URL,abort.signal)).rejects.toBeInstanceOf(LinkThumbnailFetchError);});
 it('preserves only trusted quota rejection and hides transport errors',async()=>{const quota=new Error('safe quota');await expect(fetchPublicThumbnail(URL,undefined,{beforeRequest:()=>{throw quota;}})).rejects.toBe(quota);mocks.resolve4.mockRejectedValue(new Error('secret upstream address'));await expect(fetchPublicThumbnail(URL)).rejects.toEqual(new LinkThumbnailFetchError());});
});
