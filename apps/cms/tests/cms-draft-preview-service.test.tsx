import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,vi} from 'vitest';
import {OwnedCmsDraftPreviewService} from '../src/application/cms-draft-preview-service';
import {OwnedCmsDraftService,CmsDraftServiceError} from '../src/application/cms-draft-service';
import {CmsSessionError} from '../src/application/cms-session-resolver';
import type {OwnedCmsDraft,DraftAuthorityPort,DraftRepositoryPort,DraftTransaction} from '../src/contracts/owned-cms-draft';
import type {PublicRichBodyValue} from '../src/contracts/public-rich-body';
import {PublicRichBody} from '../src/components/PublicRichBody';

const id='eeaef62a-3931-43c0-ae41-7c7caa6a2db3',actorId='actor:owner',version='sha256:'+'a'.repeat(64),resource='stories.rescue' as const;
const input={id,resource,version:1};
const row=():OwnedCmsDraft=>({id,resource,version:1,source:'next',status:'draft',authorId:actorId,title:'<한국어 제목>',body:'<p>원본 private</p>',createdAt:'2026-10-11T01:02:03Z',updatedAt:'2026-10-11T01:02:03Z'});
const rendered=():PublicRichBodyValue=>({document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'<script>텍스트</script>',marks:[{type:'bold'}]}]}]},omittedMedia:0,omittedLinks:0});
function setup(){
 const authorize=vi.fn(async(_operation:string,_resource:string,_id:string|null)=>({actorId,version}) as {actorId:string;version:string}|null);
 const read=vi.fn(async(_input:unknown)=>row() as OwnedCmsDraft|null),render=vi.fn(async(_body:string)=>rendered());
 const service=new OwnedCmsDraftPreviewService({authority:{authorize} as DraftAuthorityPort,drafts:{read},renderer:{render}});return {authorize,read,render,service};
}
async function failure(promise:Promise<unknown>,code:string){await expect(promise).rejects.toMatchObject({code,message:'CMS draft operation failed'});}

