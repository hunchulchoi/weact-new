'use client';

import {useId,useRef,useState} from 'react';
import './grid-page-jump.css';

type Props={page:number;maxPage:number;scope:string;disabled:boolean;onPageChange:(page:number)=>void};

/** Requests a page through the existing authenticated parent; never reads data itself. */
export function GridPageJump(props:Props){
  const {page,maxPage,scope,disabled}=props;
  if(!Number.isSafeInteger(page)||page<1||page>100000||!Number.isSafeInteger(maxPage)||maxPage<1||maxPage>100000)return null;
  return <PageJumpForm key={JSON.stringify([scope,page,maxPage,disabled])} {...props}/>;
}

function PageJumpForm({page,maxPage,scope,disabled,onPageChange}:Props){
  const id=useId(),helpId=useId(),errorId=useId();
  const key=JSON.stringify([scope,page,maxPage,disabled]);
  const [draft,setDraft]=useState({key,value:String(page),error:false,pending:false});
  const active=draft.key===key?draft:{key,value:String(page),error:false,pending:false};
  const composing=useRef(false),flight=useRef({key,pending:false});
  if(flight.current.key!==key){flight.current={key,pending:false};composing.current=false;}
  const frame={key,disabled,onPageChange};
  const current=useRef(frame);current.current=frame;
  return <form className="weact-grid-page-jump" aria-label="페이지 번호로 이동" onSubmit={event=>{
    event.preventDefault();
    const form=event.currentTarget;
    if(current.current!==frame||disabled||active.pending||flight.current.pending||composing.current
      ||!form.isConnected||form.closest('[inert],[aria-disabled="true"]'))return;
    const value=active.value;
    if(!/^[1-9][0-9]{0,5}$/.test(value)||Number(value)>maxPage){setDraft({...active,error:true});return;}
    if(Number(value)===page)return;
    flight.current={key,pending:true};
    setDraft({...active,error:false,pending:true});
    onPageChange(Number(value));
  }}>
    <label htmlFor={id}>이동할 페이지</label>
    <input id={id} type="text" inputMode="numeric" autoComplete="off" maxLength={6}
      value={active.value} disabled={disabled||active.pending} aria-invalid={active.error||undefined}
      aria-describedby={active.error?`${helpId} ${errorId}`:helpId}
      onChange={event=>{if(!disabled&&!active.pending)setDraft({key,value:event.target.value,error:false,pending:false});}}
      onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}/>
    <span id={helpId}>1~{maxPage}페이지</span>
    <button type="submit" className="weact-workspace__btn" disabled={disabled||active.pending}>페이지 이동</button>
    {active.error?<p id={errorId} role="alert">1부터 {maxPage} 사이의 페이지 번호를 숫자로 입력해 주세요.</p>:null}
  </form>;
}
