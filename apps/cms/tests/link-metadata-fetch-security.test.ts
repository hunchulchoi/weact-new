// @vitest-environment node
import {EventEmitter} from 'node:events';
import {checkServerIdentity} from 'node:tls';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({resolve4:vi.fn(),request:vi.fn(),resolve6:vi.fn(),lookup:vi.fn()}));
vi.mock('node:dns/promises',()=>({...mocks,default:mocks}));
vi.mock('node:https',()=>({request:mocks.request,default:{request:mocks.request}}));
import {fetchPublicHtml,fetchYoutubeOembed,isPublicMetadataAddress} from '../src/server/link-metadata-fetch';

const ADDRESS='93.184.216.34';
const URL='https://weactkorea.org/news?q=1';
type Hop={status?:number;headers?:Record<string,string|string[]>;body?:Buffer[];remote?:string;
  responseRemote?:string;authorized?:boolean;encrypted?:boolean;remotePort?:number;error?:string;aborted?:boolean;stall?:boolean;delay?:number};
type Options=Record<string,unknown>;
const hops:Hop[]=[];
const requests:{options:Options;socket:EventEmitter&{remoteAddress:string;authorized:boolean};destroy:ReturnType<typeof vi.fn>;response:EventEmitter}[]=[];
beforeEach(()=>{
  vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('Only mocked pinned HTTPS is allowed');}));
  vi.useRealTimers();mocks.resolve4.mockReset();mocks.resolve6.mockReset();mocks.lookup.mockReset();mocks.request.mockReset();
  hops.length=0;requests.length=0;mocks.resolve4.mockResolvedValue([ADDRESS]);
  mocks.request.mockImplementation((...args:unknown[])=>{
    const options=(typeof args[0]==='object' && !(args[0] instanceof globalThis.URL)?args[0]:args[1]) as Options;
    const callback=args.find(value=>typeof value==='function') as ((response:EventEmitter)=>void)|undefined;
    const spec=hops.shift()??{};
    const socket=Object.assign(new EventEmitter(),{remoteAddress:spec.remote??ADDRESS,authorized:spec.authorized??true,encrypted:spec.encrypted??true,remotePort:spec.remotePort??443});
    const response=Object.assign(new EventEmitter(),{statusCode:spec.status??200,headers:spec.headers??{'content-type':'text/html; charset=utf-8'},socket,complete:!spec.aborted,
      destroy:vi.fn(),resume:vi.fn(),setEncoding:vi.fn(),setTimeout:vi.fn()});
    const request=Object.assign(new EventEmitter(),{socket,destroy:vi.fn(),setTimeout:vi.fn(),abort:vi.fn(),end:vi.fn()});
    requests.push({options,socket,destroy:request.destroy,response});
    request.destroy.mockImplementation(()=>{queueMicrotask(()=>request.emit('error',new Error('transport stopped')));return request;});
    request.end.mockImplementation(()=>{
      const deliver=()=>{
        request.emit('socket',socket);socket.emit('connect');socket.emit('secureConnect');
        if(spec.error){request.emit('error',new Error(spec.error));return;}
        if(spec.stall)return;
        if(spec.responseRemote)socket.remoteAddress=spec.responseRemote;
        if(callback)callback(response);else request.emit('response',response);
        if(spec.aborted){response.emit('aborted');response.emit('close');return;}
        for(const chunk of spec.body??[Buffer.from('<html><title>공식 소식</title></html>')])response.emit('data',chunk);
        response.emit('end');response.emit('close');
      };
      if(spec.delay)setTimeout(deliver,spec.delay);else queueMicrotask(deliver);
    });
    return request;
  });
});
afterEach(()=>{expect(mocks.resolve6).not.toHaveBeenCalled();expect(mocks.lookup).not.toHaveBeenCalled();expect(globalThis.fetch).not.toHaveBeenCalled();vi.unstubAllGlobals();vi.useRealTimers();});
async function rejected(input=URL,signal?:AbortSignal):Promise<void>{
  const error=await fetchPublicHtml(input,signal).then(()=>{throw new Error('Unexpected metadata success');},value=>value as Error);
  expect(error).toBeInstanceOf(Error);expect(error.constructor.name).toBe('LinkMetadataFetchError');
  expect(error.message).not.toMatch(/weactkorea|93\.184|127\.|secret|raw upstream|https:\/\//i);
  expect(Object.keys(error).join(',')).not.toMatch(/address|url|cause/i);
}

describe('metadata IPv4-only public unicast boundary',()=>{
  it.each(['8.8.8.8','1.1.1.1',ADDRESS,'100.63.255.255','100.128.0.0','172.15.255.255','172.32.0.0','192.167.255.255','192.169.0.0','198.17.255.255','198.20.0.0','223.255.255.255'])('permits a public IPv4 address %s',address=>{
    expect(isPublicMetadataAddress(address)).toBe(true);
  });
  it.each(['','localhost','8.8.8.8 ',' 8.8.8.8','8.8.8.8\n','8.8.8.8:443','008.008.008.008','8.8.8','127.1','2130706433','0x7f000001',
    '0.0.0.0','0.255.255.255','10.0.0.0','10.255.255.255','100.64.0.0','100.127.255.255','127.0.0.1','127.255.255.255',
    '169.254.0.0','169.254.255.255','172.16.0.0','172.31.255.255','192.0.0.1','192.0.0.9','192.0.2.1','192.88.99.1',
    '192.31.196.1','192.52.193.1','192.175.48.1',
    '192.168.0.0','192.168.255.255','198.18.0.0','198.19.255.255','198.51.100.1','203.0.113.1','224.0.0.0','239.255.255.255',
    '240.0.0.0','255.255.255.255','::1','::','::ffff:93.184.216.34','::ffff:127.0.0.1','2606:4700:4700::1111','2002:7f00:1::'])('denies malformed, special, IPv6 or mapped address %s',address=>{
    expect(isPublicMetadataAddress(address)).toBe(false);
  });
});

describe('pinned credential-free HTTPS metadata transport',()=>{
  it('requests YouTube oEmbed only through its fixed JSON endpoint and validates the thumbnail host',async()=>{
    const payload={title:'위액트 구조 소식',thumbnail_url:'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',html:'<iframe src="https://evil.example/"></iframe>'};
    hops.push({headers:{'content-type':'application/json; charset=utf-8'},body:[Buffer.from(JSON.stringify(payload))]});
    expect(await fetchYoutubeOembed('abcdefghijk')).toEqual({title:'위액트 구조 소식',thumbnailUrl:'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg'});
    expect(requests).toHaveLength(1);expect(requests[0]!.options.servername).toBe('www.youtube.com');
    expect(requests[0]!.options.path).toBe('/oembed?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabcdefghijk&format=json');
    expect((requests[0]!.options.headers as Record<string,string>).Accept).toBe('application/json');
  });
  it.each(['https://evil.example/vi/abcdefghijk/hqdefault.jpg','https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg','https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg?token=x'])('omits an oEmbed thumbnail outside the exact safe path: %s',async thumbnail_url=>{
    hops.push({headers:{'content-type':'application/json'},body:[Buffer.from(JSON.stringify({title:'영상',thumbnail_url}))]});
    await expect(fetchYoutubeOembed('abcdefghijk')).resolves.toEqual({title:'영상',thumbnailUrl:null});
  });
  it('rejects unsafe video ids and never resolves their network destination',async()=>{
    await expect(fetchYoutubeOembed('../abcdefgh')).rejects.toMatchObject({name:'LinkMetadataFetchError'});
    expect(mocks.resolve4).not.toHaveBeenCalled();expect(mocks.request).not.toHaveBeenCalled();
  });
  it('rejects oEmbed redirects and non-JSON responses',async()=>{
    hops.push({status:302,headers:{location:'https://attacker.example/oembed'}});
    await expect(fetchYoutubeOembed('abcdefghijk')).rejects.toMatchObject({name:'LinkMetadataFetchError'});
    hops.push({headers:{'content-type':'text/html'}});
    await expect(fetchYoutubeOembed('lmnopqrstuv')).rejects.toMatchObject({name:'LinkMetadataFetchError'});
  });
  it('resolves A records, pins lookup, verifies TLS hostname, and sends only an anonymous GET',async()=>{
    mocks.resolve4.mockResolvedValue([ADDRESS,'8.8.8.8']);
    expect(await fetchPublicHtml(URL)).toEqual({url:URL,html:'<html><title>공식 소식</title></html>'});
    expect(mocks.resolve4).toHaveBeenCalledTimes(1);expect(mocks.resolve4.mock.calls[0]![0]).toBe('weactkorea.org');
    expect(requests).toHaveLength(1);const options=requests[0]!.options;
    expect(options.servername).toBe('weactkorea.org');expect(options.rejectUnauthorized).toBe(true);
    expect(options.checkServerIdentity).toBe(checkServerIdentity);expect(options.family).toBe(4);expect(options.autoSelectFamily).toBe(false);
    expect(options.method).toBe('GET');expect(options.agent).toBe(false);
    expect(options.maxHeaderSize).toBeLessThanOrEqual(16*1024);
    expect(options.auth).toBeUndefined();expect(options.cert).toBeUndefined();expect(options.key).toBeUndefined();
    const headers=options.headers as Record<string,string>;
    expect(Object.keys(headers).some(key=>/cookie|authorization|referer|x-wp-nonce|forwarded/i.test(key))).toBe(false);
    expect(Object.entries(headers).find(([key])=>key.toLowerCase()==='accept-encoding')?.[1]).toBe('identity');
    const lookup=options.lookup as (host:string,options:object,callback:(error:Error|null,address:unknown,family?:number)=>void)=>void;
    const result=vi.fn();lookup('weactkorea.org',{family:4},result);
    expect(result).toHaveBeenCalledWith(null,ADDRESS,4);
    const all=vi.fn();lookup('weactkorea.org',{all:true},all);expect(all).toHaveBeenCalledWith(null,[{address:ADDRESS,family:4}]);
    const wrong=vi.fn();lookup('unapproved.org',{family:4},wrong);expect(wrong.mock.calls[0]?.[0]).toBeInstanceOf(Error);
    expect(mocks.resolve4).toHaveBeenCalledTimes(1);
  });

  it.each([[],[ADDRESS,'127.0.0.1'],['10.0.0.1',ADDRESS],[ADDRESS,'::ffff:93.184.216.34'],[ADDRESS,'198.18.0.1'],['not-an-address']].map(answers=>({answers})))('rejects the entire DNS answer set before a request: %j',({answers})=>{
    mocks.resolve4.mockResolvedValue(answers);return rejected().then(()=>{expect(mocks.request).not.toHaveBeenCalled();});
  });
  it('does not expose resolver failures',async()=>{
    mocks.resolve4.mockRejectedValue(new Error('secret raw upstream https://weactkorea.org 127.0.0.1'));
    await rejected();expect(mocks.request).not.toHaveBeenCalled();
  });
  it('bounds large DNS answer sets before creating a request',async()=>{
    mocks.resolve4.mockResolvedValue(Array.from({length:33},()=>ADDRESS));await rejected();expect(mocks.request).not.toHaveBeenCalled();
  });
  it.each(['http://weactkorea.org/','https://actor:secret@weactkorea.org/','https://weactkorea.org:443/','https://127.1/','https://private.local/','https://weactkorea.org/#x'])('rejects unsafe URL before DNS: %s',input=>{
    return rejected(input).then(()=>{expect(mocks.resolve4).not.toHaveBeenCalled();expect(mocks.request).not.toHaveBeenCalled();});
  });
  it.each(['127.0.0.1','8.8.8.8','::ffff:93.184.216.34'])('rejects actual TLS peer that differs from the pin: %s',remote=>{
    hops.push({remote});return rejected();
  });
  it('rechecks peer identity before reading the response body',async()=>{hops.push({responseRemote:'127.0.0.1'});await rejected();});
  it('rejects failed TLS authorization',async()=>{hops.push({authorized:false});await rejected();});
  it('rejects a non-TLS socket',async()=>{hops.push({encrypted:false});await rejected();});
  it('rejects an unexpected remote TLS port',async()=>{hops.push({remotePort:80});await rejected();});
  it('sanitizes request errors',async()=>{hops.push({error:'secret raw upstream https://weactkorea.org 93.184.216.34'});await rejected();});
  it('rejects a response aborted before complete bytes',async()=>{hops.push({aborted:true});await rejected();});

  it('revalidates DNS and pin on each of two redirects',async()=>{
    mocks.resolve4.mockResolvedValueOnce([ADDRESS]).mockResolvedValueOnce(['8.8.8.8']).mockResolvedValueOnce(['1.1.1.1']);
    hops.push({status:302,headers:{location:'https://news.weactkorea.org/second'}},
      {remote:'8.8.8.8',status:307,headers:{location:'/final'}},{remote:'1.1.1.1'});
    const output=await fetchPublicHtml(URL);expect(output.url).toBe('https://news.weactkorea.org/final');
    expect(mocks.resolve4.mock.calls.map(call=>call[0])).toEqual(['weactkorea.org','news.weactkorea.org','news.weactkorea.org']);
    expect(requests).toHaveLength(3);
    expect(requests.map(row=>row.options.servername)).toEqual(['weactkorea.org','news.weactkorea.org','news.weactkorea.org']);
  });
  it('rejects a third redirect instead of making an unbounded request',async()=>{
    hops.push(...['/second','/third','/fourth'].map(location=>({status:302,headers:{location}})));await rejected();expect(requests).toHaveLength(3);
  });
  it.each(['http://weactkorea.org/','https://127.0.0.1/','https://private.local/','https://actor:secret@weactkorea.org/','https://weactkorea.org:443/','https://weactkorea.org/#secret'])('blocks unsafe redirect target %s',location=>{
    hops.push({status:302,headers:{location}});return rejected().then(()=>expect(requests).toHaveLength(1));
  });
  it('rejects newly private DNS after an otherwise approved redirect URL',async()=>{
    mocks.resolve4.mockResolvedValueOnce([ADDRESS]).mockResolvedValueOnce(['10.0.0.1']);hops.push({status:302,headers:{location:'https://news.weactkorea.org/'}});
    await rejected();expect(requests).toHaveLength(1);
  });

  it.each([
    {'content-type':'application/json'}, {'content-type':'text/plain'},
    {'content-type':'text/html; charset=iso-8859-1'}, {'content-type':'text/html; charset=utf-16'},
    {'content-type':'text/html','content-encoding':'gzip'}, {'content-type':'text/html','content-encoding':'br'},
    {'content-type':'text/html','content-length':String(512*1024+1)},
    {'content-type':'text/html','content-length':'1e3'},
    {'content-type':'text/html','content-length':'-1'},
    {'content-type':'text/html','content-length':['1','2']},
  ] as Record<string,string|string[]>[])('refuses unsupported or oversized declared response: %j',headers=>{hops.push({headers});return rejected();});
  it('accepts application/xhtml+xml with explicit UTF-8 and identity encoding',async()=>{
    hops.push({headers:{'content-type':'application/xhtml+xml; charset=UTF-8','content-encoding':'identity'}});expect((await fetchPublicHtml(URL)).html).toContain('공식 소식');
  });
  it('counts streaming bytes even without a Content-Length header',async()=>{
    hops.push({body:[Buffer.alloc(256*1024,65),Buffer.alloc(256*1024,66),Buffer.from('x')]});await rejected();
  });
  it('accepts the exact 512 KiB byte limit without truncating',async()=>{
    hops.push({body:[Buffer.alloc(512*1024,65)]});expect(Buffer.byteLength((await fetchPublicHtml(URL)).html)).toBe(512*1024);
  });
  it('uses fatal UTF-8 decoding instead of replacing invalid bytes',async()=>{hops.push({body:[Buffer.from([0xc3,0x28])]});await rejected();});
  it('rejects an incomplete declared byte count rather than accepting partial HTML',async()=>{
    hops.push({headers:{'content-type':'text/html','content-length':'5'},body:[Buffer.from('abc')]});await rejected();
  });
  it.each([204,304,404,503])('rejects non-200 final response status %s',status=>{hops.push({status});return rejected();});

  it('honors an already aborted signal before DNS or HTTPS',async()=>{
    const controller=new AbortController();controller.abort(new Error('secret URL'));await rejected(URL,controller.signal);
    expect(mocks.resolve4).not.toHaveBeenCalled();expect(mocks.request).not.toHaveBeenCalled();
  });
  it('aborts a pending request with only a generic error',async()=>{
    hops.push({stall:true});const controller=new AbortController();const result=rejected(URL,controller.signal);
    await vi.waitFor(()=>expect(requests).toHaveLength(1),{interval:1,timeout:100});controller.abort(new Error('secret URL'));await result;
    expect(requests[0]!.destroy).toHaveBeenCalled();
  });
  it('enforces one total deadline while DNS is pending, with no late request',async()=>{
    vi.useFakeTimers();let resolve!:(value:string[])=>void;mocks.resolve4.mockImplementation(()=>new Promise<string[]>(yes=>{resolve=yes;}));
    const result=rejected();await vi.advanceTimersByTimeAsync(5001);await result;
    resolve([ADDRESS]);await Promise.resolve();await Promise.resolve();expect(mocks.request).not.toHaveBeenCalled();
  });
  it('does not reset the total deadline after each redirect',async()=>{
    vi.useFakeTimers();hops.push({delay:2000,status:302,headers:{location:'/second'}},{delay:2000,status:302,headers:{location:'/third'}},{delay:2000});
    const result=rejected();await vi.advanceTimersByTimeAsync(5001);await result;
    expect(requests).toHaveLength(3);expect(requests[2]!.destroy).toHaveBeenCalled();
  });
});
