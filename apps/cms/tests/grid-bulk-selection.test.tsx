import {afterEach,describe,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {ContentGrid} from '@/components/content-grid';
import type {ContentGridProps,ContentSummary,CmsStatus} from '@/contracts/cms';

const version='sha256:'+'a'.repeat(64);
function row(id:number,status:CmsStatus='draft'):ContentSummary{return {id:'wp:'+id,source:'wordpress',sourceId:id,publicId:null,resource:'stories.rescue',title:'구조 글 '+id,status,category:'rescue',author:'담당자',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version,operations:{view:true,create:false,edit:true,delete:false}};}
function props(overrides:Partial<ContentGridProps>={}):ContentGridProps{return {
 resource:{id:'stories.rescue',label:'구조 소식',group:'소식과 활동',type:'stories',placement:'구조 소식',publicUrl:null,operations:{view:true,create:true,edit:true,delete:false}},
 result:{items:[row(1),row(2)],total:40,page:1,perPage:20,hasMore:true},loading:false,error:null,filters:{q:'',status:'all',sort:'modified_desc'},
 onFiltersChange:vi.fn(),onPageChange:vi.fn(),onRetry:vi.fn(),onEdit:vi.fn(),onCreate:vi.fn(),onBulkPublication:vi.fn(),...overrides,
};}
const table=()=>within(screen.getByRole('table',{name:'콘텐츠 목록'}));
const select=(id:number)=>table().getByRole('checkbox',{name:'구조 글 '+id+' 선택'});
afterEach(()=>vi.restoreAllMocks());

describe('current-page bulk publication selection',()=>{
 it('keeps bulk controls hidden without the callback and for non-story resources',()=>{
  const base=props({onBulkPublication:undefined});const view=render(<ContentGrid {...base}/>);expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.queryByText(/선택한 .*개/)).toBeNull();
  view.rerender(<ContentGrid {...props()} resource={{...base.resource,id:'about',type:'page'}}/>);expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.queryByRole('button',{name:'선택한 글 공개'})).toBeNull();
 });
 it('selects only editable visible draft/published rows on this page, with a bounded select-all',async()=>{
  const user=userEvent.setup();const base=props();const items=[row(1),row(2,'publish'),row(3,'private'),row(4,'future'),row(5,'trash'),{...row(6),operations:{...row(6).operations,edit:false}},{...row(7),operations:{...row(7).operations,view:false}}];render(<ContentGrid {...base} result={{...base.result!,items}}/>);
  await user.click(table().getByRole('checkbox',{name:'현재 페이지 모두 선택'}));expect(select(1)).toHaveProperty('checked',true);expect(select(2)).toHaveProperty('checked',true);for(const id of [3,4,5,6,7]){expect(select(id)).toHaveProperty('disabled',true);expect(select(id)).toHaveProperty('checked',false);}
  expect(screen.getByText('선택한 2개 · 현재 페이지에서만 선택합니다.')).toBeTruthy();expect(screen.getByRole('button',{name:'선택한 글 공개'})).toHaveProperty('disabled',true);expect(screen.getByRole('button',{name:'선택한 글 숨김'})).toHaveProperty('disabled',true);expect(screen.getByText('같은 상태의 글을 선택해 주세요.')).toBeTruthy();
 });
 it.each([{intent:'publish',status:'draft',button:'선택한 글 공개',confirm:'2개 공개 확인'},{intent:'private',status:'publish',button:'선택한 글 숨김',confirm:'2개 숨김 확인'}] as const)('confirms exact targets and calls %s once with immutable IDs/versions',async({intent,status,button,confirm})=>{
  const user=userEvent.setup();const base=props();const items=[row(1,status),{...row(2,status),title:'<img src=x> 구조 글'}];render(<ContentGrid {...base} result={{...base.result!,items}}/>);await user.click(table().getByRole('checkbox',{name:'현재 페이지 모두 선택'}));await user.click(screen.getByRole('button',{name:button}));const dialog=within(screen.getByRole('dialog',{name:confirm}));expect(dialog.getByText('구조 글 1')).toBeTruthy();expect(dialog.getByText('<img src=x> 구조 글')).toBeTruthy();expect(dialog.getByText('wp:1')).toBeTruthy();expect(dialog.getByText('wp:2')).toBeTruthy();expect(screen.getByRole('dialog').querySelector('img')).toBeNull();expect(base.onBulkPublication).not.toHaveBeenCalled();
  const proceed=dialog.getByRole('button',{name:'확인하고 실행'});fireEvent.click(proceed);fireEvent.click(proceed);expect(base.onBulkPublication).toHaveBeenCalledTimes(1);expect(base.onBulkPublication).toHaveBeenCalledWith(intent,items.map(({id,version,title,status})=>({id,version,title,status})));expect(screen.queryByRole('dialog')).toBeNull();expect(select(1)).toHaveProperty('checked',false);
 });
 it('cancels with Escape, restores trigger focus and supports keyboard selection',async()=>{
  const user=userEvent.setup();const base=props();render(<ContentGrid {...base}/>);select(1).focus();await user.keyboard(' ');const trigger=screen.getByRole('button',{name:'선택한 글 공개'});await user.click(trigger);expect(screen.getByRole('dialog',{name:'1개 공개 확인'})).toBeTruthy();await user.keyboard('{Escape}');expect(screen.queryByRole('dialog')).toBeNull();expect(document.activeElement).toBe(trigger);expect(base.onBulkPublication).not.toHaveBeenCalled();expect(select(1)).toHaveProperty('checked',true);
 });
 it('keeps keyboard focus inside the confirmation and blocks a stale confirm after busy begins',async()=>{
  const user=userEvent.setup();const base=props();const view=render(<ContentGrid {...base}/>);await user.click(select(1));await user.click(screen.getByRole('button',{name:'선택한 글 공개'}));const dialog=within(screen.getByRole('dialog'));const confirm=dialog.getByRole('button',{name:'확인하고 실행'}),cancel=dialog.getByRole('button',{name:'취소'});expect(document.activeElement).toBe(confirm);await user.tab();expect(document.activeElement).toBe(cancel);await user.tab({shift:true});expect(document.activeElement).toBe(confirm);view.rerender(<ContentGrid {...base} bulkBusy/>);fireEvent.click(confirm);expect(base.onBulkPublication).not.toHaveBeenCalled();expect(screen.queryByRole('dialog')).toBeNull();
 });
 it('refuses conflicting duplicate IDs instead of choosing a payload for the same identity',async()=>{
  const user=userEvent.setup();const base=props();render(<ContentGrid {...base} result={{...base.result!,items:[row(1),{...row(1,'publish'),title:'중복 ID 글'}]}}/>);const all=table().getByRole('checkbox',{name:'현재 페이지 모두 선택'});expect(all).toHaveProperty('disabled',true);await user.click(all);expect(screen.getByRole('button',{name:'선택한 글 공개'})).toHaveProperty('disabled',true);expect(base.onBulkPublication).not.toHaveBeenCalled();
 });
 it.each(['resource','filter','page','version','rights','loading','error'] as const)('clears selection and stale confirmation when %s changes',async change=>{
  const user=userEvent.setup();const base=props();const view=render(<ContentGrid {...base}/>);await user.click(select(1));await user.click(screen.getByRole('button',{name:'선택한 글 공개'}));const stale=screen.getByRole('button',{name:'확인하고 실행'});
  const updated={...base,...(change==='resource'?{resource:{...base.resource,id:'stories.press'}}:{}),...(change==='filter'?{filters:{...base.filters,q:'구조'}}:{}),...(change==='page'?{result:{...base.result!,page:2}}:{}),...(change==='version'?{result:{...base.result!,items:[{...row(1),version:'sha256:'+'b'.repeat(64)},row(2)]}}:{}),...(change==='rights'?{resource:{...base.resource,operations:{...base.resource.operations,edit:false}}}:{}),...(change==='loading'?{loading:true}:{}),...(change==='error'?{error:'실패'}:{})};view.rerender(<ContentGrid {...updated}/>);expect(screen.queryByRole('dialog')).toBeNull();fireEvent.click(stale);expect(base.onBulkPublication).not.toHaveBeenCalled();if(change!=='loading'&&change!=='error')expect(select(1)).toHaveProperty('checked',false);
 });
 it('blocks selection, filter/page/edit/create and retry controls while the operation is busy',async()=>{
  const user=userEvent.setup();const base=props({bulkBusy:true,result:{...props().result!,page:2}});const view=render(<ContentGrid {...base}/>);for(const control of screen.getAllByRole('checkbox'))expect(control).toHaveProperty('disabled',true);for(const name of ['이전 페이지','다음 페이지','새 글 작성','표시할 열'])expect(screen.getByRole('button',{name})).toHaveProperty('disabled',true);for(const control of screen.getAllByRole('combobox'))expect(control).toHaveProperty('disabled',true);expect(screen.getByRole('textbox',{name:'제목 검색'})).toHaveProperty('disabled',true);for(const control of screen.getAllByRole('button',{name:'수정'}))expect(control).toHaveProperty('disabled',true);await user.click(select(1));expect(base.onBulkPublication).not.toHaveBeenCalled();view.rerender(<ContentGrid {...base} error="실패"/>);expect(screen.getByRole('button',{name:'다시 시도'})).toHaveProperty('disabled',true);
 });
 it('preserves optional column choices while adding selection and always keeping core columns',async()=>{
  const user=userEvent.setup();render(<ContentGrid {...props()}/>);await user.click(screen.getByRole('button',{name:'표시할 열'}));const choices=within(screen.getByRole('group',{name:'표시할 열'}));for(const name of ['작성자','수정일','공개 위치'])await user.click(choices.getByRole('checkbox',{name}));await user.click(select(1));for(const name of ['제목','분류','상태','작업'])expect(table().getByRole('columnheader',{name})).toBeTruthy();expect(table().getAllByRole('cell')).toHaveLength(10);expect(select(1)).toHaveProperty('checked',true);
 });
 it('refuses oversized pages and never persists selection to browser storage',async()=>{
  const user=userEvent.setup();const stored=vi.spyOn(Storage.prototype,'setItem');const base=props();const view=render(<ContentGrid {...base}/>);await user.click(select(1));expect(stored).not.toHaveBeenCalled();view.rerender(<ContentGrid {...base} result={{...base.result!,items:Array.from({length:21},(_,index)=>row(index+1))}}/>);expect(table().getByRole('checkbox',{name:'현재 페이지 모두 선택'})).toHaveProperty('disabled',true);for(const control of table().getAllByRole('checkbox'))expect(control).toHaveProperty('checked',false);
 });
});
