// @vitest-environment node
import { expect,it,vi,afterEach } from 'vitest';
import { loadConfig } from '../src/server/config';
import { WordPressSource } from '../src/server/wordpress-source';
import { cmsRequest } from '../src/server/cms-http';
afterEach(()=>vi.unstubAllEnvs());
function fixture(){vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_API_BASE_URL','http://localhost:18080');vi.stubEnv('WEACT_CMS_WRITE_ENABLED','1');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','fixture');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://localhost:18081');}
const session={actorId:7,cookie:'wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac',restNonce:'abcd123456',expiresAt:Date.now()+100000};
const input={id:'wp:10',resource:'stories.rescue',version:'sha256:'+'a'.repeat(64),title:'제목',html:'<p>원문</p>',category:'rescue',intent:'draft',mutationId:'b1421946-9047-4c01-b648-994433365967'};
it('opens only explicit stage fixture mode with an independent approved browser origin',()=>{fixture();expect(loadConfig().writesEnabled).toBe(true);expect(loadConfig().publicOrigin).toBe('http://localhost:18081');expect(()=>loadConfig({...process.env,WEACT_CMS_PUBLIC_ORIGIN:'https://evil.test'})).toThrow();expect(()=>loadConfig({...process.env,WEACT_CMS_WRITE_SCOPE:'all'})).toThrow();expect(()=>loadConfig({...process.env,WEACT_API_BASE_URL:'https://weact-new.devfor.link'})).toThrow();});
it('sends a bounded fixed POST with online source session, maps conflict without raw upstream data',async()=>{fixture();const fetcher=vi.fn(async()=>new Response(JSON.stringify({code:'CONFLICT',message:'SQL private'}),{status:409,headers:{'content-type':'application/json'}}));const source=new WordPressSource('http://localhost:18080',fetcher);await expect(source.save(input,session)).rejects.toMatchObject({code:'CONFLICT',status:409});expect(fetcher).toHaveBeenCalledTimes(1);const [url,init]=fetcher.mock.calls[0]! as unknown as [string,RequestInit];expect(url).toBe('http://localhost:18080/wp-json/weact/v1/next-cms/save');expect(init.method).toBe('POST');expect(init.headers).toMatchObject({'X-WP-Nonce':session.restNonce});expect(JSON.parse(init.body as string)).toEqual(input);});
it('rejects forged keys and expired actors without a source write',async()=>{fixture();const fetcher=vi.fn();const source=new WordPressSource('http://localhost:18080',fetcher);await expect(source.save({...input,actor:99},session)).rejects.toMatchObject({code:'INVALID_REQUEST'});await expect(source.save(input,{...session,expiresAt:1})).rejects.toMatchObject({code:'AUTH_REQUIRED'});expect(fetcher).not.toHaveBeenCalled();});
it('rejects a forged request Host/Origin before authentication or writes',async()=>{fixture();const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await cmsRequest(new Request('http://evil.test/api/cms/save',{method:'POST',headers:{Cookie:session.cookie,Origin:'http://evil.test','Content-Type':'application/json'},body:JSON.stringify(input)}),true);expect(response.status).toBe(403);expect(fetcher).not.toHaveBeenCalled();vi.unstubAllGlobals();});
it('accepts a valid escaped response larger than2MiB without reporting a committed save as failed',async()=>{
 fixture();const html='<p>'+ '"'.repeat(1100000) +'</p>';
 const data={...input,html,source:'wordpress',sourceId:10,publicId:null,status:'draft',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,operations:{view:true,edit:true,create:false,delete:false}};
 const encoded=JSON.stringify(data);expect(Buffer.byteLength(encoded)).toBeGreaterThan(2*1024*1024);
 const source=new WordPressSource('http://localhost:18080',async()=>new Response(encoded,{headers:{'content-type':'application/json','content-length':String(Buffer.byteLength(encoded))}}));
 const result=await source.save({...input,html},session);expect(result.compatibility.editable).toBe(true);expect(result.html).toBe(html);
});
