import Link from 'next/link';
export function CmsPagination({page,total,perPage,label='목록 페이지',href,onPageChange,disabled=false}:{page:number;total:number;perPage:number;label?:string;href?:(page:number)=>string;onPageChange?:(page:number)=>void;disabled?:boolean}){
 const last=Math.max(1,Math.ceil(total/perPage)),current=Math.min(last,Math.max(1,page)),start=Math.max(1,Math.min(current-2,last-4)),end=Math.min(last,start+4),pages=Array.from({length:end-start+1},(_,i)=>start+i);
 const item=(target:number,text:string,blocked=false)=>href&&!blocked&&!disabled?<Link className="cms-pagination__item" href={href(target)} prefetch={false} scroll={false} aria-label={text+' 페이지'}>{text}</Link>:<button type="button" className="cms-pagination__item" disabled={blocked||disabled} aria-label={text+' 페이지'} onClick={onPageChange?()=>onPageChange(target):undefined}>{text}</button>;
 return <nav className="cms-pagination" aria-label={label}>
  <p className="cms-pagination__summary">총 {total.toLocaleString('ko-KR')}건 · {current} / {last}페이지</p>
  <div className="cms-pagination__links">
   {item(1,'처음',current===1)}{item(current-1,'이전',current===1)}
   {start>1&&<span className="cms-pagination__ellipsis" aria-hidden="true">…</span>}
   {pages.map(value=><span key={value}>{value===current?<button type="button" className="cms-pagination__item" aria-label={value+' 페이지, 현재 페이지'} aria-current="page" disabled>{value}</button>:item(value,String(value))}</span>)}
   {end<last&&<span className="cms-pagination__ellipsis" aria-hidden="true">…</span>}
   {item(current+1,'다음',current===last)}{item(last,'마지막',current===last)}
  </div>
 </nav>;
}
