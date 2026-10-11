// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {WordPressSource} from '../src/server/wordpress-source';
import {RESOURCE_IDS} from '../src/server/source-contract';

const origin='https://weact-new.devfor.link';
const cookie='wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac';
const uuid='12345678-1234-4234-8234-123456789012';
const version='sha256:'+'a'.repeat(64),nextVersion='sha256:'+'b'.repeat(64);
const actor={id:7,label:'현재 편집자'},operations={view:true,edit:true,create:true,delete:true};
const resource={id:'stories.rescue',label:'구조 소식',group:'활동 소식',type:'stories',placement:'활동 소식',operations};
const workspace={actor,writesEnabled:false,contentWriteScope:'cms',resources:[resource]};
const doc={id:'wp:10',source:'wordpress',sourceId:10,publicId:uuid,resource:resource.id,title:'가져온 제목',status:'publish',category:'rescue',author:'원래 다른 작성자',createdAt:'2020-01-01T00:00:00Z',modifiedAt:'2020-01-02T00:00:00Z',publishedAt:'2019-12-01T00:00:00Z',publicUrl:origin+'/?content='+uuid,version,operations,html:'<p>원래 본문</p>',featuredPhoto:null,lifecycle:{publish:true,unpublish:true},trash:{trash:true,untrash:true},visibility:{private:true,draft:true,schedule:true,cancelSchedule:true}};
const input={id:doc.id,resource:doc.resource,version,title:'수정 제목',html:'<p>수정 본문</p>',category:'rescue',intent:'save',mutationId:uuid};
const saved={...doc,title:input.title,html:input.html,version:nextVersion,modifiedAt:'2026-10-11T00:00:00Z'};
const auth=()=>({actor,restNonce:'abcd123456',expiresAt:Date.now()+300000});
function setup(enabled=true){for(const [key,value] of Object.entries({WEACT_API_BASE_URL:origin,WEACT_CMS_PUBLIC_ORIGIN:origin,WEACT_CMS_WRITE_ENABLED:'0',WEACT_CMS_WRITE_SCOPE:'disabled',WEACT_CMS_CONTENT_WRITE_ENABLED:enabled?'1':'0'}))vi.stubEnv(key,value);vi.stubEnv('WEACT_CMS_CONTENT_WRITE_SCOPE',enabled?'cms':undefined);for(const key of ['WEACT_CMS_DRAFT_PILOT_ALLOW','WEACT_CMS_DRAFT_PILOT_RUN','WEACT_CMS_PRIVATE_FIXTURE','WEACT_CMS_PRIVATE_FIXTURE_RUN'])vi.stubEnv(key,undefined);}
function fixture(options:{before?:unknown;after?:unknown;result?:unknown;workspace?:unknown;postStatus?:number;afterAuth?:unknown}={}){
 let posted=false;const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
  if(url.includes('admin-post.php'))return Response.json(posted?(options.afterAuth??auth()):auth());
  if(url.endsWith('/workspace'))return Response.json(options.workspace??workspace);
  if(init.method==='POST'){posted=true;return Response.json(options.result??saved,{status:options.postStatus??200});}
  return Response.json(posted?(options.after??saved):(options.before??doc));
 });return {fetcher,source:new WordPressSource(origin,fetcher)};
}
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();vi.useRealTimers();});

