import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import PublicPagePage,{generateMetadata,dynamic} from '@/app/public/pages/[page]/page';
import {loadPublicRichPagePage} from '@/server/public-rich-page-page';
import {PublicContentSourceError} from '@/server/public-content-source';
import type {PublicRichPageReceipt} from '@/contracts/public-rich-page';
const h=vi.hoisted(()=>({detail:vi.fn(),config:vi.fn(),notFound:vi.fn(),request:0}));
// React cache only memoizes inside a renderer request. This mock tests that the
// page/metadata share the one cached loader, not real RSC/HTTP behavior.
vi.mock('react',async original=>{
 const actual=await original<typeof import('react')>();
 return {...actual,cache:(fn:(...args:string[])=>unknown)=>{const entries=new Map<string,unknown>();return (...args:string[])=>{const key=JSON.stringify([h.request,...args]);if(!entries.has(key))entries.set(key,fn(...args));return entries.get(key);};}};
});
vi.mock('@/server/config',()=>({loadConfig:h.config}));
vi.mock('@/server/public-rich-page-source',async original=>{
 const actual=await original<typeof import('@/server/public-rich-page-source')>();return {...actual,PublicRichPageSource:class{detail=h.detail;}};
});
vi.mock('next/navigation',()=>({notFound:h.notFound}));
const id='about';
const content=():PublicRichPageReceipt=>({page:'about',version:'sha256:'+'a'.repeat(64),title:'위액트 소개',summary:'위액트 안내',document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'안전한 본문'}]}]},omittedMedia:1,omittedLinks:2,publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published'});
const props=(page=id)=>({params:Promise.resolve({page})});
beforeEach(()=>{++h.request;h.config.mockReturnValue({sourceOrigin:'https://weact-new.devfor.link'});h.detail.mockResolvedValue(content());h.notFound.mockImplementation(()=>{throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');});});
afterEach(()=>{vi.clearAllMocks();});
describe('public native page SSR pilot, without root routing cutover',()=>{
 it('renders the native rich page through one anonymous validated page source call',async()=>{
  render(await PublicPagePage(props()));expect(screen.getByRole('heading',{level:1}).textContent).toBe('위액트 소개');expect(screen.getByText('안전한 본문')).toBeTruthy();expect(screen.queryByText('공개일')).toBeNull();expect(h.detail).toHaveBeenCalledExactlyOnceWith(id);expect(dynamic).toBe('force-dynamic');expect(screen.queryByRole('button',{name:'로그아웃'})).toBeNull();
  expect(document.querySelector('img')).toBeNull();
 });
 it('uses one request-scoped receipt for metadata and body even if the source would change',async()=>{
  h.detail.mockResolvedValueOnce(content()).mockResolvedValueOnce({...content(),title:'다른 버전'});
  const metadata=await generateMetadata(props());render(await PublicPagePage(props()));expect(metadata.title).toEqual({absolute:'위액트 소개 · 위액트'});expect(h.detail).toHaveBeenCalledTimes(1);expect(screen.queryByText('다른 버전')).toBeNull();
 });
 it('does not retain cached publication data for the next renderer request',async()=>{
  await generateMetadata(props());++h.request;h.detail.mockRejectedValueOnce(new PublicContentSourceError('NOT_FOUND',404));await expect(PublicPagePage(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).toHaveBeenCalledTimes(2);
 });
 it('uses verified legacy canonical URL and unknown date without creating a publication timestamp',async()=>{
  const metadata=await generateMetadata(props());expect(metadata.alternates).toEqual({canonical:'https://weact-new.devfor.link/?view='+id});expect(metadata.robots).toEqual({index:false,follow:false,googleBot:{index:false,follow:false}});expect(metadata.description).toBe('위액트 안내');expect(metadata.openGraph).toMatchObject({type:'website',url:'https://weact-new.devfor.link/?view='+id});expect(metadata.openGraph).not.toHaveProperty('publishedTime');expect(metadata.openGraph).not.toHaveProperty('modifiedTime');
 });
 it('keeps verified publication date in the page without inventing article metadata',async()=>{h.detail.mockResolvedValue({...content(),publishedAt:'2026-01-01T00:00:00Z'});render(await PublicPagePage(props()));expect(document.querySelector('time')?.getAttribute('datetime')).toBe('2026-01-01T00:00:00Z');expect((await generateMetadata(props())).openGraph).not.toHaveProperty('publishedTime');});
 it.each(['wp:1','https://evil/',id.toUpperCase(),id+'?preview=true',id+'\n','../secret','stories.intro','stories-intro','adopt',''])('rejects malformed route identity as 404 before source/config %s',async value=>{
  await expect(PublicPagePage(props(value))).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).not.toHaveBeenCalled();expect(h.config).not.toHaveBeenCalled();
 });
 it.each([{preview:'1'},{nonce:'PRIVATE'},{id:['x','y']},{content:id}])('rejects pilot query input before reading public data %j',async query=>{
  await expect(PublicPagePage({...props(),searchParams:Promise.resolve(query)})).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).not.toHaveBeenCalled();
 });
 it('maps missing/hidden content to notFound in page and metadata without exposing a receipt',async()=>{
  h.detail.mockRejectedValue(new PublicContentSourceError('NOT_FOUND',404));await expect(generateMetadata(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');await expect(PublicPagePage(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).toHaveBeenCalledTimes(1);
 });
 it.each([['SOURCE_UNAVAILABLE',503,'공개 안내 페이지를 잠시 불러올 수 없습니다. 다시 시도해 주세요.'],['CONFLICT',409,'페이지가 변경되었습니다. 다시 불러와 주세요.']] as const)('shows friendly %s source failure, without claiming an HTML HTTP error status',async(code,status,message)=>{
  h.detail.mockRejectedValue(new PublicContentSourceError(code,status));const metadata=await generateMetadata(props());render(await PublicPagePage(props()));expect(screen.getByRole('status').textContent).toBe(message);expect(screen.getByRole('link',{name:'다시 불러오기'}).getAttribute('href')).toBe('/public/pages/'+id);expect(screen.queryByText('안전한 본문')).toBeNull();expect(metadata.alternates).toEqual({canonical:null});expect(metadata.robots).toMatchObject({index:false,follow:false});expect(JSON.stringify(metadata)).not.toMatch(/위액트 소개|위액트 안내|sha256|modifiedTime|publishedTime/);
 });
 it('keeps private exception text out of metadata and friendly retry HTML',async()=>{
  h.detail.mockRejectedValue(new Error('PRIVATE body SQL token password'));const metadata=await generateMetadata(props());const tree=await PublicPagePage(props());render(tree);expect(document.body.innerHTML+JSON.stringify(metadata)).not.toMatch(/PRIVATE|SQL|token|password/);
 });
 it('treats invalid server config as a safe unavailable result without source requests',async()=>{
  h.config.mockImplementationOnce(()=>{throw new Error('PRIVATE configuration');});const result=await loadPublicRichPagePage(id);expect(result).toEqual({kind:'unavailable'});expect(h.detail).not.toHaveBeenCalled();
 });
 it('escapes source text instead of executing arbitrary markup or image links',async()=>{
  h.detail.mockResolvedValue({...content(),title:'<img src="https://evil/">',document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'<script>PRIVATE</script>'}]}]}});render(await PublicPagePage(props()));expect(screen.getByRole('heading',{level:1}).textContent).toBe('<img src="https://evil/">');expect(document.querySelectorAll('script,iframe')).toHaveLength(0);expect(document.querySelectorAll('img,a[href^="https://evil"]')).toHaveLength(0);
 });
});


