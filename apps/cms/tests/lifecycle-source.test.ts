// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {WordPressSource} from '../src/server/wordpress-source';
import {mutationInput} from '../src/server/mutation-input';
const session={actorId:7,cookie:'wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac',restNonce:'abcd123456',expiresAt:Date.now()+100000};
const input={id:'wp:10',resource:'stories.rescue',version:'sha256:'+'a'.repeat(64),title:'소식',html:'<p>원문</p>',category:'rescue',intent:'save',mutationId:'b1421946-9047-4c01-b648-994433365967'};
const data={...input,source:'wordpress',sourceId:10,publicId:'c1421946-9047-4c01-b648-994433365967',status:'draft',author:'관리자',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,operations:{view:true,edit:true,create:false,delete:false}};
function fixture(writes=true){vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_API_BASE_URL','http://localhost:18080');vi.stubEnv('WEACT_CMS_WRITE_ENABLED',writes?'1':'0');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','fixture');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://localhost:18081');}
const source=(value:unknown)=>new WordPressSource('http://localhost:18080',async()=>Response.json(value));
afterEach(()=>vi.unstubAllEnvs());
describe('owner lifecycle permission and save status boundary',()=>{
  it('allows an unpublish mutation with exactly the existing save fields',()=>{
    expect(mutationInput({...input,intent:'unpublish'})).toEqual({...input,intent:'unpublish'});
    expect(()=>mutationInput({...input,intent:'unpublish',lifecycle:{unpublish:true}})).toThrow();
  });
  it('defaults absent lifecycle grants to false for older sources',async()=>{
    fixture();expect((await source(data).detail(session,input.resource,input.id)).lifecycle).toEqual({publish:false,unpublish:false});
  });
  it.each(['draft','publish','private','pending','future','trash'])('masks lifecycle grants against current %s state',async status=>{
    fixture();const result=await source({...data,status,lifecycle:{publish:true,unpublish:true}}).detail(session,input.resource,input.id);
    expect(result.lifecycle).toEqual({publish:status==='draft',unpublish:status==='publish'});
  });
  it('requires local writes, native edit permission, supported body and a story resource',async()=>{
    fixture(false);expect((await source({...data,lifecycle:{publish:true,unpublish:true}}).detail(session,input.resource,input.id)).lifecycle).toEqual({publish:false,unpublish:false});
    fixture();
    for(const change of [{operations:{view:true,edit:false,create:false,delete:false}},{html:'<!-- private legacy metadata --><p>원문</p>'}])expect((await source({...data,...change,lifecycle:{publish:true,unpublish:true}}).detail(session,input.resource,input.id)).lifecycle).toEqual({publish:false,unpublish:false});
    for(const resource of ['about','volunteer','donate','stories.intro'])expect((await source({...data,resource,category:null,lifecycle:{publish:true,unpublish:true}}).detail(session,resource,input.id)).lifecycle).toEqual({publish:false,unpublish:false});
  });
  it.each([null,[],true,'yes',{}, {publish:true},{publish:true,unpublish:false,delete:true},{publish:1,unpublish:false},{publish:true,unpublish:'false'}].map(value=>[value]))('rejects malformed upstream lifecycle %j',async lifecycle=>{
    fixture();await expect(source({...data,lifecycle}).detail(session,input.resource,input.id)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it('opens authorized published native photos and tables as editable while retaining identity',async()=>{
    fixture();const uuid='a1421946-9047-4c01-b648-994433365967',sha='b'.repeat(64);
    const html=`<!-- wp:image {"id":20,"weactNextCms":1,"uuid":"${uuid}","version":1,"sha":"${sha}"} -->\n<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/10/20/${uuid}/v1/${sha}/detail_960.webp" alt="구조" class="wp-image-20" /><figcaption>설명</figcaption></figure>\n<!-- /wp:image -->`+
      '<!-- wp:table {"weactNextCms":1} -->\n<figure class="wp-block-table"><table><tbody><tr><td colspan="1" rowspan="1"><p>소식</p></td></tr></tbody></table></figure>\n<!-- /wp:table -->';
    const result=await source({...data,status:'publish',html,lifecycle:{publish:false,unpublish:true}}).detail(session,input.resource,input.id);
    expect(result.compatibility.editable).toBe(true);expect(result.lifecycle).toEqual({publish:false,unpublish:true});expect(result.html).toContain('data-weact-photo="1"');expect(result.html).toContain('data-weact-table="1"');expect(result.html).not.toContain('wp-json');
  });
  it.each([['draft','draft'],['publish','publish'],['unpublish','draft'],['save','draft'],['save','publish'],['save','private'],['save','future']])('accepts %s save response state %s',async(intent,status)=>{
    fixture();const result=await source({...data,status}).save({...input,intent},session);expect(result.status).toBe(status);
  });
  it.each([['draft','publish'],['publish','draft'],['unpublish','publish'],['save','pending'],['save','trash']])('rejects %s save response state %s',async(intent,status)=>{
    fixture();await expect(source({...data,status}).save({...input,intent},session)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it('sends the exact unpublish intent to the established native endpoint and preserves conflict errors',async()=>{
    fixture();const fetcher=vi.fn(async()=>Response.json({error:'private SQL'},{status:409}));
    await expect(new WordPressSource('http://localhost:18080',fetcher).save({...input,intent:'unpublish'},session)).rejects.toMatchObject({code:'CONFLICT',status:409});
    const [url,options]=fetcher.mock.calls[0]! as unknown as [string,RequestInit];expect(url).toBe('http://localhost:18080/wp-json/weact/v1/next-cms/save');expect(JSON.parse(options.body as string)).toEqual({...input,intent:'unpublish'});
  });
});
