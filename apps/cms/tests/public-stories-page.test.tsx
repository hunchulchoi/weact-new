import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import PublicStoriesPageRoute,{generateMetadata,dynamic} from '@/app/public/stories/page';
import {parsePublicStoriesPageQuery,loadPublicStoriesPage} from '@/server/public-stories-page';
import {PublicContentSourceError} from '@/server/public-content-error';
import type {PublicStoriesPage} from '@/contracts/public-stories';
const h=vi.hoisted(()=>({list:vi.fn(),runtime:vi.fn(),notFound:vi.fn(),request:0}));
// Tests verify wiring against a renderer-request cache mock, not real HTTP/RSC.
vi.mock('react',async original=>{const actual=await original<typeof import('react')>();return {...actual,cache:(fn:(...args:unknown[])=>unknown)=>{const entries=new Map<string,unknown>();return (...args:unknown[])=>{const key=JSON.stringify([h.request,...args]);if(!entries.has(key))entries.set(key,fn(...args));return entries.get(key);};}};});
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:h.runtime}));
vi.mock('@/infrastructure/postgres-legacy-content-catalog',()=>({PostgresLegacyContentCatalog:class{list=h.list;}}));
vi.mock('next/navigation',()=>({notFound:h.notFound}));
// CP120 view is qualified separately; this suite observes only safe route props.
vi.mock('@/components/PublicStoriesView',()=>({PublicStoriesView:({page,pilotLinks}:{page:PublicStoriesPage;pilotLinks?:boolean})=><div data-testid="public-stories-props" data-pilot-links={String(pilotLinks===true)}>{JSON.stringify(page)}</div>}));
const id='abcdef12-1234-4234-8234-123456789012';
const page=():PublicStoriesPage=>({category:'rescue',layout:'gallery',page:1,perPage:24,hasMore:false,items:[{publicId:id,version:'sha256:'+'a'.repeat(64),kind:'story',category:'rescue',title:'공개 구조 소식',summary:'현장 이야기',publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published',url:'/?content='+id,textOnly:true}]});
beforeEach(()=>{++h.request;h.runtime.mockReturnValue({pool:{}});h.list.mockResolvedValue(page());h.notFound.mockImplementation(()=>{throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');});});
afterEach(()=>{vi.clearAllMocks();});
describe('public list SSR pilot decoded Next searchParams contract',()=>{
 it('selects explicit rescue/page1 defaults and calls the anonymous source once',async()=>{
  render(await PublicStoriesPageRoute());expect(JSON.parse(screen.getByTestId('public-stories-props').textContent!)).toEqual(page());expect(h.list).toHaveBeenCalledExactlyOnceWith({category:'rescue',page:1});expect(dynamic).toBe('force-dynamic');
 });
 it.each(['rescue','animal_updates','press','notice','report'])('accepts the five exact categories only %s',category=>expect(parsePublicStoriesPageQuery({category,page:'2'})).toEqual({category,page:2}));
 it('supports optional category or page defaults but does not introduce an all tab',()=>{
  expect(parsePublicStoriesPageQuery({category:'press'})).toEqual({category:'press',page:1});expect(parsePublicStoriesPageQuery({page:'2'})).toEqual({category:'rescue',page:2});expect(parsePublicStoriesPageQuery({category:'report',page:'10000'})).toEqual({category:'report',page:10000});
 });
 it('uses decoded letter aliases as ordinary canonical values, without claiming a raw URL check',()=>{
  const decoded=Object.fromEntries(new URLSearchParams('category=%72escue&page=1'));expect(parsePublicStoriesPageQuery(decoded)).toEqual({category:'rescue',page:1});
 });
 it.each([{category:'all'},{category:''},{category:'Rescue'},{category:['rescue','press']},{page:['1','2']},{page:'01'},{page:'0'},{page:'10001'},{page:'1.0'},{page:'1e0'},{page:'+1'},{page:' 1'},{page:1},{category:'%72escue'},{category:'https://evil/'},{preview:'1'},{actor:'PRIVATE'},{tab:'rescue'},{page:undefined}])('rejects malformed decoded query before config/source %j',async query=>{
  await expect(PublicStoriesPageRoute({searchParams:Promise.resolve(query as never)})).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.list).not.toHaveBeenCalled();expect(h.runtime).not.toHaveBeenCalled();
 });
 it('reuses one current receipt for metadata and body with primitive cache keys',async()=>{
  h.list.mockResolvedValueOnce(page()).mockRejectedValueOnce(new Error('second fetch would differ'));const query={category:'rescue',page:'1'};const metadata=await generateMetadata({searchParams:Promise.resolve(query)});render(await PublicStoriesPageRoute({searchParams:Promise.resolve({...query})}));expect(h.list).toHaveBeenCalledTimes(1);expect(metadata.title).toEqual({absolute:'구조 소식 · 위액트'});expect(screen.getByTestId('public-stories-props').textContent).toContain('공개 구조 소식');
 });
 it('keeps publication receipts request-scoped and clears a hidden next request',async()=>{
  await generateMetadata({});++h.request;h.list.mockRejectedValueOnce(new PublicContentSourceError('NOT_FOUND',404));await expect(PublicStoriesPageRoute()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.list).toHaveBeenCalledTimes(2);
 });
 it('builds the actual legacy canonical page parameter only from a verified receipt',async()=>{
  h.list.mockResolvedValue({...page(),category:'press',page:2,layout:'feed',items:[]});const metadata=await generateMetadata({searchParams:Promise.resolve({category:'press',page:'2'})});expect(metadata.alternates).toEqual({canonical:'https://weact-next.devfor.link/?view=stories&tab=press&page=2'});expect(metadata.robots).toEqual({index:false,follow:false,googleBot:{index:false,follow:false}});expect(metadata.title).toEqual({absolute:'언론 보도 · 위액트'});expect(JSON.stringify(metadata)).not.toMatch(/story_page|PRIVATE|sha256/);
 });
 it.each([400,404] as const)('maps invalid or missing native page %s to notFound in body and metadata',async status=>{
  h.list.mockRejectedValue(new PublicContentSourceError(status===400?'INVALID_REQUEST':'NOT_FOUND',status));await expect(generateMetadata({})).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');await expect(PublicStoriesPageRoute()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.list).toHaveBeenCalledTimes(1);
 });
 it.each([['SOURCE_UNAVAILABLE',503,'공개 소식을 잠시 불러올 수 없습니다. 다시 시도해 주세요.'],['CONFLICT',409,'소식 목록이 변경되었습니다. 다시 불러와 주세요.']] as const)('shows friendly %s source failure as ordinary HTML, not that HTTP status',async(code,status,message)=>{
  h.list.mockRejectedValue(new PublicContentSourceError(code,status));const props={searchParams:Promise.resolve({category:'press',page:'2'})};const metadata=await generateMetadata(props);render(await PublicStoriesPageRoute(props));expect(screen.getByRole('status').textContent).toBe(message);expect(screen.getByRole('link',{name:'다시 불러오기'}).getAttribute('href')).toBe('/public/stories?category=press&page=2');expect(screen.queryByTestId('public-stories-props')).toBeNull();expect(metadata.alternates).toEqual({canonical:null});expect(metadata.robots).toMatchObject({index:false,follow:false});expect(JSON.stringify(metadata)).not.toContain('공개 구조 소식');
 });
 it('redacts unexpected source/config errors without emitting items, native URLs or customer titles',async()=>{
  h.list.mockRejectedValue(new Error('PRIVATE SQL Cookie token'));const metadata=await generateMetadata({});render(await PublicStoriesPageRoute());expect(document.body.innerHTML+JSON.stringify(metadata)).not.toMatch(/PRIVATE|SQL|Cookie|token|공개 구조 소식|현장 이야기/);
 });
 it('fails closed on missing server configuration without contacting any source',async()=>{
  h.runtime.mockImplementationOnce(()=>{throw new Error('PRIVATE config');});expect(await loadPublicStoriesPage('rescue',1)).toEqual({kind:'unavailable'});expect(h.list).not.toHaveBeenCalled();
 });
});

it('explicitly enables reviewed pilot item links in the actual public stories SSRroute',async()=>{render(await PublicStoriesPageRoute());expect(screen.getByTestId('public-stories-props').getAttribute('data-pilot-links')).toBe('true');const metadata=await generateMetadata({});expect(metadata.alternates).toEqual({canonical:'https://weact-next.devfor.link/?view=stories&tab=rescue&page=1'});expect(metadata.robots).toMatchObject({index:false,follow:false});expect(h.list).toHaveBeenCalledOnce();});
