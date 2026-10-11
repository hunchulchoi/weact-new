// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {loadConfig} from '../src/server/config';
import {WordPressSource} from '../src/server/wordpress-source';
import {POST} from '../src/app/api/cms/[...path]/route';
const origin='http://weact-new-nginx-1',publicOrigin='https://weact-new.devfor.link';
const run='d1421946-9047-4c01-b648-994433365967';
const cookie='wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac';
const expiresAt=()=>Date.now()+300000;
const proof=()=>({version:1,actorId:7,run,resource:'stories.rescue',expiresAt:expiresAt()});
const auth=(draftPilot:unknown=proof())=>({actor:{id:7,label:'시험 계정'},restNonce:'abcd123456',expiresAt:Date.now()+1800000,...(draftPilot===undefined?{}:{draftPilot})});
const create={resource:'stories.rescue',title:'시험 초안',category:'rescue',mutationId:'b1421946-9047-4c01-b648-994433365967'};
const doc={...create,id:'wp:123',source:'wordpress',sourceId:123,publicId:'c1421946-9047-4c01-b648-994433365967',status:'draft',author:'시험 계정',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:true},html:'<p>시험 본문</p>',featuredPhoto:null,lifecycle:{publish:true,unpublish:true},trash:{trash:true,untrash:true},visibility:{private:true,draft:true,schedule:true,cancelSchedule:true}};
const save={id:doc.id,resource:create.resource,version:doc.version,title:doc.title,html:'<p>저장 시험</p><table><tbody><tr><td>표</td></tr></tbody></table>',category:'rescue',intent:'save',mutationId:create.mutationId};
function env(){return {WEACT_API_BASE_URL:origin,WEACT_CMS_ALLOW_STAGE_HTTP:'1',WEACT_CMS_PUBLIC_ORIGIN:publicOrigin,WEACT_CMS_WRITE_ENABLED:'0',WEACT_CMS_WRITE_SCOPE:'disabled',WEACT_CMS_DRAFT_PILOT_ALLOW:'1',WEACT_CMS_DRAFT_PILOT_RUN:run};}
function setup(){for(const [k,v] of Object.entries(env()))vi.stubEnv(k,v);}
function json(value:unknown){return Response.json(value);}
function fetcher(authValue=auth(),document:unknown=doc){return vi.fn(async(url:string)=>json(url.includes('admin-post.php')?authValue:document));}
function request(path:string,input:unknown,headers:Record<string,string>={}){return new Request(publicOrigin+'/api/cms/'+path,{method:'POST',headers:{Cookie:cookie,Origin:publicOrigin,'Content-Type':'application/json',...headers},body:JSON.stringify(input)});}
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.useRealTimers();});
describe('owned public draft pilot, with global writes disabled',()=>{
 it('configures a separate pilot without opening the global write gate',()=>{expect(loadConfig(env())).toMatchObject({writesEnabled:false,draftPilotRun:run});});
 it.each([{WEACT_CMS_DRAFT_PILOT_RUN:undefined},{WEACT_CMS_DRAFT_PILOT_ALLOW:undefined},{WEACT_CMS_DRAFT_PILOT_RUN:run.toUpperCase()},{WEACT_CMS_DRAFT_PILOT_RUN:'d1421946-9047-1c01-b648-994433365967'},{WEACT_CMS_WRITE_SCOPE:'fixture'},{WEACT_CMS_WRITE_ENABLED:'1'},{WEACT_API_BASE_URL:publicOrigin},{WEACT_CMS_PUBLIC_ORIGIN:'http://localhost:18081'},{WEACT_CMS_DRAFT_PILOT_ALLOW:'yes'}])('rejects incomplete or broad pilot config %j',change=>{expect(()=>loadConfig({...env(),...change})).toThrow();});
 it.each(['save','create'])('authenticates a native proof and sends only %s draft request',async operation=>{
  setup();const f=fetcher();const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);
  const result=operation==='save'?await source.save(save,session):await source.create(create,session);
  expect(result.compatibility.editable).toBe(true);expect(result.operations.delete).toBe(false);
  expect(result.lifecycle).toEqual({publish:false,unpublish:false});expect(result.trash).toEqual({trash:false,untrash:false});expect(Object.values(result.visibility!)).toEqual([false,false,false,false]);
  expect(JSON.stringify(result)).not.toMatch(/draftPilot|restNonce|cookie|actorId|expiresAt|d1421946/);
  expect(f).toHaveBeenCalledTimes(2);expect(f.mock.calls[1]![0]).toBe(origin+'/wp-json/weact/v1/next-cms/'+operation);
 });
 it.each([null,{...proof(),actorId:8},{...proof(),run:'a1421946-9047-4c01-b648-994433365967'},{...proof(),resource:'stories.press'},{...proof(),expiresAt:1},{...proof(),expiresAt:Date.now()+1900000},{...proof(),version:2},{...proof(),secret:'private'}])('rejects malformed source attestation %j',async value=>{setup();const f=fetcher(auth(value));await expect(new WordPressSource(origin,f).authenticate(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(f).toHaveBeenCalledTimes(1);});
 it('keeps ordinary signed actors readonly when the source omits attestation',async()=>{setup();const f=fetcher({...auth(),draftPilot:undefined});const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);await expect(source.create(create,session)).rejects.toMatchObject({code:'WRITE_DISABLED'});expect(f).toHaveBeenCalledTimes(1);});
 it('does not accept constructed or serialized source sessions as pilot authority',async()=>{setup();const f=fetcher();const source=new WordPressSource(origin,f);const issued=await source.authenticate(cookie);for(const session of [{...issued},JSON.parse(JSON.stringify(issued)),{actorId:7,cookie,restNonce:'abcd123456',expiresAt:expiresAt(),draftPilot:proof()}])await expect(source.save(save,session)).rejects.toMatchObject({code:'WRITE_DISABLED'});expect(f).toHaveBeenCalledTimes(1);});
 it.each(['publish','unpublish'])('rejects %s intent before source mutation',async intent=>{setup();const f=fetcher();const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);await expect(source.save({...save,intent},session)).rejects.toMatchObject({code:'FORBIDDEN'});expect(f).toHaveBeenCalledTimes(1);});
 it('canonicalizes the existing draft editor save intent to a native state-preserving save',async()=>{setup();const f=fetcher();const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);await expect(source.save({...save,intent:'draft'},session)).resolves.toMatchObject({status:'draft'});const init=f.mock.calls[1] as unknown as [string,RequestInit];expect(JSON.parse(init[1].body as string).intent).toBe('save');});
 it.each(['stories.press','about'])('rejects cross-resource %s write',async resource=>{setup();const f=fetcher();const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);await expect(source.create({...create,resource,category:resource==='about'?null:'press'},session)).rejects.toMatchObject({code:resource==='about'?'INVALID_REQUEST':'FORBIDDEN'});expect(f).toHaveBeenCalledTimes(1);});
 it.each(['restore','trash','untrash','visibility'] as const)('keeps %s transition globally disabled',async method=>{setup();const f=fetcher();const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);await expect(source[method]({},session)).rejects.toMatchObject({code:'WRITE_DISABLED'});expect(f).toHaveBeenCalledTimes(1);});
 it('expires the attestation independently of the signed native session',async()=>{setup();vi.useFakeTimers();const f=fetcher();const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);vi.advanceTimersByTime(300001);await expect(source.create(create,session)).rejects.toMatchObject({code:'WRITE_DISABLED'});expect(f).toHaveBeenCalledTimes(1);});
 it('allows only rescue draft editing in workspace/list/detail and keeps all lifecycle gates closed',async()=>{
  setup();const workspace={actor:{id:7,label:'시험 계정'},writesEnabled:true,resources:[{id:'stories.rescue',type:'stories',label:'구조 소식',group:'소식',placement:'활동',operations:{view:true,edit:true,create:true,delete:true}}]};
  const f=vi.fn(async(url:string)=>json(url.includes('admin-post.php')?auth():url.includes('workspace')?workspace:url.includes('items')?{items:[doc,{...doc,id:'wp:124',sourceId:124,status:'publish'}],total:2,page:1,perPage:20,hasMore:false}:doc));
  const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);
  const w=await source.workspace(session);expect(w.writesEnabled).toBe(true);expect(w.resources[0]!.operations).toEqual({view:true,edit:true,create:true,delete:false});
  const list=await source.items(session,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'});expect(list.items.map(i=>i.operations.edit)).toEqual([true,false]);expect(list.items.every(i=>!i.operations.delete)).toBe(true);
  expect((await source.detail(session,'stories.rescue','wp:123')).compatibility.editable).toBe(true);
 });
 it.each(['save','create'])('actual catchall enables only owned %s over HTTPS',async operation=>{setup();const f=fetcher();vi.stubGlobal('fetch',f);const response=await POST(request(operation,operation==='save'?save:create));expect(response.status).toBe(200);expect((await response.json()).compatibility.editable).toBe(true);expect(response.headers.get('Cache-Control')).toBe('private, no-store');expect(response.headers.get('Vary')).toBe('Cookie');expect(f).toHaveBeenCalledTimes(2);});
 it.each(['restore','trash','untrash','visibility'])('actual catchall keeps %s disabled',async operation=>{setup();const f=fetcher();vi.stubGlobal('fetch',f);const response=await POST(request(operation,{}));expect(response.status).toBe(503);expect(f).toHaveBeenCalledTimes(1);});
 it('denies cross-origin and browser-supplied proof before mutation',async()=>{setup();const f=fetcher({...auth(),draftPilot:undefined});vi.stubGlobal('fetch',f);expect((await POST(request('create',create,{Origin:'https://evil.test'}))).status).toBe(403);expect(f).not.toHaveBeenCalled();expect((await POST(request('create',{...create,draftPilot:proof()}))).status).toBe(503);expect(f).toHaveBeenCalledTimes(1);});
 it('rejects a save response delivered after its own pilot proof expires',async()=>{setup();vi.useFakeTimers();const f=vi.fn(async(url:string)=>{if(url.includes('admin-post.php'))return json(auth());vi.setSystemTime(Date.now()+300001);return json(doc);});const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);await expect(source.save(save,session)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});});
 it('rejects a non-draft source response instead of returning enabled editing',async()=>{setup();const f=fetcher(auth(),{...doc,status:'publish'});const source=new WordPressSource(origin,f);const session=await source.authenticate(cookie);await expect(source.save(save,session)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});});
});
