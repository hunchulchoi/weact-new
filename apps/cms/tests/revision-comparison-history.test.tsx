import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {RevisionHistory} from '@/components/RevisionHistory';
import type {RevisionDetail} from '@/contracts/cms-revisions';
const version='sha256:'+'a'.repeat(64),revisionVersion='sha256:'+'b'.repeat(64);
const currentDocument={id:'wp:12',resource:'stories.rescue',version,title:'現在 제목',html:'<p>현재 저장 내용</p>'};
const detail:RevisionDetail={contentId:'wp:12',resource:'stories.rescue',version,revisionId:25,revisionVersion,title:'이전 제목',modifiedAt:null,status:'draft',html:'<p>선택 이력 내용</p>',featuredMediaId:0,photoCount:0,restorable:true};
const props={resource:currentDocument.resource,id:currentDocument.id,version,page:{contentId:'wp:12',version,canRestore:true,items:[{id:25,parentId:12,title:'이전 제목',modifiedAt:null,revisionVersion,restorable:true}]},enabled:true,blocked:false,dirty:false,onRestore:vi.fn(async()=>{})};
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();});
describe('revision preview integrates current saved text comparison',()=>{
 it('uses the already-authorized preview and current owner without fetching again or saving',async()=>{
  const fetcher=vi.fn(async()=>Response.json(detail));vi.stubGlobal('fetch',fetcher);render(<RevisionHistory {...props} currentDocument={currentDocument}/>);fireEvent.click(screen.getByRole('button',{name:'이전 제목 이력 보기'}));fireEvent.click(await screen.findByRole('button',{name:'현재 글과 비교'}));expect(screen.getByRole('region',{name:'현재 글과 수정 이력 비교'}).textContent).toContain('현재 저장 내용');expect(fetcher).toHaveBeenCalledTimes(1);expect(props.onRestore).not.toHaveBeenCalled();
 });
 it('withholds comparison when the current owner or saved version is different',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(detail)));render(<RevisionHistory {...props} currentDocument={{...currentDocument,id:'wp:13'}}/>);fireEvent.click(screen.getByRole('button',{name:'이전 제목 이력 보기'}));await screen.findByRole('region',{name:'수정 이력 미리보기'});expect(screen.queryByRole('button',{name:'현재 글과 비교'})).toBeNull();
 });
});