describe('four-slug SSR and metadata boundaries',()=>{
 it.each(['about','volunteer','donate','stories'] as const)('renders only the exact %s page and canonical view slug',async page=>{
  h.detail.mockResolvedValue({...content(),page,title:'확정 제목 '+page});
  const metadata=await generateMetadata(props(page)),html=renderToStaticMarkup(await PublicPagePage(props(page)));
  expect(h.detail).toHaveBeenCalledExactlyOnceWith(page);expect(metadata.alternates).toEqual({canonical:'https://weact-new.devfor.link/?view='+page});expect(html).toContain('확정 제목 '+page);expect(html.match(/<main\b/g)).toHaveLength(1);expect(html).toContain('id="main"');expect(html).not.toMatch(/<script|<iframe|<img|nonce=|token=/);
 });
 it('waits for async route params and query before reading any source',async()=>{
  let resolve!:(value:{page:string})=>void;const pending=PublicPagePage({params:new Promise(done=>{resolve=done;}),searchParams:Promise.resolve({})});await Promise.resolve();expect(h.config).not.toHaveBeenCalled();resolve({page:'about'});await pending;expect(h.detail).toHaveBeenCalledExactlyOnceWith('about');
 });
 it.each([{},null,[],{page:['about']},{page:'about',other:'x'}])('rejects malformed params before source %j',async params=>{
  await expect(PublicPagePage({params:Promise.resolve(params) as unknown as Promise<{page:string}>})).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.config).not.toHaveBeenCalled();expect(h.detail).not.toHaveBeenCalled();
 });
 it.each([{page:'about'},{view:'about'},{preview:undefined},{page:['about','about']},null,[]])('rejects all decoded query keys and malformed query %j',async query=>{
  await expect(generateMetadata({...props(),searchParams:Promise.resolve(query) as Promise<Record<string,string|string[]|undefined>>})).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).not.toHaveBeenCalled();
 });
 it('maps native invalid request to notFound and does not generate retry content',async()=>{
  h.detail.mockRejectedValue(new PublicContentSourceError('INVALID_REQUEST',400));await expect(generateMetadata(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');await expect(PublicPagePage(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).toHaveBeenCalledTimes(1);
 });
 it('does not infer titles or native fallback text when a known page is missing',async()=>{
  h.detail.mockRejectedValue(new PublicContentSourceError('NOT_FOUND',404));await expect(PublicPagePage(props('donate'))).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).toHaveBeenCalledExactlyOnceWith('donate');
 });
 it('bounds metadata description by Unicode characters and preserves trusted title verbatim',async()=>{
  const title='<위액트> 🐕',summary='🐕'.repeat(201);h.detail.mockResolvedValue({...content(),title,summary});const metadata=await generateMetadata(props());expect(metadata.title).toEqual({absolute:title+' · 위액트'});expect(metadata.description).toBe('🐕'.repeat(200));expect(metadata.openGraph).toMatchObject({title,description:'🐕'.repeat(200)});
 });
 it('uses separate request cache keys for different pages without reusing another title',async()=>{
  h.detail.mockImplementation(async(page:string)=>({...content(),page,title:'제목 '+page}));await generateMetadata(props('about'));render(await PublicPagePage(props('donate')));expect(screen.getByRole('heading',{level:1}).textContent).toBe('제목 donate');expect(h.detail.mock.calls.map(([page])=>page)).toEqual(['about','donate']);
 });
 it('returns an immutable ready receipt without adding URL or authentication fields',async()=>{
  const result=await loadPublicRichPagePage('about');expect(result.kind).toBe('ready');if(result.kind==='ready'){expect(Object.isFrozen(result.content)).toBe(true);expect(Object.keys(result.content)).toEqual(Object.keys(content()));}
 });
 it('rejects unsupported loader slugs before config even outside the route',async()=>{expect(await loadPublicRichPagePage('stories.intro')).toEqual({kind:'not-found'});expect(h.config).not.toHaveBeenCalled();});
});

