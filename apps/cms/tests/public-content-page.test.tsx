import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import PublicContentPage,{generateMetadata,dynamic} from '@/app/public/content/[id]/page';
import {loadPublicContentPage} from '@/server/public-content-page';
import {PublicContentSourceError} from '@/server/public-content-source';
import type {PublicContent} from '@/contracts/public-content';
const h=vi.hoisted(()=>({detail:vi.fn(),config:vi.fn(),notFound:vi.fn(),request:0}));
// React cache only memoizes inside a renderer request. This mock tests that the
// page/metadata share the one cached loader, not real RSC/HTTP behavior.
vi.mock('react',async original=>{
 const actual=await original<typeof import('react')>();
 return {...actual,cache:(fn:(...args:string[])=>unknown)=>{const entries=new Map<string,unknown>();return (...args:string[])=>{const key=JSON.stringify([h.request,...args]);if(!entries.has(key))entries.set(key,fn(...args));return entries.get(key);};}};
});
vi.mock('@/server/config',()=>({loadConfig:h.config}));
vi.mock('@/server/public-content-source',async original=>{
 const actual=await original<typeof import('@/server/public-content-source')>();return {...actual,PublicContentSource:class{detail=h.detail;}};
});
vi.mock('next/navigation',()=>({notFound:h.notFound}));
const id='abcdef12-1234-4234-8234-123456789012';
const content=():PublicContent=>({publicId:id,version:'sha256:'+'a'.repeat(64),kind:'story',category:'rescue',title:'공개 구조 소식',summary:'현장 이야기',bodyText:'안전한 본문',publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published',url:'/?content='+id,textOnly:true});
const props=(publicId=id)=>({params:Promise.resolve({id:publicId})});
beforeEach(()=>{++h.request;h.config.mockReturnValue({sourceOrigin:'https://weact-new.devfor.link'});h.detail.mockResolvedValue(content());h.notFound.mockImplementation(()=>{throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');});});
afterEach(()=>{vi.clearAllMocks();});
describe('public document SSR pilot, without root routing cutover',()=>{
 it('renders the public text article and opt-in selected photo through one anonymous validated document source call',async()=>{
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
  h.config.mockImplementationOnce(()=>{throw new Error('PRIVATE configuration');});const result=await loadPublicContentPage(id);expect(result).toEqual({kind:'unavailable'});expect(h.detail).not.toHaveBeenCalled();
 });
 it('escapes source text instead of executing arbitrary markup or image links',async()=>{
  h.detail.mockResolvedValue({...content(),title:'<img src="https://evil/">',bodyText:'<script>PRIVATE</script>'});render(await PublicContentPage(props()));expect(screen.getByRole('heading',{level:1}).textContent).toBe('<img src="https://evil/">');expect(document.querySelectorAll('script,iframe')).toHaveLength(0);expect(document.querySelectorAll('img')).toHaveLength(1);expect(document.querySelector('img')?.getAttribute('src')).toMatch(/^\/public\/photos\//);expect(document.querySelector('img')?.getAttribute('src')).not.toContain('evil');
 });
});
