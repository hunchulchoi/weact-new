import {fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {expect,it,vi} from 'vitest';
import {ContentGrid} from '@/components/content-grid';
import type {ContentGridProps,ContentSummary} from '@/contracts/cms';

const version='sha256:'+'a'.repeat(64);
function row(id:number):ContentSummary{return{id:'wp:'+id,source:'wordpress',sourceId:id,publicId:null,resource:'stories.rescue',title:'구조 글 '+id,status:'draft',category:'rescue',author:null,createdAt:null,publishedAt:null,modifiedAt:null,publicUrl:null,version,operations:{view:true,create:false,edit:true,delete:false}};}
function props(overrides:Partial<ContentGridProps>={}):ContentGridProps{return{
 resource:{id:'stories.rescue',label:'구조 소식',group:'소식과 활동',type:'stories',placement:'구조 소식',publicUrl:null,operations:{view:true,create:false,edit:true,delete:false}},
 result:{items:[row(1),row(2),{...row(3),status:'private'},{...row(4),operations:{...row(4).operations,edit:false}}],total:84,page:3,perPage:20,hasMore:true},loading:false,error:null,filters:{q:'구조',status:'all',sort:'title_asc'},onFiltersChange:vi.fn(),onPageChange:vi.fn(),onRetry:vi.fn(),onBulkPublication:vi.fn(),...overrides,
};}
const rowChoice=(id:number)=>screen.getByRole('checkbox',{name:'구조 글 '+id+' 선택'});
const count=(n:number)=>screen.getByText(`선택한 ${n}개 · 현재 페이지에서만 선택합니다.`);

it('makes the selectable subset explicit instead of implying all filtered results are selected',()=>{
 render(<ContentGrid {...props()}/>);const all=screen.getByRole('checkbox',{name:'현재 페이지 모두 선택'});expect(screen.getByText('현재 페이지 선택 가능 2개 / 표시된 글 4개')).toBeTruthy();expect(screen.getByText('수정할 수 있는 초안·공개 글만 선택할 수 있습니다.')).toBeTruthy();const ids=all.getAttribute('aria-describedby')?.split(/\s+/);expect(ids?.every(id=>document.getElementById(id))).toBe(true);expect(ids?.map(id=>document.getElementById(id)?.textContent).join(' ')).toContain('선택 가능 2개');
 fireEvent.click(all);expect(rowChoice(1)).toHaveProperty('checked',true);expect(rowChoice(2)).toHaveProperty('checked',true);expect(rowChoice(3)).toHaveProperty('checked',false);expect(rowChoice(4)).toHaveProperty('checked',false);count(2);expect(screen.getByText('전체 84건 · 3페이지')).toBeTruthy();
});
it('clears a partial selection in one action without selecting extra rows or calling a write',()=>{
 const base=props();render(<ContentGrid {...base}/>);const clear=screen.getByRole('button',{name:'선택 해제'});expect(clear).toHaveProperty('disabled',true);fireEvent.click(rowChoice(1));const all=screen.getByRole('checkbox',{name:'현재 페이지 모두 선택'});expect(all).toHaveProperty('indeterminate',true);expect(clear).toHaveProperty('disabled',false);fireEvent.click(clear);count(0);expect(rowChoice(1)).toHaveProperty('checked',false);expect(rowChoice(2)).toHaveProperty('checked',false);expect(all).toHaveProperty('indeterminate',false);expect(clear).toHaveProperty('disabled',true);expect(base.onBulkPublication).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'선택한 글 공개'})).toHaveProperty('disabled',true);
});
it('supports keyboard clearing and mixed states without changing filters, sort, page or columns',async()=>{
 const base=props();render(<ContentGrid {...base}/>);fireEvent.click(rowChoice(1));fireEvent.click(screen.getByRole('button',{name:'표시할 열'}));fireEvent.click(within(screen.getByRole('group',{name:'표시할 열'})).getByRole('checkbox',{name:'작성자'}));const clear=screen.getByRole('button',{name:'선택 해제'});clear.focus();await userEvent.keyboard('{Enter}');count(0);expect(screen.getByRole('textbox',{name:'제목 검색'})).toHaveProperty('value','구조');expect(screen.getByRole('combobox',{name:'정렬'})).toHaveProperty('value','title_asc');expect(within(screen.getByRole('table',{name:'콘텐츠 목록'})).queryByRole('columnheader',{name:'작성자'})).toBeNull();expect(base.onFiltersChange).not.toHaveBeenCalled();expect(base.onPageChange).not.toHaveBeenCalled();expect(base.onBulkPublication).not.toHaveBeenCalled();
});
it.each(['page','filter','sort','version','permission'] as const)('does not resurrect cleared selections when %s changes and old scope is restored',change=>{
 const base=props(),view=render(<ContentGrid {...base}/>);fireEvent.click(rowChoice(1));const updated={...base,...(change==='page'?{result:{...base.result!,page:4,items:[row(5)]}}:{}),...(change==='filter'?{filters:{...base.filters,q:'다른 검색'}}:{}),...(change==='sort'?{filters:{...base.filters,sort:'modified_desc' as const}}:{}),...(change==='version'?{result:{...base.result!,items:[{...row(1),version:'sha256:'+'b'.repeat(64)},row(2)]}}:{}),...(change==='permission'?{resource:{...base.resource,operations:{...base.resource.operations,edit:false}}}:{})};view.rerender(<ContentGrid {...updated}/>);count(0);view.rerender(<ContentGrid {...base}/>);count(0);expect(rowChoice(1)).toHaveProperty('checked',false);expect(screen.getByRole('button',{name:'선택 해제'})).toHaveProperty('disabled',true);expect(base.onBulkPublication).not.toHaveBeenCalled();
});
it('keeps clearing locked during confirmation and during actual processing',()=>{
 const base=props(),view=render(<ContentGrid {...base}/>);fireEvent.click(rowChoice(1));fireEvent.click(screen.getByRole('button',{name:'선택한 글 공개'}));const clear=screen.getByRole('button',{name:'선택 해제'});expect(clear).toHaveProperty('disabled',true);fireEvent.click(clear);expect(screen.getByRole('dialog',{name:'1개 공개 확인'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'취소'}));count(1);view.rerender(<ContentGrid {...base} bulkBusy/>);expect(clear).toHaveProperty('disabled',true);fireEvent.click(clear);count(1);expect(base.onBulkPublication).not.toHaveBeenCalled();
});
it('does not show old page counts while loading or failed and adds no selection UI without bulk authority',()=>{
 const base=props(),view=render(<ContentGrid {...base}/>);view.rerender(<ContentGrid {...base} loading/>);expect(screen.queryByText('현재 페이지 선택 가능 2개 / 표시된 글 4개')).toBeNull();view.rerender(<ContentGrid {...base} error="목록 오류"/>);expect(screen.queryByText(/현재 페이지 선택 가능/)).toBeNull();view.rerender(<ContentGrid {...base} onBulkPublication={undefined}/>);expect(screen.queryByRole('button',{name:'선택 해제'})).toBeNull();expect(screen.queryByText(/현재 페이지 선택 가능/)).toBeNull();
});
