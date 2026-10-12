'use client';
import {useEffect,useRef,useState} from 'react';
import {CmsDataGrid} from './CmsDataGrid';
import type {CmsNativeGridResource} from '@/lib/cms-native-grid-query';
type Props<T>=Parameters<typeof CmsDataGrid<T>>[0]&{resource:CmsNativeGridResource;parseRow:(value:unknown)=>T;statusOptions:{value:string;label:string}[]};
export function CmsRemoteDataGrid<T>({resource,parseRow,statusOptions,...grid}:Props<T>){
 const defaultSort=resource==='schedules'?'start_asc':'updated_desc', [query,setQuery]=useState({q:'',status:'all',sort:defaultSort}),[rows,setRows]=useState(grid.data),[busy,setBusy]=useState(false),[error,setError]=useState(''),[more,setMore]=useState(false),[search,setSearch]=useState(''),[isComposing,setComposing]=useState(false);
 const previousQuery=useRef(query),first=useRef(true),generation=useRef(0),parse=useRef(parseRow);parse.current=parseRow;
 useEffect(()=>{setRows(grid.data);},[grid.data]);
 useEffect(()=>{if(search===query.q||isComposing)return;const timer=setTimeout(()=>setQuery(previous=>({...previous,q:search})),350);return()=>clearTimeout(timer);},[search,query.q,isComposing]);
 useEffect(()=>{
  if(first.current||previousQuery.current===query&&query.q===''&&query.status==='all'&&query.sort===defaultSort){first.current=false;previousQuery.current=query;setRows(grid.data);setError('');setMore(false);setBusy(false);return;}
  previousQuery.current=query;
  const controller=new AbortController(),epoch=++generation.current,timeout=setTimeout(()=>controller.abort(),45000);setBusy(true);setRows([]);setError('');
  void (async()=>{try{const r=await fetch('/api/cms/grid?'+new URLSearchParams({resource,...query}),{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(!r.ok)throw new Error(r.status===401?'로그인이 필요합니다.':r.status===403?'조회 권한이 없습니다.':'목록을 불러오지 못했습니다.');const value=await r.json();if(!value||!Array.isArray(value.items)||value.items.length>100||value.total!==value.items.length||typeof value.hasMore!=='boolean')throw new Error('목록 결과를 확인하지 못했습니다.');const items:T[]=value.items.map((item:unknown)=>parse.current(item));if(new Set(items.map(grid.getRowId)).size!==items.length)throw new Error('목록 결과를 확인하지 못했습니다.');if(!controller.signal.aborted&&generation.current===epoch){setRows(items);setMore(value.hasMore);}}catch(e){if(!controller.signal.aborted&&generation.current===epoch)setError(e instanceof Error?e.message:'조회 오류');}finally{clearTimeout(timeout);if(generation.current===epoch){setBusy(false);if(controller.signal.aborted)setError('조회 시간이 초과됐습니다. 다시 시도해 주세요.');}}})();
  return()=>{clearTimeout(timeout);controller.abort();generation.current++;};
 },[resource,query,grid.data,defaultSort]);
 const keys={title:{asc:'title_asc',desc:'title_desc'},name:{asc:'title_asc',desc:'title_desc'},updatedAt:{asc:'updated_asc',desc:'updated_desc'},...(resource==='popups'||resource==='schedules'?{period:{asc:'start_asc',desc:'start_desc'}}:{})};
 const updateSort=(sort:string)=>setQuery(previous=>({...previous,sort}));
 return <div aria-busy={busy}>
  <form className="cms-catalog-filters" onSubmit={event=>{event.preventDefault();setQuery(previous=>({...previous,q:search}));}}>
   <label><span className="sr-only">검색어</span><input placeholder="검색어 입력" aria-label="검색어" value={search} maxLength={100} onChange={event=>setSearch(event.target.value)} onCompositionStart={()=>setComposing(true)} onCompositionEnd={event=>{setComposing(false);setSearch(event.currentTarget.value);}}/></label>
   <label><span className="sr-only">상태 필터</span><select aria-label="상태 필터" value={query.status} onChange={event=>setQuery(previous=>({...previous,status:event.target.value}))}><option value="all">전체 상태</option>{statusOptions.map(option=><option key={option.value} value={option.value}>{option.label}만</option>)}</select></label>
   <label><span className="sr-only">정렬</span><select aria-label="정렬" value={query.sort} onChange={event=>updateSort(event.target.value)}><option value="updated_desc">최근 수정순</option><option value="updated_asc">오래된 수정순</option><option value="title_asc">이름·제목 오름차순</option><option value="title_desc">이름·제목 내림차순</option>{(resource==='popups'||resource==='schedules')&&<><option value="start_asc">시작 일시 오름차순</option><option value="start_desc">시작 일시 내림차순</option></>}</select></label>
   <button type="submit" className="button">검색</button>
  </form>
  <p role="status" aria-live="polite">{busy?'서버 조회 중…':error||`조회 결과 ${rows.length}건${more?' · 처음 50건 표시':''}`}</p>
  {error&&<button type="button" className="button" onClick={()=>setQuery(previous=>({...previous}))}>다시 조회</button>}
  <CmsDataGrid {...grid} data={rows} serverSort={{value:query.sort,keys,onChange:updateSort}} emptyMessage={busy?'불러오는 중…':error||grid.emptyMessage}/>
 </div>;
}
