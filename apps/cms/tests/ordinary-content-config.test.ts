// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ConfigError,loadConfig} from '../src/server/config';
import {WordPressSource} from '../src/server/wordpress-source';

const origin='https://weact-new.devfor.link';
const run='12345678-1234-4234-8234-123456789012';
const ordinary=()=>({WEACT_API_BASE_URL:origin,WEACT_CMS_PUBLIC_ORIGIN:origin,
 WEACT_CMS_WRITE_ENABLED:'0',WEACT_CMS_WRITE_SCOPE:'disabled',
 WEACT_CMS_CONTENT_WRITE_ENABLED:'1',WEACT_CMS_CONTENT_WRITE_SCOPE:'cms'});
function configured(){
 for(const [key,value] of Object.entries(ordinary()))vi.stubEnv(key,value);
 for(const key of ['WEACT_CMS_PRIVATE_FIXTURE','WEACT_CMS_PRIVATE_FIXTURE_RUN','WEACT_CMS_DRAFT_PILOT_ALLOW','WEACT_CMS_DRAFT_PILOT_RUN'])vi.stubEnv(key,undefined);
}

afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});
describe('ordinary content transport configuration is independent of generic write authority',()=>{
 it('permits the dedicated CMS tuple with the fixed current Stage HTTPS source',()=>{
  expect(loadConfig(ordinary())).toEqual({sourceOrigin:origin,publicOrigin:origin,writesEnabled:false,prototypeEnabled:false,contentWriteScope:'cms'});
 });
 it('permits the same dedicated intent with explicitly approved internal Stage transport',()=>{
  expect(loadConfig({...ordinary(),WEACT_API_BASE_URL:'http://weact-new-nginx-1',WEACT_CMS_ALLOW_STAGE_HTTP:'1'}))
   .toEqual({sourceOrigin:'http://weact-new-nginx-1',publicOrigin:origin,writesEnabled:false,prototypeEnabled:false,contentWriteScope:'cms'});
 });
 it.each([undefined,'0'])('keeps the old default shape with content flag %s and no scope',flag=>{
  expect(loadConfig({WEACT_API_BASE_URL:origin,WEACT_CMS_CONTENT_WRITE_ENABLED:flag}))
   .toEqual({sourceOrigin:origin,publicOrigin:origin,writesEnabled:false,prototypeEnabled:false});
 });
 it.each(['','true','false','yes','2','01',' 1','1 ','-1'])('rejects malformed dedicated flag %j',flag=>{
  expect(()=>loadConfig({...ordinary(),WEACT_CMS_CONTENT_WRITE_ENABLED:flag})).toThrow(ConfigError);
 });
 it.each([undefined,'','fixture','disabled','draft','CMS','cms ','all','stories.rescue'])('requires the exact scope when enabled: %j',scope=>{
  expect(()=>loadConfig({...ordinary(),WEACT_CMS_CONTENT_WRITE_SCOPE:scope})).toThrow(ConfigError);
 });
 it.each([undefined,'0'])('does not enable anything from a scope without flag 1: %s',flag=>{
  expect(()=>loadConfig({...ordinary(),WEACT_CMS_CONTENT_WRITE_ENABLED:flag})).toThrow(ConfigError);
 });
 it.each([
  {WEACT_CMS_WRITE_ENABLED:undefined},{WEACT_CMS_WRITE_SCOPE:undefined},
  {WEACT_CMS_WRITE_ENABLED:'1'},{WEACT_CMS_WRITE_SCOPE:'fixture'},
  {WEACT_CMS_WRITE_SCOPE:'cms'},{WEACT_CMS_WRITE_SCOPE:''},
 ])('requires explicit generic OFF and disabled scope: %j',change=>{
  expect(()=>loadConfig({...ordinary(),...change})).toThrow(ConfigError);
 });
 it.each([
  {WEACT_API_BASE_URL:'http://localhost:18080',NODE_ENV:'test'},
  {WEACT_API_BASE_URL:'http://127.0.0.1:18080',NODE_ENV:'development'},
  {WEACT_API_BASE_URL:'http://weact-new-nginx-1'},
  {WEACT_API_BASE_URL:'http://weact-new-nginx-2',WEACT_CMS_ALLOW_STAGE_HTTP:'1'},
  {WEACT_API_BASE_URL:'https://other.example'},
  {WEACT_API_BASE_URL:origin+'/wp-json/'},
  {WEACT_CMS_PUBLIC_ORIGIN:'http://localhost:18081',WEACT_API_BASE_URL:'http://weact-new-nginx-1',WEACT_CMS_ALLOW_STAGE_HTTP:'1'},
 ])('rejects other sources or non-public Stage origin: %j',change=>{
  expect(()=>loadConfig({...ordinary(),...change})).toThrow(ConfigError);
 });
 it('does not mix the draft pilot with ordinary intent',()=>{
  expect(()=>loadConfig({...ordinary(),WEACT_API_BASE_URL:'http://weact-new-nginx-1',WEACT_CMS_ALLOW_STAGE_HTTP:'1',
   WEACT_CMS_DRAFT_PILOT_ALLOW:'1',WEACT_CMS_DRAFT_PILOT_RUN:run})).toThrow(ConfigError);
 });
 it('does not mix an owned private runtime with ordinary intent',()=>{
  expect(()=>loadConfig({...ordinary(),WEACT_API_BASE_URL:`http://weact-cms-fixture-${run}-native:18082`,
   WEACT_CMS_PRIVATE_FIXTURE:'1',WEACT_CMS_PRIVATE_FIXTURE_RUN:run,WEACT_CMS_DRAFT_PILOT_ALLOW:'1',WEACT_CMS_DRAFT_PILOT_RUN:run})).toThrow(ConfigError);
 });
 it('retains the old isolated generic fixture tuple when dedicated fields are absent',()=>{
  expect(loadConfig({WEACT_API_BASE_URL:'http://localhost:18080',NODE_ENV:'test',WEACT_CMS_WRITE_ENABLED:'1',WEACT_CMS_WRITE_SCOPE:'fixture'}))
   .toEqual({sourceOrigin:'http://localhost:18080',publicOrigin:'http://localhost:18081',writesEnabled:true,prototypeEnabled:false});
 });
 it('resetting the dedicated fields to OFF removes the intent rather than retaining prior state',()=>{
  expect(loadConfig(ordinary())).toHaveProperty('contentWriteScope','cms');
  expect(loadConfig({...ordinary(),WEACT_CMS_CONTENT_WRITE_ENABLED:'0',WEACT_CMS_CONTENT_WRITE_SCOPE:undefined})).not.toHaveProperty('contentWriteScope');
 });
 it('does not echo rejected raw credentials, scope or unknown endpoints in the fixed error',()=>{
  try{loadConfig({...ordinary(),WEACT_API_BASE_URL:'https://PRIVATE_USER:PRIVATE_PASS@foreign.example',WEACT_CMS_CONTENT_WRITE_SCOPE:'PRIVATE_SCOPE'});expect.fail('must refuse');}
  catch(error){expect(error).toBeInstanceOf(ConfigError);expect(String(error)).toBe('ConfigError: CMS 서버 설정을 확인해 주세요.');}
 });
 it('still refuses native-readonly save and leaves create/restore disabled without native writes',async()=>{
  configured();
  const actor={id:7,label:'현재 담당자'},operations={view:true,edit:false,create:false,delete:false};
  const detail={id:'wp:10',source:'wordpress',sourceId:10,publicId:run,resource:'stories.rescue',title:'일반 글',status:'draft',category:'rescue',author:'다른 작성자',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations,html:'<p>원문</p>'};
  const fetcher=vi.fn(async(url:string,_init:RequestInit)=>Response.json(url.includes('admin-post.php')
   ?{actor,restNonce:'abcd123456',expiresAt:Date.now()+300000}
   :url.endsWith('/workspace')?{actor,resources:[],writesEnabled:false,contentWriteScope:'cms'}:detail));
  const source=new WordPressSource(origin,fetcher);
  expect(loadConfig()).toHaveProperty('contentWriteScope','cms');
  for(const operation of [()=>source.create({}),()=>source.restore({})])await expect(operation()).rejects.toMatchObject({code:'WRITE_DISABLED',status:503});
  expect(fetcher).not.toHaveBeenCalled();const session=await source.authenticate('wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac');
  await expect(source.save({id:detail.id,resource:detail.resource,version:detail.version,title:'수정',html:'<p>변경</p>',category:'rescue',intent:'save',mutationId:run},session)).rejects.toMatchObject({code:'FORBIDDEN',status:403});
  expect(fetcher.mock.calls.some(([,init])=>init.method==='POST')).toBe(false);
 });
 it('keeps workspace/detail readonly without a native ordinary declaration and never leaks credentials',async()=>{
  configured();const actor={id:7,label:'콘텐츠 담당자'},operations={view:true,create:true,edit:true,delete:true};
  const resource={id:'stories.rescue',label:'구조 소식',group:'활동 소식',type:'stories',placement:'활동 소식',operations};
  const detail={id:'wp:10',source:'wordpress',sourceId:10,publicId:run,resource:resource.id,title:'가져온 일반 글',
   status:'draft',category:'rescue',author:'원래 작성자',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,
   version:'sha256:'+'a'.repeat(64),operations,html:'<p>원래 본문</p>',lifecycle:{publish:true,unpublish:true},trash:{trash:true,untrash:true},visibility:{private:true,draft:true,schedule:true,cancelSchedule:true}};
  const fetcher=vi.fn(async(url:string,_init:RequestInit)=>Response.json(url.includes('admin-post.php')
   ?{actor,restNonce:'abcd123456',expiresAt:Date.now()+300000}
   :url.endsWith('/workspace')?{actor,resources:[resource],writesEnabled:true}:detail));
  const source=new WordPressSource(origin,fetcher),session=await source.authenticate('wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac');
  const workspace=await source.workspace(session),document=await source.detail(session,resource.id,detail.id);
  expect(workspace.writesEnabled).toBe(false);expect(workspace.resources[0]!.operations).toEqual({view:true,create:false,edit:false,delete:false});
  expect(document.compatibility.editable).toBe(false);expect(document.operations).toEqual({view:true,create:false,edit:false,delete:false});
  expect(document.lifecycle).toEqual({publish:false,unpublish:false});expect(document.trash).toEqual({trash:false,untrash:false});
  expect(Object.values(document.visibility!)).toEqual([false,false,false,false]);
  expect(document.author).toBe(detail.author);expect(document.html).toBe(detail.html);
  expect(JSON.stringify({workspace,document})).not.toMatch(/contentWriteScope|WEACT_CMS_CONTENT|restNonce|cookie|token|expiresAt/);
  expect(fetcher).toHaveBeenCalledTimes(4);
 });
});