describe('CP172 real rich route rendering integration',()=>{
 it('renders source headings, lists and canonical marked table instead of flattening bodyText',async()=>{
  const p=(text:string)=>({type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text}]});
  h.detail.mockResolvedValue({...content(),document:{type:'doc',content:[{type:'heading',attrs:{level:2,textAlign:null},content:[{type:'text',text:'실제 소제목'}]},{type:'bulletList',content:[{type:'listItem',content:[p('목록 내용')]}]},{type:'table',attrs:{weactNextCms:1},content:[{type:'tableRow',content:[{type:'tableCell',attrs:{colspan:1,rowspan:1,colwidth:null},content:[p(' a  b\t\n ')]}]}]}]}});
  render(await PublicPagePage(props()));expect(screen.getByRole('heading',{level:2}).textContent).toBe('실제 소제목');expect(screen.getByRole('listitem').textContent).toBe('목록 내용');expect(screen.getByRole('table').querySelector('td')?.textContent).toBe(' a  b\t\n ');expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1);expect(document.querySelectorAll('main#main')).toHaveLength(1);expect(document.body.textContent).not.toMatch(/사진은 아직|미지원|링크 이동/);
 });
 it('fails without stale SEO/body when a source response belongs to another page',async()=>{h.detail.mockResolvedValue({...content(),page:'donate',title:'다른 비공개 제목'});const metadata=await generateMetadata(props());render(await PublicPagePage(props()));expect(screen.getByRole('status')).toBeTruthy();expect(metadata.alternates).toEqual({canonical:null});expect(document.body.textContent+JSON.stringify(metadata)).not.toContain('다른 비공개 제목');});
 it('does not fall back to plain page source if rich body is unsupported',async()=>{h.detail.mockResolvedValue({...content(),document:{type:'doc',content:[{type:'html',content:'<p>bad</p>'}]}});render(await PublicPagePage(props()));expect(screen.getByRole('status').textContent).toContain('잠시 불러올 수 없습니다');expect(h.detail).toHaveBeenCalledTimes(1);expect(document.querySelector('.weact-public-page')).toBeNull();});
});
