// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {WordPressSource} from '../src/server/wordpress-source';
import {POST,GET} from '../src/app/api/cms/[...path]/route';
import {workspaceValue} from '../src/server/source-contract';
const input={resource:'stories.rescue',title:'구조 소식',category:'rescue',mutationId:'b1421946-9047-4c01-b648-994433365967'};
const session={actorId:7,cookie:'wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac',restNonce:'abcd123456',expiresAt:Date.now()+100000};
const document={...input,id:'wp:123',source:'wordpress',sourceId:123,publicId:'c1421946-9047-4c01-b648-994433365967',status:'draft',author:'관리자',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},html:'',featuredPhoto:null};
function fixture(){vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_API_BASE_URL','http://localhost:18080');vi.stubEnv('WEACT_CMS_WRITE_ENABLED','1');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','fixture');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://localhost:18081');}
function json(value:unknown,status=200){return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});}
function request(body=JSON.stringify(input),options:{method?:string;origin?:string;type?:string;cookie?:string;query?:string}={}){
  return new Request('http://localhost:18081/api/cms/create'+(options.query??''),{method:options.method??'POST',headers:{Cookie:options.cookie??session.cookie,Origin:options.origin??'http://localhost:18081','Content-Type':options.type??'application/json'},...(options.method==='GET'?{}:{body})});
}
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('activity draft creation source and real catchall handler',()=>{
  it('sends only fixed creation fields with the server source nonce and returns safe editor detail',async()=>{
    fixture();const fetcher=vi.fn(async()=>json({...document,storageSecret:'private-storage-canary',actor:999,fixtureRun:'private-run-canary'}));
    const source=new WordPressSource('http://localhost:18080',fetcher);
    const result=await source.create({...input,title:'  구조 소식  '},session);
    expect(result.id).toBe('wp:123');expect(result.status).toBe('draft');expect(result.compatibility.editable).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/storageSecret|private-storage-canary|private-run-canary|fixtureRun|restNonce|Cookie/);
    const [url,init]=fetcher.mock.calls[0]! as unknown as [string,RequestInit];
    expect(url).toBe('http://localhost:18080/wp-json/weact/v1/next-cms/create');expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({Cookie:session.cookie,'X-WP-Nonce':session.restNonce});expect(JSON.parse(init.body as string)).toEqual(input);
    expect(init.redirect).toBe('error');expect(init.cache).toBe('no-store');
  });
  it('fails disabled writes, expired session and forged creation fields before a source mutation',async()=>{
    fixture();const fetcher=vi.fn();const source=new WordPressSource('http://localhost:18080',fetcher);
    await expect(source.create(input,{...session,expiresAt:1})).rejects.toMatchObject({code:'AUTH_REQUIRED'});
    await expect(source.create({...input,actor:99},session)).rejects.toMatchObject({code:'INVALID_REQUEST'});
    vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');await expect(new WordPressSource('http://localhost:18080',fetcher).create(input,session)).rejects.toMatchObject({code:'WRITE_DISABLED'});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([400,401,403,409,422,503])('maps source failure %i without reflecting private upstream error text',async status=>{
    fixture();const source=new WordPressSource('http://localhost:18080',async()=>json({error:'SQL private credential'},status));
    await expect(source.create(input,session)).rejects.toMatchObject({status});
    try{await source.create(input,session);}catch(error){expect(String(error)).not.toContain('SQL private');}
  });
  it.each([{resource:'stories.press'},{id:'wp:124'},{status:'publish'},{html:null},{publicId:null},{publicId:'not-uuid'}])('rejects inconsistent source detail %j',change=>{
    fixture();const source=new WordPressSource('http://localhost:18080',async()=>json({...document,...change}));
    return expect(source.create(input,session)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it('returns the original protected draft on replay without allocating or demanding an editable body',async()=>{
    fixture();const fetcher=vi.fn(async()=>json({...document,html:'<!-- protected legacy metadata --><p>기존 본문</p>',operations:{view:true,edit:false,create:false,delete:false}}));
    const result=await new WordPressSource('http://localhost:18080',fetcher).create(input,session);
    expect(result.id).toBe('wp:123');expect(result.publicId).toBe(document.publicId);expect(result.compatibility.editable).toBe(false);expect(result.operations.edit).toBe(false);expect(result.html).toBe('<p>기존 본문</p>');expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('replays the same creation UUID into the current edited draft rather than requiring the original title',async()=>{
    fixture();const fetcher=vi.fn(async()=>json({...document,title:'수정된 제목',html:'<p>추가한 본문</p>',version:'sha256:'+'b'.repeat(64)}));
    const source=new WordPressSource('http://localhost:18080',fetcher);
    for(let attempt=0;attempt<2;attempt++){
      const result=await source.create(input,session);expect(result.id).toBe('wp:123');expect(result.title).toBe('수정된 제목');expect(result.html).toBe('<p>추가한 본문</p>');expect(result.compatibility.editable).toBe(true);
    }
    expect(fetcher.mock.calls.map(call=>JSON.parse((call as unknown as [string,RequestInit])[1].body as string))).toEqual([input,input]);
  });
  it('routes a same-origin authenticated POST /api/cms/create through the actual handler',async()=>{
    fixture();const fetcher=vi.fn(async(url:string)=>url.includes('admin-post.php')?json({actor:{id:7,label:'관리자'},restNonce:session.restNonce,expiresAt:session.expiresAt}):json(document));vi.stubGlobal('fetch',fetcher);
    const response=await POST(request());expect(response.status).toBe(200);expect((await response.json()).id).toBe('wp:123');
    expect(fetcher).toHaveBeenCalledTimes(2);expect(fetcher.mock.calls[1]![0]).toBe('http://localhost:18080/wp-json/weact/v1/next-cms/create');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');expect(response.headers.get('Vary')).toBe('Cookie');
  });
  it('rejects anonymous and cross-origin creates before authentication',async()=>{
    fixture();const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
    expect((await POST(request(undefined,{cookie:''}))).status).toBe(401);
    expect((await POST(request(undefined,{origin:'https://evil.test'}))).status).toBe(403);expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([{method:'PUT'},{method:'GET'},{type:'text/plain'},{query:'?actor=99'}])('rejects wrong method/content type/query %j',async options=>{
    fixture();const fetcher=vi.fn(async()=>json({actor:{id:7,label:'관리자'},restNonce:session.restNonce,expiresAt:session.expiresAt}));vi.stubGlobal('fetch',fetcher);
    const response=options.method==='GET'?await GET(request(undefined,options)):await POST(request(undefined,options));
    expect(response.status).toBeGreaterThanOrEqual(400);expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it.each(['{','null',JSON.stringify({...input,status:'publish'}),' '.repeat(3*1024*1024+1)])('rejects invalid or overlong JSON envelope without create',async body=>{
    fixture();const fetcher=vi.fn(async()=>json({actor:{id:7,label:'관리자'},restNonce:session.restNonce,expiresAt:session.expiresAt}));vi.stubGlobal('fetch',fetcher);
    expect((await POST(request(body))).status).toBe(400);expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('exposes online source create grant only for five story resources under enabled writes',()=>{
    const resources=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].map(id=>({id,type:id.startsWith('stories.')&&id!=='stories.intro'?'stories':'page',label:id,group:'g',placement:'p',operations:{view:true,edit:true,create:true,delete:true}}));
    const data={actor:{id:7,label:'관리자'},resources,writesEnabled:true};
    expect(workspaceValue(data,true).resources.filter(r=>r.operations.create).map(r=>r.id)).toEqual(resources.slice(4).map(r=>r.id));
    expect(workspaceValue(data,false).resources.some(r=>r.operations.create)).toBe(false);
    expect(workspaceValue({...data,resources:resources.map(r=>({...r,operations:{...r.operations,create:false}}))},true).resources.some(r=>r.operations.create)).toBe(false);
  });
});
