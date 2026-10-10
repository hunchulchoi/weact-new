// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {requestLinkMetadata} from '../src/lib/link-metadata-client';
import {EditorRequestError} from '../src/lib/editor/request-error';
const input={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64),url:'https://weactkorea.org/news'};
const result={url:input.url,title:'구조 소식 &amp; “함께” 🐶',description:'공식 구조 소식입니다.',source:'weactkorea.org',provider:'web',videoId:null,fetchedAt:'2026-10-10T06:00:00.000Z'};
let fetch:ReturnType<typeof vi.fn>;
beforeEach(()=>{vi.useRealTimers();fetch=vi.fn(async()=>response(result));vi.stubGlobal('fetch',fetch);});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.useRealTimers();});
function response(value:unknown,status=200):Response{return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});}
function signal():AbortSignal{return new AbortController().signal;}
async function unavailable(operation:Promise<unknown>,code='SOURCE_UNAVAILABLE'):Promise<void>{
  const error=await operation.then(()=>{throw new Error('Unexpected client metadata success');},error=>error);
  expect(error).toBeInstanceOf(EditorRequestError);expect(error.code).toBe(code);
  expect(error.message).not.toMatch(/secret|weactkorea|actor-cookie|raw upstream|https:\/\//i);
  expect(error.cause).toBeUndefined();
}
function call(value:unknown=input,abort=signal()){
  return requestLinkMetadata(value as Parameters<typeof requestLinkMetadata>[0],abort);
}

describe('link metadata client response security',()=>{
  it('uses one fixed same-origin POST with exact identity JSON and no forwarded credentials',async()=>{
    const controller=new AbortController();expect(await call(input,controller.signal)).toEqual(result);
    expect(fetch).toHaveBeenCalledTimes(1);const [url,init]=fetch.mock.calls[0] as unknown as [string,RequestInit];
    expect(url).toBe('/api/cms/link-metadata');expect(init.method).toBe('POST');
    expect(init.credentials).toBe('same-origin');expect(init.cache).toBe('no-store');expect(init.redirect).toBe('error');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const headers=new Headers(init.headers);expect(headers.get('Content-Type')).toMatch(/^application\/json/i);
    for(const key of ['Cookie','Authorization','X-WP-Nonce','Referer','Forwarded'])expect(headers.has(key)).toBe(false);
    expect(JSON.parse(init.body as string)).toEqual(input);
  });
  it('accepts a distinct final public URL only with its exact derived identity',async()=>{
    const final={...result,url:'https://news.weactkorea.org/final',source:'news.weactkorea.org'};fetch.mockResolvedValue(response(final));
    expect(await call()).toEqual(final);
  });
  it('accepts null optional metadata without inventing title or description',async()=>{
    const final={...result,title:null,description:null};fetch.mockResolvedValue(response(final));expect(await call()).toEqual(final);
  });
  it('accepts exact YouTube identity but returns no embed/image data',async()=>{
    const final={...result,url:'https://www.youtube.com/watch?v=AbCdEfGhI_1',source:'www.youtube.com',provider:'youtube',videoId:'AbCdEfGhI_1'};
    fetch.mockResolvedValue(response(final));const received=await call();expect(received).toEqual(final);
    expect(Object.keys(received).sort()).toEqual(Object.keys(result).sort());
  });
  it.each([
    null,[],{}, {...result,html:'<script>secret</script>'},{...result,image:'https://secret.org/pixel'},
    {...result,restNonce:'actor-cookie'},{...result,source:'attacker.org'},
    {...result,url:'http://weactkorea.org/news'}, {...result,url:'https://weactkorea.org:443/news'},
    {...result,url:'https://actor:secret@weactkorea.org/news'}, {...result,url:'https://127.0.0.1/news',source:'127.0.0.1'},
    {...result,url:'https://private.local/news',source:'private.local'}, {...result,url:input.url+'#fragment'},
    {...result,url:'https://WEACTKOREA.ORG/news'}, {...result,url:'https://weactkorea.org/a/../news'},
    {...result,provider:'youtube'}, {...result,provider:'web',videoId:'AbCdEfGhI_1'},
    {...result,provider:'other'}, {...result,videoId:1},
    {...result,title:''}, {...result,title:'x'.repeat(301)}, {...result,title:' 前後 '},
    {...result,title:'繰り返し  空白'}, {...result,title:'e\u0301'}, {...result,title:'<script>secret</script>'},
    {...result,title:'bad\ntext'}, {...result,title:'bad\u0000text'}, {...result,title:'bad\u0080text'},
    {...result,title:'bad\u202etext'}, {...result,title:'\ud800'}, {...result,title:'[gallery]'},
    {...result,description:''}, {...result,description:'x'.repeat(501)}, {...result,description:'bad\ttext'},
    {...result,description:'<img src=secret>'}, {...result,description:'bad\ufffdtext'},
    {...result,fetchedAt:'not-a-date'}, {...result,fetchedAt:'2026-02-30T06:00:00.000Z'},
    {...result,fetchedAt:'2026-10-10T06:00:00Z'}, {...result,fetchedAt:0},
    {...result,url:'https://youtu.be/AbCdEfGhI_1',source:'youtu.be',provider:'youtube',videoId:'AbCdEfGhI_1'},
  ])('refuses untrusted or noncanonical metadata rather than repairing it: %#',async value=>{
    fetch.mockResolvedValue(response(value));await unavailable(call());
  });
  it('refuses missing fields and does not accept inherited JSON identity',async()=>{
    const {fetchedAt:_,...missing}=result;fetch.mockResolvedValue(response(missing));await unavailable(call());
    const {url:__,...missingUrl}=result;fetch.mockResolvedValue(response(missingUrl));await unavailable(call());
  });
  it('rejects duplicate JSON fields before JSON.parse can choose an attacker value',async()=>{
    const raw=JSON.stringify(result).replace('"url":','"url":"https://secret.org/","url":');
    fetch.mockResolvedValue(new Response(raw,{headers:{'Content-Type':'application/json'}}));await unavailable(call());
  });
  it('rejects escaped duplicate keys and nested error-code duplicates',async()=>{
    const raw=JSON.stringify(result).replace('"url":','"\\u0075rl":"https://secret.org/","url":');
    fetch.mockResolvedValue(new Response(raw,{headers:{'Content-Type':'application/json'}}));await unavailable(call());
    fetch.mockResolvedValue(new Response('{"error":{"code":"secret","code":"FORBIDDEN","message":"secret"}}',{status:403,headers:{'Content-Type':'application/json'}}));await unavailable(call());
  });
  it('rejects a redirected response even if it contains valid-looking metadata',async()=>{
    const value=response(result);Object.defineProperty(value,'redirected',{value:true});fetch.mockResolvedValue(value);await unavailable(call());
  });
  it.each([201,202,204,206,301,302,307,308])('does not accept a non-200 success or redirect status %s',async status=>{
    fetch.mockResolvedValue(status===204?new Response(null,{status}):response(result,status));await unavailable(call());
  });
  it('does not expose network errors or raw server messages',async()=>{
    fetch.mockRejectedValue(new Error('secret actor-cookie https://weactkorea.org raw upstream'));await unavailable(call());
    fetch.mockResolvedValue(response({error:{code:'SOURCE_UNAVAILABLE',message:'secret actor-cookie https://weactkorea.org raw upstream'}},503));await unavailable(call());
  });
  it.each([
    [400,'INVALID_REQUEST'],[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[404,'NOT_FOUND'],[409,'CONFLICT'],
    [422,'UNSUPPORTED_CONTENT'],[429,'RATE_LIMITED'],[503,'SOURCE_UNAVAILABLE'],[503,'WRITE_DISABLED'],
  ] as [number,string][])('recognizes only a safe status/code pair %s/%s',async(status,code)=>{
    fetch.mockResolvedValue(response({error:{code,message:'secret raw upstream'}},status));await unavailable(call(),code);
  });
  it.each([[403,'CONFLICT'],[409,'AUTH_REQUIRED'],[401,'FORBIDDEN'],[503,'FORBIDDEN'],[422,'LINK_METADATA_UNAVAILABLE'],[503,'LINK_METADATA_UNAVAILABLE'],[429,'raw secret'],[500,'SOURCE_UNAVAILABLE']] as [number,string][])('maps mismatched or unknown status/code safely %s/%s',async(status,code)=>{
    fetch.mockResolvedValue(response({error:{code,message:'secret raw upstream'}},status));await unavailable(call());
  });
});

describe('link metadata client bounded body, deadline and cancellation',()=>{
  it('refuses a declared oversized body without requesting any chunks',async()=>{
    let pulls=0;const body=new ReadableStream<Uint8Array>({pull(){pulls++;}});
    fetch.mockResolvedValue(new Response(body,{headers:{'Content-Type':'application/json','Content-Length':'8193'}}));
    await unavailable(call());expect(pulls).toBeLessThanOrEqual(1);
  });
  it('counts streaming bytes and cancels overflow even when no Content-Length is given',async()=>{
    const cancel=vi.fn();const body=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new Uint8Array(4096));controller.enqueue(new Uint8Array(4097));},cancel});
    fetch.mockResolvedValue(new Response(body,{headers:{'Content-Type':'application/json'}}));await unavailable(call());expect(cancel).toHaveBeenCalled();
  });
  it('uses the byte bound, including multibyte characters, rather than a string length bound',async()=>{
    fetch.mockResolvedValue(new Response('가'.repeat(3000),{headers:{'Content-Type':'application/json'}}));await unavailable(call());
  });
  it('accepts exactly 8192 bytes of valid padded JSON without truncation',async()=>{
    const raw=JSON.stringify(result),padding=8192-Buffer.byteLength(raw,'utf8');
    fetch.mockResolvedValue(new Response(raw+' '.repeat(padding),{headers:{'Content-Type':'application/json','Content-Length':'8192'}}));expect(await call()).toEqual(result);
  });
  it('decodes UTF-8 fatally and refuses malformed JSON or MIME',async()=>{
    for(const value of [new Response(new Uint8Array([0xc3,0x28]),{headers:{'Content-Type':'application/json'}}),
      new Response('{',{headers:{'Content-Type':'application/json'}}),
      new Response(JSON.stringify(result),{headers:{'Content-Type':'text/html'}})]){
      fetch.mockResolvedValue(value);await unavailable(call());
    }
  });
  it('rejects a missing response body',async()=>{fetch.mockResolvedValue(new Response(null,{status:200,headers:{'Content-Type':'application/json'}}));await unavailable(call());});
  it.each(['-1','1e3','8192junk','1, 2','9007199254740992'])('rejects a malformed or excessive Content-Length declaration %s',async length=>{
    fetch.mockResolvedValue(new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json','Content-Length':length}}));await unavailable(call());
  });
  it('reads bounded chunks rather than invoking unbounded text/json convenience methods',async()=>{
    const value=response(result),text=vi.spyOn(value,'text'),json=vi.spyOn(value,'json');fetch.mockResolvedValue(value);
    expect(await call()).toEqual(result);expect(text).not.toHaveBeenCalled();expect(json).not.toHaveBeenCalled();
  });
  it('rejects an already aborted caller without invoking fetch',async()=>{
    const controller=new AbortController();controller.abort(new Error('secret actor-cookie'));await unavailable(call(input,controller.signal));expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects a caller abort while body read remains unresolved; cancel need not settle',async()=>{
    const controller=new AbortController(),cancel=vi.fn(()=>new Promise<void>(()=>{}));
    const body=new ReadableStream<Uint8Array>({pull(){return new Promise<void>(()=>{});},cancel});
    fetch.mockResolvedValue(new Response(body,{headers:{'Content-Type':'application/json'}}));
    const operation=unavailable(call(input,controller.signal));await Promise.resolve();await Promise.resolve();controller.abort();await operation;
    expect(cancel).toHaveBeenCalled();
  });
  it('settles cancellation even if a mocked fetch promise ignores the abort signal',async()=>{
    const controller=new AbortController();fetch.mockImplementation(()=>new Promise<Response>(()=>{}));
    const operation=unavailable(call(input,controller.signal));controller.abort(new Error('secret cookie'));await operation;
    expect((fetch.mock.calls[0]![1] as RequestInit).signal?.aborted).toBe(true);
  });
  it('enforces one 20-second deadline while a body stalls',async()=>{
    vi.useFakeTimers();const timeout=vi.spyOn(AbortSignal,'timeout').mockImplementation(ms=>{
      const controller=new AbortController();setTimeout(()=>controller.abort(),ms);return controller.signal;
    });
    const cancel=vi.fn();const body=new ReadableStream<Uint8Array>({pull(){return new Promise<void>(()=>{});},cancel});
    fetch.mockResolvedValue(new Response(body,{headers:{'Content-Type':'application/json'}}));const operation=unavailable(call());
    await vi.advanceTimersByTimeAsync(20001);await operation;expect(cancel).toHaveBeenCalled();expect(timeout).toHaveBeenCalledWith(20000);
  });
});

describe('metadata client input identity is exact before fetch',()=>{
  it.each([null,[],{...input,actorId:1},{...input,id:'wp:01'},{...input,id:'wp:9007199254740992'},
    {...input,resource:'unknown'},{...input,version:'sha256:'+'A'.repeat(64)},{...input,url:'http://weactkorea.org/news'},
    {...input,url:'https://weactkorea.org:443/news'},{...input,url:'https://actor:secret@weactkorea.org/news'},
    {...input,url:'https://127.0.0.1/news'},Object.assign(Object.create({resource:'stories.rescue'}),{id:input.id,version:input.version,url:input.url})])('does not send invalid or inherited input %#',async value=>{
    await unavailable(call(value),'INVALID_REQUEST');expect(fetch).not.toHaveBeenCalled();
  });
});
