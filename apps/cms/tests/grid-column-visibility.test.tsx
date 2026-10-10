import {afterEach,describe,expect,it,vi} from 'vitest';
import {render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {ContentGrid} from '@/components/content-grid';
import type {ContentGridProps,ContentSummary} from '@/contracts/cms';

const row:ContentSummary={id:'wp:10',source:'wordpress',sourceId:10,publicId:null,resource:'stories.rescue',title:'구조 이야기',status:'draft',category:'rescue',author:'운영자 이름',createdAt:null,modifiedAt:'2026-10-10T00:00:00Z',publishedAt:null,publicUrl:'/?content=owned',version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false}};
function props(overrides:Partial<ContentGridProps>={}):ContentGridProps{return{
 resource:{id:'stories.rescue',label:'구조 소식',group:'소식과 활동',type:'stories',placement:'구조 소식',publicUrl:null,operations:{view:true,create:false,edit:true,delete:false}},
 result:{items:[row],total:1,page:1,perPage:20,hasMore:false},loading:false,error:null,filters:{q:'',status:'all',sort:'modified_desc'},
 onFiltersChange:vi.fn(),onPageChange:vi.fn(),onRetry:vi.fn(),onEdit:vi.fn(),...overrides,
};}
const core=['제목','상태','분류','작업'];
const auxiliary=['작성자','수정일','공개 위치'];
function table(){return within(screen.getByRole('table',{name:'콘텐츠 목록'}));}
async function open(user:ReturnType<typeof userEvent.setup>){await user.click(screen.getByRole('button',{name:'표시할 열'}));return within(screen.getByRole('group',{name:'표시할 열'}));}
afterEach(()=>vi.restoreAllMocks());

