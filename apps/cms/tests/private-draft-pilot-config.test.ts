// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ConfigError,loadConfig} from '../src/server/config';
import {WordPressSource} from '../src/server/wordpress-source';
const run='d1421946-9047-4c01-b648-994433365967';
const other='a1421946-9047-4c01-b648-994433365967';
const origin=`http://weact-cms-fixture-${run}-native:18082`;
const publicOrigin='https://weact-new.devfor.link';
const env=()=>({WEACT_API_BASE_URL:origin,WEACT_CMS_PRIVATE_FIXTURE:'1',WEACT_CMS_PRIVATE_FIXTURE_RUN:run,
 WEACT_CMS_DRAFT_PILOT_ALLOW:'1',WEACT_CMS_DRAFT_PILOT_RUN:run,WEACT_CMS_WRITE_ENABLED:'0',
 WEACT_CMS_WRITE_SCOPE:'disabled',WEACT_CMS_PUBLIC_ORIGIN:publicOrigin});
const changes:Array<Record<string,string|undefined>>=[
 ...['WEACT_CMS_PRIVATE_FIXTURE','WEACT_CMS_PRIVATE_FIXTURE_RUN','WEACT_CMS_DRAFT_PILOT_ALLOW','WEACT_CMS_DRAFT_PILOT_RUN','WEACT_CMS_WRITE_ENABLED','WEACT_CMS_WRITE_SCOPE','WEACT_CMS_PUBLIC_ORIGIN'].map(key=>({[key]:undefined})),
 ...['0','', 'true','yes','2'].map(value=>({WEACT_CMS_PRIVATE_FIXTURE:value})),
 ...['',other,run.toUpperCase(),run.replace('-4c01-','-1c01-'),run+'\n'].map(value=>({WEACT_CMS_PRIVATE_FIXTURE_RUN:value})),
 ...['0','', 'true'].map(value=>({WEACT_CMS_DRAFT_PILOT_ALLOW:value})),
 {WEACT_CMS_DRAFT_PILOT_RUN:other},{WEACT_CMS_DRAFT_PILOT_RUN:run.toUpperCase()},
 ...['1','','false'].map(value=>({WEACT_CMS_WRITE_ENABLED:value})),
 ...['fixture','', 'all'].map(value=>({WEACT_CMS_WRITE_SCOPE:value})),
 ...['http://localhost:18081','http://127.0.0.1:18082',publicOrigin+'/'].map(value=>({WEACT_CMS_PUBLIC_ORIGIN:value})),
];
const wrongOrigins=[origin+'/',origin+'?',origin+'#',origin+'/wp-json',origin+'?q=1',origin+'#private',
 origin.replace('http:','https:'),origin.replace(':18082',':18080'),origin.replace(':18082',':018082'),
 origin.replace('weact-cms-fixture','WEACT-CMS-FIXTURE'),origin.replace(run,other),origin.replace(run,run.toUpperCase()),
 origin.replace('-native:','-native.:') ,origin.replace('http://','http://user:password@'),
 origin.replace('weact-cms-fixture','%77eact-cms-fixture'),origin.replace('-native:18082','-native'),
 'http://weact-new-nginx-1','http://127.0.0.1:18082',publicOrigin,'http://other.example:18082',origin+'\n'];
afterEach(()=>{vi.unstubAllEnvs();});
describe('exact owned private draft source configuration',()=>{
 it('accepts only the separate canonical private tuple with global writes disabled',()=>{
  expect(loadConfig(env())).toEqual({sourceOrigin:origin,publicOrigin,writesEnabled:false,prototypeEnabled:false,draftPilotRun:run});
 });
 it.each(changes)('rejects incomplete or wider private tuple %j',change=>{
  expect(()=>loadConfig({...env(),...change})).toThrow(ConfigError);
 });
 it.each(wrongOrigins)('rejects source aliases or request-controlled URL parts %s',url=>{
  expect(()=>loadConfig({...env(),WEACT_API_BASE_URL:url,WEACT_CMS_ALLOW_STAGE_HTTP:'1',NODE_ENV:'test'})).toThrow(ConfigError);
 });
 it('does not treat partial private flags as an ordinary valid public configuration',()=>{
  for(const partial of [{WEACT_CMS_PRIVATE_FIXTURE:'0'},{WEACT_CMS_PRIVATE_FIXTURE:'1'},{WEACT_CMS_PRIVATE_FIXTURE_RUN:run}])
   expect(()=>loadConfig({WEACT_API_BASE_URL:publicOrigin,...partial})).toThrow(ConfigError);
 });
 it('rejects an unmarked private address and keeps fixed public Stage constraints',()=>{
  expect(()=>loadConfig({WEACT_API_BASE_URL:origin})).toThrow(ConfigError);
  expect(loadConfig({WEACT_API_BASE_URL:publicOrigin}).writesEnabled).toBe(false);
  const stage={...env(),WEACT_API_BASE_URL:'http://weact-new-nginx-1',WEACT_CMS_ALLOW_STAGE_HTTP:'1',WEACT_CMS_PRIVATE_FIXTURE:undefined,WEACT_CMS_PRIVATE_FIXTURE_RUN:undefined};
  expect(loadConfig(stage)).toMatchObject({sourceOrigin:'http://weact-new-nginx-1',draftPilotRun:run,writesEnabled:false});
  expect(()=>loadConfig({...stage,WEACT_CMS_WRITE_ENABLED:'1'})).toThrow(ConfigError);
 });
 it('uses a generic error without reflecting source credentials or identifiers',()=>{
  try{loadConfig({...env(),WEACT_API_BASE_URL:origin.replace('http://','http://private-user:private-password@')});throw new Error('unexpected acceptance');}
  catch(error){expect(error).toBeInstanceOf(ConfigError);expect(String(error)).not.toMatch(/private-user|private-password|d1421946|http/);}
 });
});
const cookie='wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac';
function setup(){for(const [key,value]of Object.entries(env()))vi.stubEnv(key,value);}
function bootstrap(proofRun:string|undefined=run){return {actor:{id:7,label:'합성 시험 계정'},restNonce:'abcd123456',expiresAt:Date.now()+1800000,
 ...(proofRun===undefined?{}:{draftPilot:{version:1,actorId:7,run:proofRun,resource:'stories.rescue',expiresAt:Date.now()+300000}})};}
