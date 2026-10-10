// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {parseCmsGridQuery,parseCmsGridSearch,cmsGridUrl} from '../src/lib/cms-grid-navigation';
import {contentGridNavigation} from '../src/server/grid-navigation';
import {DEFAULT_CMS_FILTERS,type CmsGridNavigation} from '../src/contracts/cms-grid-navigation';
import {RESOURCE_IDS} from '../src/server/source-contract';
const ids=['stories.rescue','stories.press','about'];
const defaults:CmsGridNavigation={resource:null,id:null,filters:{...DEFAULT_CMS_FILTERS},page:1};
describe('strict CMS URL grid state',()=>{
 it('restores independent mutable defaults without changing frozen shared filters',()=>{const first=parseCmsGridQuery({},ids);expect(first).toEqual(defaults);first.filters.q='changed';expect(parseCmsGridQuery({},ids)).toEqual(defaults);expect(DEFAULT_CMS_FILTERS.q).toBe('');});
 it('parses all exact fields and preserves query whitespace/content',()=>{expect(parseCmsGridQuery({resource:'stories.rescue',id:'wp:9007199254740991',q:'  구조 🐶+%#  ',status:'trash',sort:'title_asc',page:'100000'},ids)).toEqual({resource:'stories.rescue',id:'wp:9007199254740991',filters:{q:'  구조 🐶+%#  ',status:'trash',sort:'title_asc'},page:100000});});
 it.each(['all','publish','draft','private','pending','future','trash'])('accepts status %s',status=>expect(parseCmsGridQuery({status},ids).filters.status).toBe(status));
 it.each(['modified_desc','modified_asc','published_desc','title_asc','title_desc'])('accepts sort %s',sort=>expect(parseCmsGridQuery({sort},ids).filters.sort).toBe(sort));
 it.each(['1','2','100000'])('accepts canonical page %s',page=>expect(parseCmsGridQuery({page},ids).page).toBe(Number(page)));
 it.each(['','0','01','+1','-1','1.0','1e0','1E0',' 1','1 ','100001','9007199254740991','١'])('rejects noncanonical page %j',page=>expect(()=>parseCmsGridQuery({page},ids)).toThrow());
 it.each(['x'.repeat(400),'🐶'.repeat(100),' '.repeat(400),'\u00a0','?x=#%+'])('preserves exact bounded query %j',q=>expect(parseCmsGridQuery({q},ids).filters.q).toBe(q));
 it.each(['x'.repeat(401),'🐶'.repeat(101),'\ud800','\udc00','\u0000','\t','\n','\r','\u007f'])('rejects unsafe query %j',q=>expect(()=>parseCmsGridQuery({q},ids)).toThrow());
 it.each([{resource:'animals'},{resource:'https://evil.test'},{resource:'stories.rescue/'},{resource:''},{id:'wp:1'},{resource:'stories.rescue',id:'wp:01'},{resource:'stories.rescue',id:'wp:0'},{resource:'stories.rescue',id:'wp:9007199254740992'},{resource:'stories.rescue',id:'e1421946-9047-4c01-b648-994433365967'},{resource:'stories.rescue',id:'wp:1#fragment'},{status:'published'},{sort:'ID_DESC'},{nonce:'secret'},{unknown:undefined}])('rejects unsafe/unknown state %j',query=>expect(()=>parseCmsGridQuery(query,ids)).toThrow());
 it.each(['resource','id','q','status','sort','page'])('rejects array/duplicate-shaped %s values',key=>expect(()=>parseCmsGridQuery({[key]:['first','second']},ids)).toThrow());
 it('treats known undefined fields as absent and respects current allowed resource subset',()=>{expect(parseCmsGridQuery({resource:undefined,q:undefined,page:undefined},ids)).toEqual(defaults);expect(()=>parseCmsGridQuery({resource:'about'},['stories.rescue'])).toThrow();});
 it.each([null,[],true,{q:1}])('refuses runtime malformed query %j',query=>expect(()=>parseCmsGridQuery(query as never,ids)).toThrow());
});
describe('strict browser search parsing and fixed URL generation',()=>{
 it('parses URL-encoded plus, Unicode and hash query text without trimming',()=>{expect(parseCmsGridSearch('?resource=stories.press&q=+%EB%8F%99%EB%AC%BC%2B%23%25+&status=private&page=2',ids)).toEqual({resource:'stories.press',id:null,filters:{q:' 동물+#% ',status:'private',sort:'modified_desc'},page:2});});
 it('supports empty, prefix and bare query strings',()=>{for(const search of ['', '?'])expect(parseCmsGridSearch(search,ids)).toEqual(defaults);expect(parseCmsGridSearch('resource=about',ids).resource).toBe('about');});
 it.each(['?q=a&q=b','?q=a&%71=b','?page=1&page=1','?resource=about&resource=about','?q[]=a','?__proto__=x','?nonce=secret','https://evil.test/admin?resource=about','/admin?resource=about','?q=a#fragment','?q=%ff','?q=%E0%A4','?q=100%','?q=%xx','?q=%00','?q=%0a','?resource=stories.press&id=wp%3A01'])('rejects unsafe or ambiguous search %s',search=>expect(()=>parseCmsGridSearch(search,ids)).toThrow());
 it('omits defaults and preserves only non-null resource/id',()=>{expect(cmsGridUrl(defaults)).toBe('/admin');expect(cmsGridUrl({...defaults,resource:'stories.press'})).toBe('/admin?resource=stories.press');expect(cmsGridUrl({...defaults,resource:'stories.press',id:'wp:17'})).toBe('/admin?resource=stories.press&id=wp%3A17');});
 it('generates one golden fixed local URL with canonical query order',()=>{const state={resource:'stories.press',id:'wp:17',filters:{q:'  동물+#%  ',status:'draft',sort:'title_desc'},page:9} as CmsGridNavigation;expect(cmsGridUrl(state)).toBe('/admin?resource=stories.press&id=wp%3A17&q=++%EB%8F%99%EB%AC%BC%2B%23%25++&status=draft&sort=title_desc&page=9');expect(parseCmsGridSearch(cmsGridUrl(state).slice('/admin'.length),ids)).toEqual(state);});
 it.each(['','spaces here','동물 🐶','#hash?query%percent','https://evil.test/path?q=x'])('roundtrips query payload without changing the origin/path %s',q=>{const state={...defaults,resource:'stories.rescue',filters:{...DEFAULT_CMS_FILTERS,q}};const value=cmsGridUrl(state),url=new URL(value,'https://weact-new.devfor.link');expect(url.origin).toBe('https://weact-new.devfor.link');expect(url.pathname).toBe('/admin');expect(url.hash).toBe('');expect(parseCmsGridSearch(url.search,ids)).toEqual(state);});
 it.each([{resource:'//evil.test'},{resource:'https://evil.test'},{id:'wp:1'},{page:0},{page:1.5},{page:100001},{filters:{q:'\n',status:'all',sort:'modified_desc'}},{filters:{q:'',status:'all',sort:'modified_desc',actorId:7}},{nonce:'secret'}])('does not generate unsafe direct state %j',patch=>expect(()=>cmsGridUrl({...defaults,...patch} as never)).toThrow());
 it.each(['q','status','sort'])('does not silently default an invalid direct filter %s',key=>expect(()=>cmsGridUrl({...defaults,filters:{...DEFAULT_CMS_FILTERS,[key]:undefined}} as never)).toThrow());
 it('refuses inherited state and hidden/symbol metadata',()=>{expect(()=>parseCmsGridQuery(Object.create({resource:'stories.press'}),ids)).toThrow();expect(()=>parseCmsGridQuery({...{},[Symbol('secret')]:'nonce'} as never,ids)).toThrow();expect(()=>cmsGridUrl({...defaults,[Symbol('secret')]:'nonce'} as never)).toThrow();});
 it('refuses hidden unknown filter metadata instead of supplying a missing default',()=>{const filters=Object.defineProperty({q:'',status:'all'},Symbol('private'),{value:'nonce'});expect(()=>cmsGridUrl({...defaults,filters} as never)).toThrow();});
 it('preserves valid required field values even when supplied non-enumerably',()=>{const filters=Object.defineProperty({q:'',status:'all'},'sort',{value:'title_asc'});expect(cmsGridUrl({...defaults,filters} as never)).toBe('/admin?sort=title_asc');});
});
describe('server CMS grid navigation catalog fence',()=>{
 it('uses actual source catalog including page and story resources',()=>{for(const resource of RESOURCE_IDS)expect(contentGridNavigation({resource,id:'wp:17',page:'3',status:'draft'})).toEqual({resource,id:'wp:17',page:3,filters:{...DEFAULT_CMS_FILTERS,status:'draft'}});});
 it.each([{resource:'animals'},{q:['a','b']},{resource:'popups'},{resource:'schedules'},{actorId:'7'},{page:'01'}])('maps invalid source selection to fixed400 %j',query=>{try{contentGridNavigation(query);throw new Error('accepted invalid');}catch(error){expect(error).toMatchObject({code:'INVALID_REQUEST',status:400});expect((error as Error).message).not.toMatch(/actorId|nonce|secret/);}});
});
