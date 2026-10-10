'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import type {EditorDocument,EditorSaveInput} from '@/contracts/cms';
import {conflictBody,conflictLatestValue,missingConflictPhotos} from '@/lib/editor-conflict-client';
import {EditorRequestError} from '@/lib/editor/request-error';
import './editor-conflict-comparison.css';
type Props={owner:EditorDocument;scopeToken?:unknown;snapshot:()=>EditorSaveInput;load:(input:EditorSaveInput,signal:AbortSignal)=>Promise<EditorDocument>;onRebase:(latest:EditorDocument)=>void;onDenied?:(status:401|403)=>void;onBusy?:(active:boolean)=>void;disabled:boolean;canAct:()=>boolean};
export function EditorConflictComparison(props:Props){
 const [comparison,setComparison]=useState<{latest:EditorDocument;mine:EditorSaveInput}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const live=useRef(props);live.current=props;const epoch=useRef(0),controller=useRef<AbortController|null>(null),pending=useRef(false),trigger=useRef<HTMLButtonElement>(null),root=useRef<HTMLElement>(null);
 const allowed=()=>!live.current.disabled&&live.current.canAct()&&!root.current?.closest('[inert], [aria-disabled="true"]');
 useLayoutEffect(()=>{epoch.current++;controller.current?.abort();pending.current=false;setComparison(null);setBusy(false);setError('');return()=>{epoch.current++;controller.current?.abort();pending.current=false;live.current.onBusy?.(false);};},[props.owner.id,props.owner.resource,props.owner.version,props.scopeToken]);
 async function compare(){if(pending.current||!allowed())return;const mine=live.current.snapshot(),owner=live.current.owner,generation=++epoch.current,c=new AbortController();controller.current=c;pending.current=true;setBusy(true);setError('');setComparison(null);live.current.onBusy?.(true);
  try{const latest=conflictLatestValue(await live.current.load(mine,c.signal),owner);if(c.signal.aborted||epoch.current!==generation)return;if(latest.version===owner.version)throw new EditorRequestError('CONFLICT');setComparison({latest,mine});}
  catch(e){if(c.signal.aborted||epoch.current!==generation)return;const code=e instanceof EditorRequestError?e.code:'';if(code==='AUTH_REQUIRED'||code==='FORBIDDEN'){setComparison(null);live.current.onDenied?.(code==='AUTH_REQUIRED'?401:403);}else setError(code==='UNSUPPORTED_CONTENT'?'최신 원문 구조는 이 편집기에서 수정할 수 없습니다. 입력은 유지했습니다.':'최신 글을 비교하지 못했습니다. 입력은 유지했습니다. 다시 확인해 주세요.');}
  finally{if(epoch.current===generation){pending.current=false;setBusy(false);live.current.onBusy?.(false);}}
 }
 function rebase(){if(!comparison||pending.current||!allowed())return;const current=live.current.snapshot();if(JSON.stringify(current)!==JSON.stringify(comparison.mine)){setComparison(null);setError('비교 후 입력이 바뀌었습니다. 현재 입력으로 다시 비교해 주세요.');return;}if(!window.confirm('최신 글을 기준으로 내 입력을 유지해 다시 편집할까요? 아직 저장하지 않습니다.'))return;if(!allowed())return;live.current.onRebase(comparison.latest);}
 function cancelRead(){epoch.current++;controller.current?.abort();pending.current=false;setBusy(false);live.current.onBusy?.(false);setComparison(null);setError('비교를 취소했습니다. 입력은 유지됩니다.');trigger.current?.focus();}
 const missing=comparison?missingConflictPhotos(comparison.mine,comparison.latest):0;
 return <section ref={root} className="editor-conflict" aria-label="저장 충돌 확인"><button ref={trigger} type="button" className="button" disabled={busy||props.disabled} onClick={()=>void compare()}>{busy?'최신 글 불러오는 중…':'최신 글과 비교'}</button>{busy&&<><p role="status">최신 글을 비교하는 중…</p><button type="button" className="button" onClick={cancelRead}>비교 요청 취소</button></>}{error&&<p role="alert">{error}</p>}
  {comparison&&<section aria-label="최신 글과 내 입력 비교"><h3>최신 글과 내 입력 비교</h3><div className="editor-conflict__columns"><div><h4>서버에 저장된 최신 글</h4><p>{comparison.latest.title}</p><pre>{conflictBody(comparison.latest.html,comparison.latest).text}</pre></div><div><h4>내 입력</h4><p>{comparison.mine.title}</p><pre>{conflictBody(comparison.mine.html,comparison.mine).text}</pre></div></div><p>최신 글의 공개 상태와 권한을 기준으로 다시 편집하며 지금은 저장하지 않습니다.</p>{missing>0&&<p role="alert">이전 사진 {missing}장의 현재 연결을 확인할 수 없습니다. 입력은 유지하되 사진을 제거하거나 다시 선택할 때까지 저장을 막습니다.</p>}<div className="editor-conflict__actions"><button type="button" className="button" disabled={props.disabled} onClick={rebase}>내 입력을 유지하여 다시 편집</button><button type="button" className="button" onClick={()=>{setComparison(null);trigger.current?.focus();}}>비교 닫기</button></div></section>}
 </section>;
}