describe('ordinary content save-only adapter uses current native object authority',()=>{
 it('returns only edit authority and save-only scope for the native-declared current detail',async()=>{
  setup();const {source}=fixture();const session=await source.authenticate(cookie);
  const w=await source.workspace(session);expect(w.writesEnabled).toBe(false);expect(w).toHaveProperty('contentWriteScope','cms');expect(w.resources[0]!.operations).toEqual({view:true,edit:true,create:false,delete:false});expect(w.resources[0]).toHaveProperty('bulkPublication',false);
  const d=await source.detail(session,doc.resource,doc.id);expect(d.compatibility.editable).toBe(true);expect(d).toHaveProperty('editingScope','save-only');expect(d.operations).toEqual({view:true,edit:true,create:false,delete:false});expect(d.lifecycle).toEqual({publish:false,unpublish:false});expect(d.trash).toEqual({trash:false,untrash:false});expect(Object.values(d.visibility!)).toEqual([false,false,false,false]);
 });
 it('saves another native author’s published article without granting publication transitions',async()=>{
  setup();const {source,fetcher}=fixture();const session=await source.authenticate(cookie);const d=await source.save(input,session);
  expect(d).toMatchObject({id:doc.id,version:nextVersion,title:input.title,html:input.html,status:'publish',author:doc.author,publicId:doc.publicId,publishedAt:doc.publishedAt,createdAt:doc.createdAt,editingScope:'save-only'});
  const posts=fetcher.mock.calls.filter(([,init])=>init.method==='POST');expect(posts).toHaveLength(1);expect(posts[0]![0]).toBe(origin+'/wp-json/weact/v1/next-cms/save');expect(JSON.parse(posts[0]![1].body as string)).toEqual(input);expect(posts[0]![1].headers).toMatchObject({Cookie:cookie,'X-WP-Nonce':'abcd123456'});
  expect(d.operations.create).toBe(false);expect(d.operations.delete).toBe(false);expect(d.lifecycle).toEqual({publish:false,unpublish:false});expect(JSON.stringify(d)).not.toMatch(/restNonce|cookie|expiresAt|contentWriteScope/);
 });
 it('normalizes the old temporary-save intent to native save while retaining draft status',async()=>{
  setup();const before={...doc,status:'draft',publicUrl:null},after={...saved,status:'draft',publicUrl:null};const {source,fetcher}=fixture({before,result:after,after});const session=await source.authenticate(cookie);
  await expect(source.save({...input,intent:'draft'},session)).resolves.toMatchObject({status:'draft'});
  expect(JSON.parse(fetcher.mock.calls.find(([,init])=>init.method==='POST')![1].body as string).intent).toBe('save');
 });
 it.each(RESOURCE_IDS)('uses the same authority and preserves category for the existing %s resource',async id=>{
  setup();const story=id.startsWith('stories.')&&id!=='stories.intro',category=story?id.slice(8):null;
  const w={...workspace,resources:[{...resource,id,type:story?'stories':'page'}]};
  const publicUrl=story?doc.publicUrl:origin+'/?view='+(id==='stories.intro'?'stories':id);
  const before={...doc,resource:id,category,publicUrl},result={...saved,resource:id,category,publicUrl};
  const {source,fetcher}=fixture({workspace:w,before,result,after:result});const session=await source.authenticate(cookie);
  await expect(source.save({...input,resource:id,category},session)).resolves.toMatchObject({resource:id,category,status:doc.status,author:doc.author,publicUrl,editingScope:'save-only'});
  expect(fetcher.mock.calls.filter(([,init])=>init.method==='POST')).toHaveLength(1);
 });
 it('narrows list actions to current native edit flags and draft/publish statuses only',async()=>{
  setup();const items=[doc,{...doc,id:'wp:11',sourceId:11,status:'draft',publicUrl:null},{...doc,id:'wp:12',sourceId:12,status:'private',publicUrl:null},{...doc,id:'wp:13',sourceId:13,operations:{...operations,edit:false}}];
  const f=vi.fn(async(url:string,_init:RequestInit)=>Response.json(url.includes('admin-post.php')?auth():url.endsWith('/workspace')?workspace:{items,total:4,page:1,perPage:20,hasMore:false}));
  const source=new WordPressSource(origin,f),session=await source.authenticate(cookie),page=await source.items(session,{resource:doc.resource,q:'',status:'all',sort:'modified_desc',page:1,perPage:20});
  expect(page.items.map(i=>i.operations.edit)).toEqual([true,true,false,false]);expect(page.items.every(i=>!i.operations.create&&!i.operations.delete)).toBe(true);
 });
 it.each(['publish','unpublish'])('refuses %s before native POST',async intent=>{
  setup();const {source,fetcher}=fixture();const session=await source.authenticate(cookie);await expect(source.save({...input,intent},session)).rejects.toMatchObject({code:'FORBIDDEN',status:403});expect(fetcher.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it.each([null,{}])('refuses any featuredMedia key, including %j',async featuredMedia=>{
  setup();const {source,fetcher}=fixture();const session=await source.authenticate(cookie);await expect(source.save({...input,featuredMedia},session)).rejects.toMatchObject({status:403});expect(fetcher.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it('does not grant editing when config is OFF despite native declaration and edit flags',async()=>{
  setup(false);const {source,fetcher}=fixture();const session=await source.authenticate(cookie);const w=await source.workspace(session);expect(w).not.toHaveProperty('contentWriteScope');const d=await source.detail(session,doc.resource,doc.id);expect(d.operations.edit).toBe(false);expect(d).not.toHaveProperty('editingScope');await expect(source.save(input,session)).rejects.toMatchObject({code:'WRITE_DISABLED'});expect(fetcher.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it('keeps the ordinary session readonly when the native workspace omits its transport declaration',async()=>{
  setup();const {source,fetcher}=fixture({workspace:{...workspace,contentWriteScope:undefined}});const session=await source.authenticate(cookie);expect((await source.detail(session,doc.resource,doc.id)).operations.edit).toBe(false);await expect(source.save(input,session)).rejects.toMatchObject({code:'WRITE_DISABLED'});expect(fetcher.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it.each(['fixture',null,1])('rejects malformed native scope %j rather than opening a transport',async contentWriteScope=>{
  setup();const {source}=fixture({workspace:{...workspace,contentWriteScope}});const session=await source.authenticate(cookie);await expect(source.workspace(session)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it.each([{operations:{...operations,edit:false}},{html:'<!-- unsupported original -->'},{status:'private'},{status:'future'},{status:'trash'}])('refuses current readonly/unsupported owner %j without POST',async change=>{
  setup();const {source,fetcher}=fixture({before:{...doc,...change}});const session=await source.authenticate(cookie);await expect(source.save(input,session)).rejects.toMatchObject({status:403});expect(fetcher.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it.each([{id:'wp:11',sourceId:11},{resource:'stories.press',category:'press'}])('rejects the wrong preflight identity %j without POST',async change=>{
  setup();const {source,fetcher}=fixture({before:{...doc,...change}});const session=await source.authenticate(cookie);await expect(source.save(input,session)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(fetcher.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it.each([{status:'draft',publicUrl:null},{author:'바뀐 작성자'},{publicId:'22345678-1234-4234-8234-123456789012'},{publishedAt:'2026-10-11T00:00:00Z'},{createdAt:null},{version},{title:'다른 제목'},{html:'<p>다른 본문</p>'}])('does not return a saved projection that changed identity or submitted content %j',async change=>{
  setup();const result={...saved,...change};const {source}=fixture({result,after:result});const session=await source.authenticate(cookie);await expect(source.save(input,session)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it('keeps native replay arbitration when the preflight already shows the result version',async()=>{
  setup();const {source,fetcher}=fixture({before:saved});const session=await source.authenticate(cookie);await expect(source.save(input,session)).resolves.toMatchObject({version:nextVersion});expect(fetcher.mock.calls.filter(([,init])=>init.method==='POST')).toHaveLength(1);
 });
 it.each([409,503])('maps native status %i without retrying POST or exposing private errors',async postStatus=>{
  setup();const {source,fetcher}=fixture({postStatus,result:{message:'PRIVATE_SQL',cookie:'PRIVATE_COOKIE'}});const session=await source.authenticate(cookie);try{await source.save(input,session);expect.fail('must reject');}catch(error){expect(error).toMatchObject({status:postStatus});expect(String(error)).not.toMatch(/PRIVATE/);}expect(fetcher.mock.calls.filter(([,init])=>init.method==='POST')).toHaveLength(1);
 });
 it('fails closed on a changed actor after the POST',async()=>{
  setup();const {source}=fixture({afterAuth:{...auth(),actor:{...actor,id:8}}});const session=await source.authenticate(cookie);await expect(source.save(input,session)).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('rejects a claimed different actor after fresh native authentication before POST',async()=>{
  setup();const {source,fetcher}=fixture();const session=await source.authenticate(cookie);await expect(source.save(input,{...session,actorId:8})).rejects.toMatchObject({code:'FORBIDDEN'});expect(fetcher.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it.each([401,403])('does not return content after a final native session error %i',async status=>{
  setup();let posted=false;const f=vi.fn(async(url:string,init:RequestInit)=>{if(url.includes('admin-post.php'))return Response.json(posted?{message:'PRIVATE_SOURCE'}:auth(),{status:posted?status:200});if(url.endsWith('/workspace'))return Response.json(workspace);if(init.method==='POST'){posted=true;return Response.json(saved);}return Response.json(doc);});
  const source=new WordPressSource(origin,f),session=await source.authenticate(cookie);try{await source.save(input,session);expect.fail('must refuse');}catch(error){expect(error).toMatchObject({status});expect(String(error)).not.toContain('PRIVATE_SOURCE');}expect(f.mock.calls.filter(([,init])=>init.method==='POST')).toHaveLength(1);
 });
 it('rejects late native mode withdrawal without returning its saved body',async()=>{
  setup();let posted=false;const f=vi.fn(async(url:string,init:RequestInit)=>{if(url.includes('admin-post.php'))return Response.json(auth());if(url.endsWith('/workspace'))return Response.json({...workspace,contentWriteScope:posted?undefined:'cms'});if(init.method==='POST'){posted=true;return Response.json(saved);}return Response.json(doc);});
  const source=new WordPressSource(origin,f),session=await source.authenticate(cookie);await expect(source.save(input,session)).rejects.toMatchObject({code:'WRITE_DISABLED',status:503});expect(f.mock.calls.filter(([,init])=>init.method==='POST')).toHaveLength(1);
 });
 it('bounds a stalled preflight and never posts when its ignored-abort response arrives late',async()=>{
  setup();vi.useFakeTimers();let finish!:(value:Response)=>void;let signal!:AbortSignal;
  const f=vi.fn(async(url:string,init:RequestInit)=>{if(url.includes('admin-post.php'))return Response.json(auth());if(url.endsWith('/workspace'))return Response.json(workspace);signal=init.signal!;return new Promise<Response>(resolve=>{finish=resolve;});});
  const source=new WordPressSource(origin,f),session=await source.authenticate(cookie),pending=source.save(input,session);const rejection=expect(pending).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  await vi.advanceTimersByTimeAsync(5001);await rejection;expect(signal.aborted).toBe(true);finish(Response.json(doc));await vi.advanceTimersByTimeAsync(0);expect(f.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it('does not return saved data after current object edit authority is revoked',async()=>{
  setup();const {source}=fixture({after:{...saved,operations:{...operations,edit:false}}});const session=await source.authenticate(cookie);await expect(source.save(input,session)).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('rejects a different final version instead of a stale saved response',async()=>{
  setup();const {source}=fixture({after:{...saved,version:'sha256:'+'c'.repeat(64)}});const session=await source.authenticate(cookie);await expect(source.save(input,session)).rejects.toMatchObject({code:'CONFLICT'});
 });
 it.each(['create','restore','trash','untrash','visibility'] as const)('keeps %s globally disabled before any request',async method=>{
  setup();const {source,fetcher}=fixture();await expect(source[method]({})).rejects.toMatchObject({code:'WRITE_DISABLED'});expect(fetcher).not.toHaveBeenCalled();
 });
});