describe('existing WordPressSource consumes only matching native private draft proof',()=>{
 it('connects the config origin to signed-session bootstrap without broadening other mutations',async()=>{
  setup();const config=loadConfig(env());const f=vi.fn(async(_url:string,_init:RequestInit)=>Response.json(bootstrap()));
  const source=new WordPressSource(config.sourceOrigin,f);const session=await source.authenticate(cookie);
  expect(f).toHaveBeenCalledTimes(1);expect(f.mock.calls[0]![0]).toBe(origin+'/wp-admin/admin-post.php?action=weact_cms_session');
  expect(f.mock.calls[0]![1]).toMatchObject({method:'GET',cache:'no-store',redirect:'error'});
  expect(source.allowsDraftPilot(session)).toBe(true);expect(source.allowsDraftPilot(session,'stories.press')).toBe(false);
  expect(source.allowsDraftPilot({...session})).toBe(false);
  await expect(source.trash({},session)).rejects.toMatchObject({code:'WRITE_DISABLED'});expect(f).toHaveBeenCalledTimes(1);
  expect(Object.keys(session)).toEqual(['actorId','cookie','restNonce','expiresAt']);
 });
 it('uses matching native proof for rescue draft create while returning no expanded lifecycle rights',async()=>{
  setup();const input={resource:'stories.rescue',title:'합성 초안',category:'rescue',mutationId:other};
  const doc={...input,id:'wp:123',source:'wordpress',sourceId:123,publicId:other,status:'draft',author:'합성 시험 계정',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:true},html:'<p>합성 본문</p>',featuredPhoto:null,lifecycle:{publish:true,unpublish:true},trash:{trash:true,untrash:true},visibility:{private:true,draft:true,schedule:true,cancelSchedule:true}};
  const f=vi.fn(async(url:string,_init:RequestInit)=>Response.json(url.includes('admin-post.php')?bootstrap():doc));
  const source=new WordPressSource(loadConfig(env()).sourceOrigin,f);const session=await source.authenticate(cookie);
  const result=await source.create(input,session);expect(result.status).toBe('draft');expect(result.compatibility.editable).toBe(true);
  expect(result.operations.delete).toBe(false);expect(result.lifecycle).toEqual({publish:false,unpublish:false});
  expect(result.trash).toEqual({trash:false,untrash:false});expect(Object.values(result.visibility!)).toEqual([false,false,false,false]);
  expect(f).toHaveBeenCalledTimes(2);expect(f.mock.calls[1]![0]).toBe(origin+'/wp-json/weact/v1/next-cms/create');
  expect(JSON.parse(f.mock.calls[1]![1].body as string)).toEqual(input);
  expect(JSON.stringify(result)).not.toMatch(/restNonce|draftPilot|cookie|expiresAt/);
 });
 it('fails closed on another run attestation before granting draft editing',async()=>{
  setup();const f=vi.fn(async(_url:string,_init:RequestInit)=>Response.json(bootstrap(other)));
  await expect(new WordPressSource(loadConfig(env()).sourceOrigin,f).authenticate(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  expect(f).toHaveBeenCalledTimes(1);
 });
 it('keeps a valid signed session without native draft proof readonly',async()=>{
  setup();const f=vi.fn(async(_url:string,_init:RequestInit)=>Response.json({...bootstrap(),draftPilot:undefined}));
  const source=new WordPressSource(loadConfig(env()).sourceOrigin,f);const session=await source.authenticate(cookie);
  expect(source.allowsDraftPilot(session)).toBe(false);
  await expect(source.create({resource:'stories.rescue',title:'합성 초안',category:'rescue',mutationId:other},session)).rejects.toMatchObject({code:'WRITE_DISABLED'});
  expect(f).toHaveBeenCalledTimes(1);
 });
});
