import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import PublicContentPage,{generateMetadata,dynamic} from '@/app/public/content/[id]/page';
import {loadPublicRichContentPage} from '@/server/public-rich-content-page';
import {PublicContentSourceError} from '@/server/public-content-source';
import type {PublicRichContentReceipt} from '@/contracts/public-rich-content';
const h=vi.hoisted(()=>({detail:vi.fn(),config:vi.fn(),notFound:vi.fn(),request:0}));
// React cache only memoizes inside a renderer request. This mock tests that the
// page/metadata share the one cached loader, not real RSC/HTTP behavior.
vi.mock('react',async original=>{
 const actual=await original<typeof import('react')>();
 return {...actual,cache:(fn:(...args:string[])=>unknown)=>{const entries=new Map<string,unknown>();return (...args:string[])=>{const key=JSON.stringify([h.request,...args]);if(!entries.has(key))entries.set(key,fn(...args));return entries.get(key);};}};
});
vi.mock('@/server/config',()=>({loadConfig:h.config}));
vi.mock('@/server/public-rich-content-source',()=>({PublicRichContentSource:class{detail=h.detail;}}));
vi.mock('next/navigation',()=>({notFound:h.notFound}));
const id='abcdef12-1234-4234-8234-123456789012';
const content=():PublicRichContentReceipt=>({publicId:id,version:'sha256:'+'a'.repeat(64),kind:'story',category:'rescue',title:'공개 구조 소식',summary:'현장 이야기',document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'안전한 본문'}]}]},omittedMedia:1,omittedLinks:2,publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published'});
const props=(publicId=id)=>({params:Promise.resolve({id:publicId})});
beforeEach(()=>{++h.request;h.config.mockReturnValue({sourceOrigin:'https://weact-new.devfor.link'});h.detail.mockResolvedValue(content());h.notFound.mockImplementation(()=>{throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');});});
afterEach(()=>{vi.clearAllMocks();});
describe('public document SSR pilot, without root routing cutover',()=>{
 it('renders the public rich article and opt-in selected photo through one anonymous validated document source call',async()=>{
  render(await PublicContentPage(props()));expect(screen.getByRole('heading',{level:1}).textContent).toBe('공개 구조 소식');expect(screen.getByText('안전한 본문')).toBeTruthy();expect(screen.getByText('날짜 미상')).toBeTruthy();expect(h.detail).toHaveBeenCalledExactlyOnceWith(id);expect(dynamic).toBe('force-dynamic');expect(screen.queryByRole('button',{name:'로그아웃'})).toBeNull();
  expect(document.querySelector('img')?.getAttribute('src')).toBe('/public/photos/'+id+'?'+new URLSearchParams({documentVersion:content().version,variant:'card_640'}));expect(document.querySelector('img')?.getAttribute('alt')).toBe('');
 });
 it('uses one request-scoped receipt for metadata and body even if the source would change',async()=>{
  h.detail.mockResolvedValueOnce(content()).mockResolvedValueOnce({...content(),title:'다른 버전'});
  const metadata=await generateMetadata(props());render(await PublicContentPage(props()));expect(metadata.title).toEqual({absolute:'공개 구조 소식 · 위액트'});expect(h.detail).toHaveBeenCalledTimes(1);expect(screen.queryByText('다른 버전')).toBeNull();
 });
 it('does not retain cached publication data for the next renderer request',async()=>{
  await generateMetadata(props());++h.request;h.detail.mockRejectedValueOnce(new PublicContentSourceError('NOT_FOUND',404));await expect(PublicContentPage(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).toHaveBeenCalledTimes(2);
 });
 it('uses verified legacy canonical URL and unknown date without creating a publication timestamp',async()=>{
  const metadata=await generateMetadata(props());expect(metadata.alternates).toEqual({canonical:'https://weact-new.devfor.link/?content='+id});expect(metadata.robots).toEqual({index:false,follow:false,googleBot:{index:false,follow:false}});expect(metadata.description).toBe('현장 이야기');expect(metadata.openGraph).toMatchObject({type:'article',url:'https://weact-new.devfor.link/?content='+id});expect(metadata.openGraph).not.toHaveProperty('publishedTime');
 });
 it('publishes verified date metadata only if the source provided that date',async()=>{
  h.detail.mockResolvedValue({...content(),publishedAt:'2026-01-01T00:00:00Z'});expect((await generateMetadata(props())).openGraph).toMatchObject({publishedTime:'2026-01-01T00:00:00Z',modifiedTime:'2026-10-11T00:00:00Z'});
 });
 it.each(['wp:1','https://evil/',id.toUpperCase(),id+'?preview=true',id+'\n','../secret'])('rejects malformed route identity as 404 before source/config %s',async value=>{
  await expect(PublicContentPage(props(value))).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).not.toHaveBeenCalled();expect(h.config).not.toHaveBeenCalled();
 });
 it.each([{preview:'1'},{nonce:'PRIVATE'},{id:['x','y']},{content:id}])('rejects pilot query input before reading public data %j',async query=>{
  await expect(PublicContentPage({...props(),searchParams:Promise.resolve(query)})).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).not.toHaveBeenCalled();
 });
 it('maps missing/hidden content to notFound in page and metadata without exposing a receipt',async()=>{
  h.detail.mockRejectedValue(new PublicContentSourceError('NOT_FOUND',404));await expect(generateMetadata(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');await expect(PublicContentPage(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).toHaveBeenCalledTimes(1);
 });
 it.each([['SOURCE_UNAVAILABLE',503,'공개된 글을 잠시 불러올 수 없습니다. 다시 시도해 주세요.'],['CONFLICT',409,'글이 변경되었습니다. 다시 불러와 주세요.']] as const)('shows friendly %s source failure, without claiming an HTML HTTP error status',async(code,status,message)=>{
  h.detail.mockRejectedValue(new PublicContentSourceError(code,status));const metadata=await generateMetadata(props());render(await PublicContentPage(props()));expect(screen.getByRole('status').textContent).toBe(message);expect(screen.getByRole('link',{name:'다시 불러오기'}).getAttribute('href')).toBe('/public/content/'+id);expect(screen.queryByText('안전한 본문')).toBeNull();expect(metadata.alternates).toEqual({canonical:null});expect(metadata.robots).toMatchObject({index:false,follow:false});expect(JSON.stringify(metadata)).not.toMatch(/공개 구조 소식|현장 이야기|sha256|modifiedTime|publishedTime/);
 });
 it('keeps private exception text out of metadata and friendly retry HTML',async()=>{
  h.detail.mockRejectedValue(new Error('PRIVATE body SQL token password'));const metadata=await generateMetadata(props());const tree=await PublicContentPage(props());render(tree);expect(document.body.innerHTML+JSON.stringify(metadata)).not.toMatch(/PRIVATE|SQL|token|password/);
 });
 it('treats invalid server config as a safe unavailable result without source requests',async()=>{
  h.config.mockImplementationOnce(()=>{throw new Error('PRIVATE configuration');});const result=await loadPublicRichContentPage(id);expect(result).toEqual({kind:'unavailable'});expect(h.detail).not.toHaveBeenCalled();
 });
 it('escapes source text instead of executing arbitrary markup or image links',async()=>{
  h.detail.mockResolvedValue({...content(),title:'<img src="https://evil/">',document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'<script>PRIVATE</script>'}]}]}});render(await PublicContentPage(props()));expect(screen.getByRole('heading',{level:1}).textContent).toBe('<img src="https://evil/">');expect(document.querySelectorAll('script,iframe')).toHaveLength(0);expect(document.querySelectorAll('img')).toHaveLength(1);expect(document.querySelector('img')?.getAttribute('src')).toMatch(/^\/public\/photos\//);expect(document.querySelector('img')?.getAttribute('src')).not.toContain('evil');
 });
});

describe('CP178 rich story route integration',()=>{
 it('renders source table/list/marks with exact whitespace rather than flattening the body',async()=>{
  const p=(text:string)=>({type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text}]});
  h.detail.mockResolvedValue({...content(),document:{type:'doc',content:[{type:'heading',attrs:{level:2,textAlign:null},content:[{type:'text',text:'소식 소제목',marks:[{type:'bold'}]}]},{type:'bulletList',content:[{type:'listItem',content:[p('실제 목록')]}]},{type:'table',attrs:{weactNextCms:1},content:[{type:'tableRow',content:[{type:'tableCell',attrs:{colspan:1,rowspan:1,colwidth:null},content:[p(' a  b\t\n ')]}]}]}]}});
  render(await PublicContentPage(props()));expect(screen.getByRole('heading',{level:2}).textContent).toBe('소식 소제목');expect(document.querySelector('strong')?.textContent).toBe('소식 소제목');expect(screen.getByRole('listitem').textContent).toBe('실제 목록');expect(screen.getByRole('table').querySelector('td')?.textContent).toBe(' a  b\t\n ');expect(document.querySelectorAll('main#main')).toHaveLength(1);expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1);expect(document.body.textContent).not.toMatch(/본문은 텍스트|미지원|사진은 아직|갤러리·표/);
 });
 it.each([['rescue','story'],['animal_updates','story'],['press','story'],['notice','notice'],['report','report']] as const)('returns to actual%s first pilot page without a defaultcategory guess',async(category,kind)=>{h.detail.mockResolvedValue({...content(),category,kind});render(await PublicContentPage(props()));expect(screen.getByRole('link',{name:'활동 소식으로 돌아가기'}).getAttribute('href')).toBe('/public/stories?category='+category+'&page=1');});
 it('rejects a differently owned source document before rendering its title or SEO',async()=>{h.detail.mockResolvedValue({...content(),publicId:'abcdef12-1234-4234-8234-123456789011',title:'다른 글 비공개 제목'});const metadata=await generateMetadata(props());render(await PublicContentPage(props()));expect(screen.getByRole('status')).toBeTruthy();expect(metadata.alternates).toEqual({canonical:null});expect(document.body.textContent+JSON.stringify(metadata)).not.toContain('다른 글 비공개 제목');expect(document.querySelector('img')).toBeNull();});
 it('has no fake/plain fallback after an unsupported native rich document',async()=>{h.detail.mockResolvedValue({...content(),document:{type:'doc',content:[{type:'html',content:'<p>bad</p>'}]}});render(await PublicContentPage(props()));expect(screen.getByRole('status').textContent).toContain('잠시 불러올 수 없습니다');expect(h.detail).toHaveBeenCalledTimes(1);expect(document.querySelector('img')).toBeNull();});
 it.each([null,[],{}, {id:['wrong']}, {id,other:'PRIVATE'}])('rejects malformed params or query before source %#',async raw=>{await expect(PublicContentPage({params:Promise.resolve(raw) as unknown as Promise<{id:string}>})).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.detail).not.toHaveBeenCalled();expect(h.config).not.toHaveBeenCalled();});
 it('awaits both routeparameters and query before creating any source',async()=>{let resolve!:(value:{id:string})=>void;const pending=PublicContentPage({params:new Promise(done=>{resolve=done;}),searchParams:Promise.resolve({})});await Promise.resolve();expect(h.config).not.toHaveBeenCalled();resolve({id});await pending;expect(h.detail).toHaveBeenCalledExactlyOnceWith(id);});
});