describe('private owner-only independently-owned draft preview service',()=>{
 it('returns a safe structured current private preview without raw HTML/media/URL or publication side effects',async()=>{
  const {service,read,render,authorize}=setup(),result=await service.preview(input);
  expect(result).toEqual({id,resource,version:1,title:row().title,body:rendered(),publication:'draft',access:'owner-only',cacheControl:'private, no-store',robots:'noindex, nofollow'});
  expect(read.mock.calls).toEqual([[{id,resource}],[{id,resource}]]);expect(authorize.mock.calls.every(call=>JSON.stringify(call)===JSON.stringify(['read',resource,id]))).toBe(true);expect(render).toHaveBeenCalledExactlyOnceWith(row().body);
  expect(JSON.stringify(result)).not.toContain('원본 private');expect(result).not.toHaveProperty('html');expect(result).not.toHaveProperty('url');expect(result).not.toHaveProperty('authorId');
  expect(Object.isFrozen(result)).toBe(true);expect(Object.isFrozen(result!.body.document)).toBe(true);
 });
 it('uses the existing PublicRichBody display on the validated structure, with React escaping and no HTML execution',async()=>{
  const result=await setup().service.preview(input);const html=renderToStaticMarkup(<article><h1>{result!.title}</h1><PublicRichBody document={result!.body.document}/></article>);
  expect(html).toContain('&lt;한국어 제목&gt;');expect(html).toContain('&lt;script&gt;텍스트&lt;/script&gt;');expect(html).toContain('<strong>');expect(html).not.toContain('<script>');expect(html).not.toContain('<img');
 });
 it.each([{},null,[],{...input,extra:true},{...input,id:'wp:7'},{...input,id:id.toUpperCase()},{...input,id:id+'\n'},{...input,resource:'pages.about'},{...input,version:0},{...input,version:'1'},{...input,version:1.1},{...input,version:Number.MAX_SAFE_INTEGER+1}])('invalid request %j performs no private reads/rendering',async request=>{
  const {service,read,render,authorize}=setup();await failure(service.preview(request),'INVALID_REQUEST');expect(read).not.toHaveBeenCalled();expect(render).not.toHaveBeenCalled();expect(authorize).not.toHaveBeenCalled();
 });
 it('requires fresh current read authority before retrieving private drafts',async()=>{
  const {service,authorize,read,render}=setup();authorize.mockResolvedValue(null);await failure(service.preview(input),'FORBIDDEN');expect(read).not.toHaveBeenCalled();expect(render).not.toHaveBeenCalled();
 });
 it('preserves typed current-session revocation errors for the private HTTP boundary',async()=>{
  const {service,authorize,read}=setup();authorize.mockRejectedValue(new CmsSessionError('AUTH_REQUIRED'));await expect(service.preview(input)).rejects.toBeInstanceOf(CmsSessionError);expect(read).not.toHaveBeenCalled();
 });
 it('missing draft returns null only after current authority recheck',async()=>{
  const {service,read,render,authorize}=setup();read.mockResolvedValue(null);await expect(service.preview(input)).resolves.toBeNull();expect(render).not.toHaveBeenCalled();expect(authorize).toHaveBeenCalledTimes(2);
 });
 it('current read permission to another author never becomes owner preview permission',async()=>{
  const {service,read,render}=setup();read.mockResolvedValue({...row(),authorId:'another actor'});await failure(service.preview(input),'FORBIDDEN');expect(render).not.toHaveBeenCalled();
 });
 it('stale requested version conflicts before any renderer call',async()=>{
  const {service,read,render}=setup();read.mockResolvedValue({...row(),version:2});await failure(service.preview(input),'CONFLICT');expect(render).not.toHaveBeenCalled();
 });
 it.each([{source:'wordpress'},{status:'publish'},{authorId:''},{version:'1'},{title:' '},{body:'\ud800'},{createdAt:'2026-02-31T00:00:00Z'},{updatedAt:'2020-01-01T00:00:00Z'},{cookie:'secret'}])('malformed private read %j fails closed',async override=>{
  const {service,read,render}=setup();read.mockResolvedValue({...row(),...override} as OwnedCmsDraft);await failure(service.preview(input),'SOURCE_UNAVAILABLE');expect(render).not.toHaveBeenCalled();
 });
 it.each([{id:'e2eb0f20-ff75-46d7-a9f1-529a130f555c'},{resource:'stories.press'}])('wrong object/resource %j produces no preview',async override=>{
  const {service,read,render}=setup();read.mockResolvedValue({...row(),...override} as OwnedCmsDraft);await expect(service.preview(input)).resolves.toBeNull();expect(render).not.toHaveBeenCalled();
 });
 it.each([{version:'sha256:'+'b'.repeat(64)},{actorId:'another actor'},null])('authority drift after first read %j denies without rendering',async authority=>{
  const {service,authorize,render}=setup();authorize.mockResolvedValueOnce({actorId,version}).mockResolvedValue(authority===null?null:{actorId,version,...authority});await failure(service.preview(input),'FORBIDDEN');expect(render).not.toHaveBeenCalled();
 });
 it.each([{actorId:''},{version:version+'\n'},{role:'admin'},{}])('malformed authority %j fails closed',async override=>{
  const {service,authorize,read}=setup();authorize.mockResolvedValue({...{actorId,version},...override});if(Object.keys(override).length===0)authorize.mockResolvedValue({} as never);await failure(service.preview(input),'SOURCE_UNAVAILABLE');expect(read).not.toHaveBeenCalled();
 });
 it.each([{title:'changed'},{body:'<p>changed same version</p>'},{version:2},{updatedAt:'2026-10-11T01:02:04Z'}])('full current row change after rendering %j conflicts',async override=>{
  const {service,read}=setup();read.mockResolvedValueOnce(row()).mockResolvedValue({...row(),...override});await failure(service.preview(input),'CONFLICT');
 });
 it('owner transfer after rendering wipes output with forbidden, never emits the old body',async()=>{
  const {service,read}=setup();read.mockResolvedValueOnce(row()).mockResolvedValue({...row(),authorId:'other'});await failure(service.preview(input),'FORBIDDEN');
 });
 it('withdrawal during rendering returns no partial preview',async()=>{
  const {service,read}=setup();read.mockResolvedValueOnce(row()).mockResolvedValue(null);await expect(service.preview(input)).resolves.toBeNull();
 });
 it('final authority denial after rendering discards the complete private result',async()=>{
  const {service,authorize}=setup();authorize.mockResolvedValueOnce({actorId,version}).mockResolvedValueOnce({actorId,version}).mockResolvedValue(null);await failure(service.preview(input),'FORBIDDEN');
 });
 it.each([null,{...rendered(),html:'<script>raw</script>'},{...rendered(),omittedMedia:-1},{...rendered(),omittedLinks:10001},{...rendered(),omittedLinks:'0'},{...rendered(),document:{type:'doc',content:[{type:'script',content:[]}]}}])('invalid rendering boundary %j is rejected',async body=>{
  const {service,render}=setup();render.mockResolvedValue(body as PublicRichBodyValue);await failure(service.preview(input),'SOURCE_UNAVAILABLE');
 });
 it('does not silently treat an image URL in the emitted document as a media grant or silently sanitize it',async()=>{
  const {service,render}=setup();render.mockResolvedValue({...rendered(),document:{type:'doc',content:[{type:'image',attrs:{src:'https://unsafe.example/image'}}]} as never});await failure(service.preview(input),'SOURCE_UNAVAILABLE');
 });
 it('preserves explicit omission counters without inventing photos/captions/links',async()=>{
  const {service,render}=setup();render.mockResolvedValue({...rendered(),omittedMedia:2,omittedLinks:1});await expect(service.preview(input)).resolves.toMatchObject({body:{omittedMedia:2,omittedLinks:1}});
 });
 it('rejects document accessor before execution at the rendering boundary',async()=>{
  const {service,render}=setup(),get=vi.fn(()=>rendered().document),value=rendered();Object.defineProperty(value,'document',{enumerable:true,get});render.mockResolvedValue(value);await failure(service.preview(input),'SOURCE_UNAVAILABLE');expect(get).not.toHaveBeenCalled();
 });
 it.each(['read','render','authority'] as const)('dependency %s exception has no raw private cause',async phase=>{
  const {service,read,render,authorize}=setup();(phase==='read'?read:phase==='render'?render:authorize).mockRejectedValue(new Error('private title/password/body exception'));try{await service.preview(input);throw new Error('must fail');}catch(error){expect(error).toBeInstanceOf(CmsDraftServiceError);expect(String(error)).toBe('CmsDraftServiceError: CMS draft operation failed');expect(error).not.toHaveProperty('cause');}
 });
 it('actually composes authorized OwnedCmsDraftService.read transactions, never calls mutation methods',async()=>{
  const {authorize,render}=setup();let reads=0,transactions=0;const tx:DraftTransaction={read:async requested=>{expect(requested).toBe(id);reads++;return row();},readRevision:async()=>{throw new Error('unused');},readMutation:async()=>{throw new Error('unused');},insert:async()=>{throw new Error('must not write');},compareAndSet:async()=>{throw new Error('must not write');},appendRevision:async()=>{throw new Error('must not write');},recordMutation:async()=>{throw new Error('must not write');}};
  const repository:DraftRepositoryPort={transaction:async callback=>{transactions++;return callback(tx);}},authority= {authorize} as DraftAuthorityPort;
  const service=new OwnedCmsDraftPreviewService({drafts:new OwnedCmsDraftService({authority,repository}),authority,renderer:{render}});await expect(service.preview(input)).resolves.toMatchObject({id,publication:'draft'});expect(reads).toBe(2);expect(transactions).toBe(2);expect(authorize).toHaveBeenCalledTimes(11);
 });
 it('actually authorized read on another owner still cannot preview',async()=>{
  const {authorize,render}=setup(),authority={authorize} as DraftAuthorityPort;
  const unused=async()=>{throw new Error('must not mutate');};const tx:DraftTransaction={read:async()=>({...row(),authorId:'other'}),readRevision:unused,readMutation:unused,insert:unused,compareAndSet:unused,appendRevision:unused,recordMutation:unused};
  const repository:DraftRepositoryPort={transaction:async callback=>callback(tx)};
  await expect(new OwnedCmsDraftPreviewService({drafts:new OwnedCmsDraftService({authority,repository}),authority,renderer:{render}}).preview(input)).resolves.toBeNull();expect(render).not.toHaveBeenCalled();
 });
 it('reordered canonical structure keys remain valid without changing the display document',async()=>{
  const {service,render}=setup();const value=rendered(),p=value.document.content[0]!;if(p.type!=='paragraph')throw new Error('fixture');render.mockResolvedValue({...value,document:{content:[{content:p.content,attrs:{textAlign:null},type:'paragraph'}],type:'doc'}});await expect(service.preview(input)).resolves.toMatchObject({body:rendered()});
 });
 it('emitted document cycles/unknown attrs are rejected rather than passed to the component',async()=>{
  const {service,render}=setup(),value=rendered();(value.document as unknown as Record<string,unknown>).cycle=value.document;render.mockResolvedValue(value);await failure(service.preview(input),'SOURCE_UNAVAILABLE');
 });
 it('excess private source bytes fail before renderer use',async()=>{
  const {service,read,render}=setup();read.mockResolvedValue({...row(),body:'x'.repeat(2097153)});await failure(service.preview(input),'SOURCE_UNAVAILABLE');expect(render).not.toHaveBeenCalled();
 });
 it('valid owned source byte boundary is accepted without leaking it in the result',async()=>{
  const {service,read}=setup();read.mockResolvedValue({...row(),body:'x'.repeat(2097152)});await expect(service.preview(input)).resolves.toMatchObject({body:rendered()});
 });
 it('emitted projection text limit is operationally enforced independently of source-body limit',async()=>{
  const {service,render}=setup(),value=rendered();value.document={type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'x'.repeat(1048577)}]}]};render.mockResolvedValue(value);await failure(service.preview(input),'SOURCE_UNAVAILABLE');
 });
 it('private renderer failure never falls back to original raw HTML or public/WP reads',async()=>{
  const {service,render,read}=setup();render.mockRejectedValue(new Error('conversion unavailable'));await failure(service.preview(input),'SOURCE_UNAVAILABLE');expect(read).toHaveBeenCalledTimes(1);expect(render).toHaveBeenCalledTimes(1);
 });
});
