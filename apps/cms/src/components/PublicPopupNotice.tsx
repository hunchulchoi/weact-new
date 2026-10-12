'use client';
import {useEffect,useId,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import type {PublicPopupRecord} from '@/contracts/popups';
import './public-popup-notice.css';

export function PublicPopupNotice({items}:{items:PublicPopupRecord[]}){
 const [open,setOpen]=useState(items.length>0),dialog=useRef<HTMLDialogElement>(null),titleId=useId();
 useEffect(()=>{const node=dialog.current;if(node?.open){node.close();node.showModal();}},[]);
 if(!open||items.length===0)return null;
 function keydown(event:KeyboardEvent<HTMLDialogElement>){if(event.key==='Escape'){event.preventDefault();dialog.current?.close();setOpen(false);}}
 return <dialog ref={dialog} open aria-modal="true" aria-labelledby={titleId} className="public-popup" onKeyDown={keydown}>
  <div className="public-popup__header"><p className="public-popup__eyebrow">WEACT NOTICE</p><button type="button" className="public-popup__close" aria-label="안내 닫기" onClick={()=>{dialog.current?.close();setOpen(false);}}>닫기 <span aria-hidden="true">×</span></button></div>
  <div className="public-popup__body"><h2 id={titleId}>위액트 안내</h2>{items.map(item=><article key={item.id} className="public-popup__item"><h3>{item.title}</h3><p>{item.message}</p>{item.buttonLabel&&item.buttonUrl&&<a className="public-popup__link" href={item.buttonUrl}>{item.buttonLabel}<span aria-hidden="true">↗</span></a>}</article>)}</div>
 </dialog>;
}
