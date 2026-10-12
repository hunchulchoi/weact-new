import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import PublicContentPage,{generateMetadata,dynamic} from '@/app/public/content/[id]/page';
import type {PublicRichContentReceipt} from '@/contracts/public-rich-content';
const h=vi.hoisted(()=>({load:vi.fn(),notFound:vi.fn(),request:0}));
vi.mock('react',async original=>{
 const actual=await original<typeof import('react')>();
 return {...actual,cache:(fn:(...args:string[])=>unknown)=>{const entries=new Map<string,unknown>();return (...args:string[])=>{const key=JSON.stringify([h.request,...args]);if(!entries.has(key))entries.set(key,fn(...args));return entries.get(key);};}};
});
vi.mock('@/server/public-rich-content-page',()=>({loadPublicRichContentPage:h.load}));
vi.mock('next/navigation',()=>({notFound:h.notFound}));
const id='abcdef12-1234-4234-8234-123456789012';
const content=():PublicRichContentReceipt=>({publicId:id,version:'sha256:'+'a'.repeat(64),kind:'story',category:'rescue',title:'공개 구조 소식',summary:'현장 이야기',document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'안전한 본문'}]}]},omittedMedia:0,omittedLinks:0,publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published'});
const props=(publicId=id)=>({params:Promise.resolve({id:publicId})});
const ready=()=>({kind:'ready' as const,content:content(),showPhoto:false});
beforeEach(()=>{++h.request;h.load.mockResolvedValue(ready());h.notFound.mockImplementation(()=>{throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');});});
afterEach(()=>vi.clearAllMocks());

describe('PostgreSQL public article route',()=>{
 it('preserves the public UUID URL, renders structured content, and shares one receipt with metadata',async()=>{
  const metadata=await generateMetadata(props());render(await PublicContentPage(props()));
  expect(metadata.title).toEqual({absolute:'공개 구조 소식 · 위액트'});
  expect(metadata.alternates).toEqual({canonical:'https://weact-next.devfor.link/?content='+id});
  expect(screen.getByText('안전한 본문')).toBeTruthy();expect(h.load).toHaveBeenCalledTimes(2);expect(h.load).toHaveBeenNthCalledWith(1,id);expect(h.load).toHaveBeenNthCalledWith(2,id);expect(dynamic).toBe('force-dynamic');
  expect(document.querySelector('img')).toBeNull();
 });
 it('renders rich lists and tables without flattening their content',async()=>{
  h.load.mockResolvedValue({kind:'ready',showPhoto:false,content:{...content(),document:{type:'doc',content:[{type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'구조 기록'}]}]}]},{type:'table',attrs:{weactNextCms:1},content:[{type:'tableRow',content:[{type:'tableCell',attrs:{colspan:1,rowspan:1,colwidth:null},content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'자료'}]}]}]}]}]}}});
  render(await PublicContentPage(props()));expect(screen.getByRole('listitem').textContent).toBe('구조 기록');expect(screen.getByRole('table').querySelector('td')?.textContent).toBe('자료');
 });
 it('does not expose private metadata or error details while PostgreSQL is unavailable',async()=>{
  h.load.mockResolvedValue({kind:'unavailable'});const metadata=await generateMetadata(props());render(await PublicContentPage(props()));
  expect(screen.getByRole('status').textContent).toContain('잠시 불러올 수 없습니다');expect(metadata.alternates).toEqual({canonical:null});expect(metadata.robots).toMatchObject({index:false,follow:false});expect(JSON.stringify(metadata)).not.toMatch(/SQL|password|sha256/);
 });
 it('returns 404 for missing legacy UUIDs and malformed route input',async()=>{
  h.load.mockResolvedValue({kind:'not-found'});await expect(PublicContentPage(props())).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.load).toHaveBeenCalledExactlyOnceWith(id);
  h.load.mockClear();await expect(PublicContentPage(props('../private'))).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');expect(h.load).not.toHaveBeenCalled();
 });
});
