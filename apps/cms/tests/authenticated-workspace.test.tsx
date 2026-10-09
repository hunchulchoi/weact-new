import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthenticatedWorkspace } from '../src/components/authenticated-workspace';
const operations={view:true,create:false,edit:false,delete:false};
const resource={id:'stories.rescue',label:'구조 소식',group:'소식과 활동',type:'stories' as const,placement:'활동 소식 · 구조 소식',publicUrl:null,operations};
const item={id:'wp:10',source:'wordpress' as const,sourceId:10,publicId:null,resource:resource.id,title:'실제 원문',status:'publish' as const,category:'rescue' as const,author:'운영자',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'b'.repeat(64),operations};
const initialPage={items:[item],total:1,page:1,perPage:20,hasMore:false};
afterEach(()=>vi.unstubAllGlobals());
describe('real read-only workspace',()=>{
 it('shows real data and a read-only detail, not synthetic save controls',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...item,html:'<p>확인할 원문</p>',compatibility:{editable:false,warnings:['읽기 전용']}})));
  render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={initialPage}/>);
  expect(screen.getByText('실제 원문')).toBeTruthy();expect(screen.queryByText(/예시입니다/)).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'보기'}));
  await waitFor(()=>expect(screen.getByText('확인할 원문')).toBeTruthy());
  expect(screen.queryByLabelText('사진 파일 선택')).toBeNull();expect(screen.queryByRole('textbox', {name:'제목'})).toBeNull();expect(screen.queryByRole('button',{name:'게시'})).toBeNull();
 });
 it('offers pending uploads only on the editable fixture detail',async()=>{
  const editable={...item,status:'draft',operations:{...operations,edit:true},html:'<p>초안</p>',compatibility:{editable:true,warnings:[]}};
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(editable)));
  render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={initialPage}/>);
  fireEvent.click(screen.getByRole('button',{name:'보기'}));
  await waitFor(()=>expect(screen.getByLabelText('사진 파일 선택')).toBeTruthy());
  expect(screen.getByRole('button',{name:'사진 선택'}).hasAttribute('disabled')).toBe(false);
 });
 it('clears visible data when the source denies access after permission or session changes',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:{code:'AUTH_REQUIRED',message:'로그인이 필요합니다.'}},{status:401})));
  render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={initialPage}/>);
  fireEvent.change(screen.getByRole('combobox',{name:'상태'}),{target:{value:'draft'}});
  await waitFor(()=>expect(screen.getByText('로그인이 필요합니다.')).toBeTruthy());
  expect(screen.queryByText('실제 원문')).toBeNull();
 });
});