describe('content grid optional columns',()=>{
 it('defaults to all existing columns and exposes only three Korean auxiliary choices',async()=>{
  const user=userEvent.setup();render(<ContentGrid {...props()}/>);for(const header of [...core,...auxiliary])expect(table().getByRole('columnheader',{name:header})).toBeTruthy();
  const toggle=screen.getByRole('button',{name:'표시할 열'});expect(toggle.getAttribute('aria-expanded')).toBe('false');expect(screen.queryByRole('group',{name:'표시할 열'})).toBeNull();
  const group=await open(user);expect(toggle.getAttribute('aria-expanded')).toBe('true');expect(group.getAllByRole('checkbox')).toHaveLength(3);
  expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBe(screen.getByRole('group',{name:'표시할 열'}));
  for(const label of auxiliary)expect((group.getByRole('checkbox',{name:label}) as HTMLInputElement).checked).toBe(true);
  for(const label of core)expect(group.queryByRole('checkbox',{name:label})).toBeNull();
 });
 it.each(auxiliary)('hides and restores %s header and cells without changing titles or actions',async label=>{
  const user=userEvent.setup();render(<ContentGrid {...props()}/>);const group=await open(user);await user.click(group.getByRole('checkbox',{name:label}));
  expect(table().queryByRole('columnheader',{name:label})).toBeNull();expect(table().getAllByRole('cell')).toHaveLength(6);
  if(label==='작성자')expect(table().queryByText(row.author!)).toBeNull();if(label==='공개 위치')expect(table().queryByRole('link',{name:'공개 위치'})).toBeNull();
  for(const header of core)expect(table().getByRole('columnheader',{name:header})).toBeTruthy();expect(table().getByText(row.title)).toBeTruthy();expect(table().getByRole('button',{name:'수정'})).toBeTruthy();
  await user.click(group.getByRole('checkbox',{name:label}));expect(table().getByRole('columnheader',{name:label})).toBeTruthy();expect(table().getAllByRole('cell')).toHaveLength(7);
 });
 it('allows all auxiliary columns to be hidden while keeping four core columns',async()=>{
  const user=userEvent.setup();render(<ContentGrid {...props()}/>);const group=await open(user);for(const label of auxiliary)await user.click(group.getByRole('checkbox',{name:label}));
  expect(table().getAllByRole('columnheader').map(header=>header.textContent)).toEqual(core);expect(table().getAllByRole('cell')).toHaveLength(4);expect(table().getByText(row.title)).toBeTruthy();
 });
 it('preserves permission checks and action/public links while changing visibility',async()=>{
  const user=userEvent.setup();const onEdit=vi.fn();const base=props({onEdit});const readonly={...row,id:'wp:11',title:'읽기 자료',operations:{...row.operations,edit:false}};const denied={...row,id:'wp:12',title:'작업 권한 없음',operations:{...row.operations,view:false}};
  render(<ContentGrid {...base} result={{...base.result!,items:[row,readonly,denied],total:3}}/>);const group=await open(user);await user.click(group.getByRole('checkbox',{name:'작성자'}));
  await user.click(table().getByRole('button',{name:'수정'}));expect(onEdit).toHaveBeenLastCalledWith('wp:10');await user.click(table().getByRole('button',{name:'보기'}));expect(onEdit).toHaveBeenLastCalledWith('wp:11');
  const deniedRow=table().getByText(denied.title).closest('tr')!;expect(within(deniedRow).queryByRole('button')).toBeNull();
  const link=table().getAllByRole('link',{name:'공개 위치'})[0]!;expect(link.getAttribute('href')).toBe(row.publicUrl);expect(link.getAttribute('target')).toBe('_blank');
 });
 it('keeps core columns with no action callback and does not introduce actions',async()=>{
  const user=userEvent.setup();render(<ContentGrid {...props({onEdit:undefined})}/>);const group=await open(user);for(const label of auxiliary)await user.click(group.getByRole('checkbox',{name:label}));
  expect(table().getAllByRole('columnheader').map(header=>header.textContent)).toEqual(core);expect(table().queryByRole('button')).toBeNull();
 });
 it('supports keyboard expansion, checkbox Space and Escape focus restoration',async()=>{
  const user=userEvent.setup();render(<ContentGrid {...props()}/>);const toggle=screen.getByRole('button',{name:'표시할 열'});toggle.focus();await user.keyboard('{Enter}');
  const checkbox=within(screen.getByRole('group',{name:'표시할 열'})).getByRole('checkbox',{name:'작성자'});checkbox.focus();await user.keyboard(' ');expect(table().queryByRole('columnheader',{name:'작성자'})).toBeNull();
  await user.keyboard('{Escape}');expect(screen.queryByRole('group',{name:'표시할 열'})).toBeNull();expect(document.activeElement).toBe(toggle);expect(toggle.getAttribute('aria-expanded')).toBe('false');
 });
 it.each(['loading','empty','error'] as const)('keeps choices usable during %s and reapplies them when rows return',async state=>{
  const user=userEvent.setup();const base=props();const {rerender}=render(<ContentGrid {...base}/>);const group=await open(user);await user.click(group.getByRole('checkbox',{name:'작성자'}));
  rerender(<ContentGrid {...base} loading={state==='loading'} error={state==='error'?'다시 확인해 주세요.':null} result={state==='empty'?{...base.result!,items:[],total:0}:null}/>);
  expect(screen.queryByRole('table')).toBeNull();expect(within(screen.getByRole('group',{name:'표시할 열'})).getByRole('checkbox',{name:'작성자'})).toBeTruthy();
  rerender(<ContentGrid {...base}/>);expect(table().queryByRole('columnheader',{name:'작성자'})).toBeNull();expect(table().getByText(row.title)).toBeTruthy();
 });
 it('resets all choices on resource changes including navigation back',async()=>{
  const user=userEvent.setup();const base=props();const {rerender}=render(<ContentGrid {...base}/>);const group=await open(user);await user.click(group.getByRole('checkbox',{name:'작성자'}));
  rerender(<ContentGrid {...base} resource={{...base.resource,id:'stories.press',label:'언론 보도'}}/>);for(const header of auxiliary)expect(table().getByRole('columnheader',{name:header})).toBeTruthy();expect(screen.queryByRole('group',{name:'표시할 열'})).toBeNull();
  rerender(<ContentGrid {...base}/>);expect(table().getByRole('columnheader',{name:'작성자'})).toBeTruthy();
 });
 it('keeps choices in memory without storage writes or backend filter/page callbacks',async()=>{
  const user=userEvent.setup();const stored=vi.spyOn(Storage.prototype,'setItem');const base=props();render(<ContentGrid {...base}/>);const group=await open(user);for(const label of auxiliary)await user.click(group.getByRole('checkbox',{name:label}));
  expect(stored).not.toHaveBeenCalled();expect(base.onFiltersChange).not.toHaveBeenCalled();expect(base.onPageChange).not.toHaveBeenCalled();expect(base.onEdit).not.toHaveBeenCalled();expect(document.cookie).not.toMatch(/column/i);
 });
});
