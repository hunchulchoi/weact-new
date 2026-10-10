import {describe,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {useState} from 'react';
import {ContentGrid} from '@/components/content-grid';
import type {ContentGridProps,ContentPage,ContentSummary} from '@/contracts/cms';

function props(overrides:Partial<ContentGridProps>={}):ContentGridProps {
  return {
    resource:{id:'stories.rescue',label:'구조 소식',group:'소식',type:'stories',placement:'구조 소식',publicUrl:null,operations:{view:true,create:false,edit:true,delete:false}},
    result:{items:[],total:19,page:2,perPage:20,hasMore:false},loading:false,error:null,
    filters:{q:'구조',status:'draft',sort:'title_asc'},onFiltersChange:vi.fn(),onPageChange:vi.fn(),onRetry:vi.fn(),...overrides,
  };
}
function row():ContentSummary {
  return {id:'wp:1',source:'wordpress',sourceId:1,publicId:null,resource:'stories.rescue',title:'구조 글',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false}};
}

describe('empty authoritative CMS page navigation',()=>{
  it('keeps the actual total/page and lets keyboard users return from an empty restored page',async()=>{
    const user=userEvent.setup(),base=props();render(<ContentGrid {...base}/>);
    expect(screen.getByText('표시할 콘텐츠가 없습니다.')).toBeTruthy();
    expect(screen.getByText('전체 19건 · 2페이지')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    const previous=screen.getByRole('button',{name:'이전 페이지'});expect(previous).toHaveProperty('disabled',false);
    previous.focus();await user.keyboard('{Enter}');
    expect(base.onPageChange).toHaveBeenCalledExactlyOnceWith(1);
    expect(base.onFiltersChange).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox',{name:'제목 검색'})).toHaveProperty('value','구조');
    expect(screen.getByRole('combobox',{name:'상태'})).toHaveProperty('value','draft');
    expect(screen.getByRole('combobox',{name:'정렬'})).toHaveProperty('value','title_asc');
  });
  it('retains zero total on an empty later page without inventing a new current page',()=>{
    const base=props({result:{items:[],total:0,page:7,perPage:20,hasMore:false}});render(<ContentGrid {...base}/>);
    expect(screen.getByText('전체 0건 · 7페이지')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'이전 페이지'}));
    expect(base.onPageChange).toHaveBeenCalledExactlyOnceWith(6);
  });
  it('keeps both directions disabled on the genuinely empty first page',async()=>{
    const user=userEvent.setup(),base=props({result:{items:[],total:0,page:1,perPage:20,hasMore:false}});render(<ContentGrid {...base}/>);
    expect(screen.getByText('전체 0건 · 1페이지')).toBeTruthy();
    for(const name of ['이전 페이지','다음 페이지']){const button=screen.getByRole('button',{name});expect(button).toHaveProperty('disabled',true);await user.click(button);}
    expect(base.onPageChange).not.toHaveBeenCalled();
  });
  it('uses only authoritative hasMore rather than deriving a later page from total',()=>{
    const base=props({result:{items:[],total:99,page:2,perPage:20,hasMore:false}}),view=render(<ContentGrid {...base}/>);
    expect(screen.getByRole('button',{name:'다음 페이지'})).toHaveProperty('disabled',true);
    view.rerender(<ContentGrid {...base} result={{...base.result!,hasMore:true}}/>);
    fireEvent.click(screen.getByRole('button',{name:'다음 페이지'}));expect(base.onPageChange).toHaveBeenCalledExactlyOnceWith(3);
  });
  it.each(['loading','error','missing'] as const)('does not expose stale totals or navigation during %s',state=>{
    const base=props({...(state==='loading'?{loading:true}:{}),...(state==='error'?{error:'목록 조회 실패'}:{}),...(state==='missing'?{result:null}:{})});
    render(<ContentGrid {...base}/>);
    expect(screen.queryByText(/전체 .*건/)).toBeNull();expect(screen.queryByRole('button',{name:'이전 페이지'})).toBeNull();expect(screen.queryByRole('button',{name:'다음 페이지'})).toBeNull();
  });
  it('blocks empty-page navigation while bulk processing is busy',async()=>{
    const user=userEvent.setup(),base=props({bulkBusy:true});render(<ContentGrid {...base}/>);
    const previous=screen.getByRole('button',{name:'이전 페이지'});expect(previous).toHaveProperty('disabled',true);await user.click(previous);expect(base.onPageChange).not.toHaveBeenCalled();
  });
  it('returns to rows with the original filters and no selection carried from the emptied page',async()=>{
    const user=userEvent.setup(),base=props({onBulkPublication:vi.fn()}),filterChanged=base.onFiltersChange;
    function Harness(){
      const [result,setResult]=useState<ContentPage>({...base.result!,items:[row()]});
      return <><button onClick={()=>setResult({...base.result!,items:[]})}>현재 목록 갱신</button><ContentGrid {...base} result={result} onPageChange={page=>setResult({items:[row()],total:1,page,perPage:20,hasMore:false})}/></>;
    }
    render(<Harness/>);
    await user.click(within(screen.getByRole('table')).getByRole('checkbox',{name:'구조 글 선택'}));
    await user.click(screen.getByRole('button',{name:'현재 목록 갱신'}));
    expect(screen.getByText('선택한 0개 · 현재 페이지에서만 선택합니다.')).toBeTruthy();
    await user.click(screen.getByRole('button',{name:'이전 페이지'}));
    expect(screen.getByText('전체 1건 · 1페이지')).toBeTruthy();
    expect(within(screen.getByRole('table')).getByRole('checkbox',{name:'구조 글 선택'})).toHaveProperty('checked',false);
    expect(filterChanged).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox',{name:'제목 검색'})).toHaveProperty('value','구조');
  });
});
