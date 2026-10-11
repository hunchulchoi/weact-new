// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {GET,POST} from '../src/app/api/cms/[...path]/route';
const origin='https://weact-new.devfor.link';
const cookie='wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac';
const id='12345678-1234-4234-8234-123456789012',version='sha256:'+'a'.repeat(64);
const actor={id:7,label:'현재 편집자'},operations={view:true,edit:true,create:false,delete:false};
const resource={id:'stories.rescue',label:'구조 소식',group:'활동 소식',type:'stories',placement:'활동 소식',operations};
const workspace={actor,resources:[resource],writesEnabled:false,contentWriteScope:'cms'};
const before={id:'wp:10',source:'wordpress',sourceId:10,publicId:id,resource:resource.id,title:'원래 글',html:'<p>원래 본문</p>',status:'publish',category:'rescue',author:'원래 작성자',createdAt:null,modifiedAt:null,publishedAt:'2020-01-01T00:00:00Z',publicUrl:origin+'/?content='+id,version,operations};
const input={id:before.id,resource:before.resource,version,title:'수정 글',html:'<p>수정 본문</p>',category:'rescue',intent:'save',mutationId:id};
const after={...before,title:input.title,html:input.html,version:'sha256:'+'b'.repeat(64)};
function setup(){for(const [key,value] of Object.entries({WEACT_API_BASE_URL:origin,WEACT_CMS_PUBLIC_ORIGIN:origin,WEACT_CMS_WRITE_ENABLED:'0',WEACT_CMS_WRITE_SCOPE:'disabled',WEACT_CMS_CONTENT_WRITE_ENABLED:'1',WEACT_CMS_CONTENT_WRITE_SCOPE:'cms'}))vi.stubEnv(key,value);for(const key of ['WEACT_CMS_DRAFT_PILOT_ALLOW','WEACT_CMS_DRAFT_PILOT_RUN','WEACT_CMS_PRIVATE_FIXTURE','WEACT_CMS_PRIVATE_FIXTURE_RUN'])vi.stubEnv(key,undefined);}
function stubRead(status=200){let posted=false;const f=vi.fn(async(url:string,init:RequestInit)=>{
 if(url.includes('admin-post.php'))return Response.json({actor,restNonce:'abcd123456',expiresAt:Date.now()+300000});
 if(url.endsWith('/workspace'))return Response.json(workspace);
 if(init.method==='POST'){posted=true;return Response.json(status===200?after:{code:'PRIVATE_SQL',message:'PRIVATE_COOKIE'},{status});}
 return Response.json(posted?after:before);
});vi.stubGlobal('fetch',f);return f;}
function request(path='save',body:unknown=input,headers:Record<string,string>={}){return new Request(origin+'/api/cms/'+path,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});}
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('ordinary CMS catchall connects only native-authorized save',()=>{
 it.each(['save','draft'])('normalizes %s and returns the current status-preserving save-only detail',async intent=>{
  setup();const f=stubRead();const response=await POST(request('save',{...input,intent}));expect(response.status).toBe(200);const data=await response.json();expect(data).toMatchObject({id:before.id,title:input.title,html:input.html,status:'publish',author:before.author,publishedAt:before.publishedAt,editingScope:'save-only'});
  const posts=f.mock.calls.filter(([,init])=>init.method==='POST');expect(posts).toHaveLength(1);expect(posts[0]![0]).toBe(origin+'/wp-json/weact/v1/next-cms/save');expect(JSON.parse(posts[0]![1].body as string)).toEqual({...input,intent:'save'});
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');expect(response.headers.get('Vary')).toBe('Cookie');expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');expect(JSON.stringify(data)).not.toMatch(/restNonce|cookie|expiresAt/);
 });
 it.each(['publish','unpublish'])('rejects forbidden %s intent without native mutation',async intent=>{setup();const f=stubRead();expect((await POST(request('save',{...input,intent}))).status).toBe(403);expect(f.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);});
 it.each(['create','restore','trash','untrash','visibility'])('does not enable %s from content configuration',async path=>{setup();const f=stubRead();expect((await POST(request(path))).status).toBe(503);expect(f.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);});
 it('rejects featuredMedia key presence even when null',async()=>{setup();const f=stubRead();expect((await POST(request('save',{...input,featuredMedia:null}))).status).toBe(403);expect(f.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);});
 it('rejects browser actor/scope proof keys through the existing exact input decoder',async()=>{setup();const f=stubRead();expect((await POST(request('save',{...input,contentWriteScope:'cms',actorId:7}))).status).toBe(400);expect(f.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);});
 it('rejects a forged Origin before upstream access',async()=>{setup();const f=stubRead();expect((await POST(request('save',input,{Origin:'https://evil.example'}))).status).toBe(403);expect(f).not.toHaveBeenCalled();});
 it('rejects anonymous input before upstream access',async()=>{setup();const f=stubRead();expect((await POST(new Request(origin+'/api/cms/save',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)}))).status).toBe(401);expect(f).not.toHaveBeenCalled();});
 it.each([401,403,409,503])('preserves native safe error status %i and performs no automatic POST retry',async status=>{setup();const f=stubRead(status);const response=await POST(request());expect(response.status).toBe(status);expect(await response.text()).not.toMatch(/PRIVATE/);expect(f.mock.calls.filter(([,init])=>init.method==='POST')).toHaveLength(1);});
 it('returns current workspace declaration with generic writes still false',async()=>{setup();stubRead();const response=await GET(new Request(origin+'/api/cms/workspace',{headers:{Cookie:cookie}}));expect(response.status).toBe(200);expect(await response.json()).toMatchObject({writesEnabled:false,contentWriteScope:'cms',resources:[{operations:{view:true,edit:true,create:false,delete:false},bulkPublication:false}]});});
});
