// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {WordPressSource} from '../src/server/wordpress-source';
const origin='http://localhost:18080';
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=synthetic%7Cvalue';
const session={actorId:7,cookie,restNonce:'abc1234567',expiresAt:Date.now()+300000};
const hash='sha256:'+'a'.repeat(64),uuid='b1421946-9047-4c01-b648-994433365967';
const operations={view:true,create:false,edit:true,delete:true};
const doc=(status='draft')=>({id:'wp:10',source:'wordpress',sourceId:10,publicId:uuid,resource:'stories.rescue',title:'제목',status,category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:hash,operations,html:'<p>원문</p>'});
const input={id:'wp:10',resource:'stories.rescue',version:hash,title:'제목',html:'<p>원문</p>',category:'rescue',intent:'draft',mutationId:uuid};
const reply=(raw:string,status=200)=>new Response(raw,{status,headers:{'Content-Type':'application/json'}});
function fixture(){vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_API_BASE_URL',origin);vi.stubEnv('WEACT_CMS_WRITE_ENABLED','1');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','fixture');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://localhost:18081');}
afterEach(()=>vi.unstubAllEnvs());
describe('native CMS response ambiguity fail closed',()=>{
 it('rejects duplicate actor identity before exposing a session',async()=>{
  const raw='{"actor":{"id":6,"\\u0069d":7,"label":"운영자"},"restNonce":"abc1234567","expiresAt":'+session.expiresAt+'}';
  await expect(new WordPressSource(origin,async()=>reply(raw)).authenticate(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });
 it('rejects nested duplicate permission instead of enabling edit',async()=>{
  fixture();const resource={id:'stories.rescue',label:'구조',group:'소식',type:'stories',placement:'소식',operations};
  const raw=JSON.stringify({actor:{id:7,label:'운영자'},resources:[resource],writesEnabled:true}).replace('"edit":true','"edit":false,"\\u0065dit":true');
  await expect(new WordPressSource(origin,async()=>reply(raw)).workspace(session)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });
 it('rejects ambiguous committed save receipt without emitting either private body',async()=>{
  fixture();const raw=JSON.stringify(doc()).replace('"html":','"html":"PRIVATE_SENTINEL","html":');
  try{await new WordPressSource(origin,async()=>reply(raw)).save(input,session);expect.fail('ambiguous save accepted');}
  catch(error){expect(error).toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});expect(String(error)).not.toContain('PRIVATE_SENTINEL');}
 });
 const cases:[string,(source:WordPressSource)=>Promise<unknown>,()=>unknown][]=[
  ['probe',s=>s.probe(),()=>({items:[]})],
  ['workspace',s=>s.workspace(session),()=>({actor:{id:7,label:'운영자'},resources:[],writesEnabled:true})],
  ['items',s=>s.items(session,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'}),()=>({items:[],total:0,page:1,perPage:20,hasMore:false})],
  ['detail',s=>s.detail(session,'stories.rescue','wp:10'),()=>doc()],
  ['revisions',s=>s.revisions(session,'stories.rescue','wp:10'),()=>({contentId:'wp:10',items:[]})],
  ['revision',s=>s.revision(session,'stories.rescue','wp:10',3),()=>({contentId:'wp:10',resource:'stories.rescue',version:hash,revisionId:3,revisionVersion:hash,title:'제목',modifiedAt:null,status:'draft',html:'<p>원문</p>',featuredMediaId:0,photoCount:0,restorable:false})],
  ['save',s=>s.save(input,session),()=>doc()],
  ['create',s=>s.create({resource:'stories.rescue',title:'제목',category:'rescue',mutationId:uuid},session),()=>doc()],
  ['restore',s=>s.restore({id:'wp:10',resource:'stories.rescue',version:hash,revisionId:3,revisionVersion:hash,mutationId:uuid},session),()=>doc()],
  ['trash',s=>s.trash({id:'wp:10',resource:'stories.rescue',version:hash,mutationId:uuid},session),()=>doc('trash')],
  ['untrash',s=>s.untrash({id:'wp:10',resource:'stories.rescue',version:hash,mutationId:uuid},session),()=>doc()],
  ['visibility',s=>s.visibility({id:'wp:10',resource:'stories.rescue',version:hash,intent:'private',mutationId:uuid},session),()=>doc('private')],
 ];
 it.each(cases)('valid %s stays valid, duplicate decoded receipt key fails503',async(_name,call,data)=>{
  fixture();const valid=JSON.stringify(data());
  await expect(call(new WordPressSource(origin,async()=>reply(valid)))).resolves.toBeDefined();
  const key=Object.keys(data() as object)[0]!;const raw='{'+JSON.stringify(key)+':null,'+valid.slice(1);
  await expect(call(new WordPressSource(origin,async()=>reply(raw)))).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });
 it('validates logout bootstrap and POST with the same strict decoder',async()=>{
  for(const phase of ['bootstrap','post']){
   const bootstrap=JSON.stringify({actor:{id:7,label:'운영자'},restNonce:session.restNonce,expiresAt:session.expiresAt});
   const fetcher=vi.fn().mockResolvedValueOnce(reply(phase==='bootstrap'?bootstrap.slice(0,-1)+',"expiresAt":'+session.expiresAt+'}':bootstrap)).mockResolvedValueOnce(reply('{"loggedOut":true,"loggedOut":true}'));
   await expect(new WordPressSource(origin,fetcher).logout(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
   expect(fetcher).toHaveBeenCalledTimes(phase==='bootstrap'?1:2);
  }
 });
 it.each(['\ufeff{"items":[]}','{"items":[]}{}','{"items":[],"__proto__":{}}'])('rejects invalid native envelope with safe error only',async raw=>{
  await expect(new WordPressSource(origin,async()=>reply(raw)).probe()).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });
 it('preserves a legal2MiB canonical editor body in the escaped13MiB envelope',async()=>{
  fixture();const html='<p>'+'"'.repeat(2*1024*1024-7)+'</p>';
  const raw=JSON.stringify({...doc(),html:'BODY_SLOT'}).replace('"BODY_SLOT"','"<p>'+String.raw`\u0022`.repeat(2*1024*1024-7)+'</p>"');
  expect(Buffer.byteLength(raw)).toBeGreaterThan(12*1024*1024-100);
  expect(Buffer.byteLength(raw)).toBeLessThan(13*1024*1024);
  const result=await new WordPressSource(origin,async()=>reply(raw)).save({...input,html},session);
  expect(result.html).toBe(html);expect(result.compatibility.editable).toBe(true);
 });
 it('rejects depth/container excess even in ignored extra source fields',async()=>{
  for(const extra of ['['.repeat(129)+'0'+']'.repeat(129),'['+'{},'.repeat(100000)+'{}]']){
   const raw='{"items":[],"extra":'+extra+'}';
   await expect(new WordPressSource(origin,async()=>reply(raw)).probe()).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  }
 });
 it('preserves native error mappings without reading error payload',async()=>{
  for(const [status,code] of [[400,'INVALID_REQUEST'],[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[404,'NOT_FOUND'],[409,'CONFLICT'],[422,'UNSUPPORTED_CONTENT']] as const){
   await expect(new WordPressSource(origin,async()=>reply('{"secret":1,"secret":2}',status)).workspace(session)).rejects.toMatchObject({code,status});
  }
 });
});
