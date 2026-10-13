'use client';
import {EntryLogout} from './EntryLogout';
import {CmsRemoteDataGrid} from './CmsRemoteDataGrid';
import {useCallback,useEffect,useState} from 'react';
import type {OwnedCmsDraftListItem} from '@/contracts/owned-cms-draft';
import './owned-cms-draft-list.css';

const RESOURCES={'stories.rescue':'구조 소식','stories.animal_updates':'구조 동물 소식','stories.press':'언론 보도','stories.notice':'공지사항','stories.report':'활동 보고'} as const;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type List={items:OwnedCmsDraftListItem[];hasMore:boolean};
function value(raw:unknown):List|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const data=raw as Record<string,unknown>,rawItems=data.items;
 if(!Array.isArray(rawItems)||rawItems.length>50||typeof data.hasMore!=='boolean')return null;
 const row={items:rawItems,hasMore:data.hasMore},ids=new Set<string>(),items:OwnedCmsDraftListItem[]=[];
 for(const candidate of row.items){if(!candidate||typeof candidate!=='object'||Array.isArray(candidate))return null;const item=candidate as Record<string,unknown>;
  if(Object.keys(item).length!==6||typeof item.id!=='string'||!UUID.test(item.id)||ids.has(item.id)||typeof item.resource!=='string'||!Object.hasOwn(RESOURCES,item.resource)||!Number.isSafeInteger(item.version)||(item.version as number)<1||typeof item.title!=='string'||!item.title.isWellFormed()||!item.title.trim()||typeof item.updatedAt!=='string'||!Number.isFinite(Date.parse(item.updatedAt))||!['draft','published','revoked','scheduled'].includes(item.status as string))return null;
  ids.add(item.id);items.push(item as unknown as OwnedCmsDraftListItem);
 }
 return {items,hasMore:row.hasMore};
}
const labels={draft:'초안',published:'공개 중',revoked:'철회됨',scheduled:'예약'} as const;
function safeError(response:Response){return response.status===401?'AUTH_REQUIRED':'SOURCE_UNAVAILABLE';}

export function OwnedCmsDraftList(){
 const [list,setList]=useState<List|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState<string|null>(null),[notice,setNotice]=useState('');
 const load=useCallback(async()=>{setError('');try{const response=await fetch('/api/cms/owned-drafts',{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!response.ok){setError(safeError(response));return;}const parsed=value(await response.json());if(!parsed){setError('SOURCE_UNAVAILABLE');return;}setList(parsed);}catch{setError('SOURCE_UNAVAILABLE');}},[]);
 useEffect(()=>{void load();},[load]);
 async function publication(item:OwnedCmsDraftListItem,operation:'publish'|'revoke'){
  if(busy)return;const action=operation==='publish'?'게시':'철회',prompt=operation==='publish'?'초안을 공개하시겠어요? 철회 후에는 이 초안을 다시 게시할 수 없습니다.':'공개를 철회하시겠어요? 철회한 글은 다시 게시할 수 없습니다.';
  if(!window.confirm(prompt))return;setBusy(item.id);setNotice('');setError('');
  try{const response=await fetch(`/api/cms/owned-drafts/${item.id}/publish`,{method:operation==='publish'?'POST':'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource:item.resource,version:item.version})});if(!response.ok)throw new Error(String(response.status));setNotice(operation==='publish'?'글을 공개했습니다.':'공개를 철회했습니다.');await load();}
  catch{setError(`${action}하지 못했습니다. 최신 상태를 다시 불러와 주세요.`);}finally{setBusy(null);}
 }
 async function remove(item:OwnedCmsDraftListItem){
  if(busy||!window.confirm('이 글을 삭제하시겠어요? 삭제한 글은 목록에서 사라집니다.'))return;
  setBusy(item.id);setError('');setNotice('');
  try{const response=await fetch(`/api/cms/owned-drafts/${item.id}`,{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource:item.resource,version:item.version})});if(!response.ok)throw new Error();setNotice('글을 삭제했습니다.');await load();}catch{setError('삭제하지 못했습니다. 공개 중인 글은 먼저 공개를 철회해 주세요.');}finally{setBusy(null);}
 }
 return <main id="main" className="owned-draft-list">
  <header className="owned-draft-list__header"><a href="/admin/owned-drafts">위액트 CMS</a><EntryLogout blocked={busy!==null}/></header>
  <div className="owned-draft-list__intro"><p>Next CMS</p><h1>활동 소식</h1><p>직접 작성한 소식과 공개 상태를 관리합니다.</p></div>
  <div className="owned-draft-list__actions"><a className="button button-primary" href="/admin/owned-drafts/new">새 활동 소식 작성</a></div>
  <p className="owned-draft-list__policy">초안은 글쓴이 본인만 관리할 수 있습니다. 공개 글을 철회하면 다시 게시할 수 없습니다.</p>
  {error==='AUTH_REQUIRED'?<section role="status" className="owned-draft-list__state"><p>로그인이 필요합니다.</p><a className="button" href="/admin/login">Next CMS 로그인</a></section>:error?<section role="alert" className="owned-draft-list__state"><p>소식 목록을 불러오지 못했습니다.</p><button type="button" className="button" onClick={()=>void load()}>다시 시도</button></section>:list===null?<p role="status" className="owned-draft-list__state">불러오는 중…</p>:<>
   {notice&&<p role="status" aria-live="polite">{notice}</p>}
   <CmsRemoteDataGrid initialHasMore={list.hasMore} resource="story_drafts" parseRow={raw=>{const parsed=value({items:[raw],hasMore:false});if(!parsed)throw new Error('초안 결과를 확인하지 못했습니다.');return parsed.items[0]!;}} statusOptions={[{value:'draft',label:'초안'},{value:'published',label:'공개 중'},{value:'revoked',label:'철회됨'},{value:'scheduled',label:'예약'}]} data={list.items} getRowId={item=>item.id} label="활동 소식 초안 목록" emptyMessage="아직 작성한 소식이 없습니다." columns={[
 {accessorKey:'title',header:'제목',cell:({row:{original:item}})=>item.status==='draft'?<a href={`/admin/owned-drafts/${item.id}?resource=${item.resource}`}>{item.title}</a>:item.title},
 {accessorKey:'resource',header:'게시판',cell:({row})=>RESOURCES[row.original.resource]},
 {accessorKey:'status',header:'상태',cell:({row:{original:item}})=><span className={'owned-draft-list__status owned-draft-list__status--'+item.status}>{labels[item.status]}</span>},
 {accessorKey:'updatedAt',header:'수정일',cell:({row:{original:item}})=><time dateTime={item.updatedAt}>{new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium'}).format(new Date(item.updatedAt))}</time>},
 {id:'actions',header:'관리',cell:({row:{original:item}})=><div className="cms-data-grid__actions">{item.status==='draft'&&<button type="button" className="button button-primary" disabled={busy!==null} onClick={()=>void publication(item,'publish')}>{busy===item.id?'처리 중…':'게시'}</button>}{(item.status==='published'||item.status==='scheduled')&&<button type="button" className="button" disabled={busy!==null} onClick={()=>void publication(item,'revoke')}>{busy===item.id?'처리 중…':'공개 철회'}</button>}{(item.status==='draft'||item.status==='revoked')&&<button type="button" className="button" disabled={busy!==null} onClick={()=>void remove(item)}>삭제</button>}{item.status==='published'&&<a className="button" href={`/public/content/${item.id}`} target="_blank" rel="noreferrer">공개 글 보기</a>}</div>},
 ]}/>
  </>}
 </main>;
}
