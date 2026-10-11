'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import {BOARD_LAYOUT_NAMES,boardLayoutsValue,boardLayoutSaveInput,type BoardLayout,type BoardLayoutResource,type BoardLayoutsPage,type BoardLayoutSaveInput} from '@/contracts/board-layouts';
import './board-layout-workspace.css';
export type BoardLayoutWorkspaceProps={initialPage:BoardLayoutsPage;scopeToken:unknown;onSave?:(input:BoardLayoutSaveInput,signal:AbortSignal)=>Promise<BoardLayoutsPage>;onReload?:(signal:AbortSignal)=>Promise<BoardLayoutsPage>};
type Frame={props:BoardLayoutWorkspaceProps;fingerprint:string|null};
type Draft={resource:BoardLayoutResource;layout:BoardLayout;frame:Frame;version:string};
type Flight={controller:AbortController;timer:ReturnType<typeof setTimeout>|null;finish:()=>void};
const errorText='처리 결과를 확인하지 못했습니다. 현재 설정을 다시 확인해 주세요.';
function decode(value:unknown){try{return boardLayoutsValue(value);}catch{return null;}}
function stamp(value:unknown){const page=decode(value);return page?JSON.stringify(page):null;}
function denied(error:unknown){try{return !!error&&typeof error==='object'&&'code'in error&&['AUTH_REQUIRED','FORBIDDEN'].includes(String(error.code));}catch{return false;}}
/** Native presentation values only. A trusted callback must enforce current authority and CAS. */
export function BoardLayoutWorkspace(props:BoardLayoutWorkspaceProps){
 const decoded=decode(props.initialPage),frame:Frame={props,fingerprint:stamp(props.initialPage)},latest=useRef(frame);latest.current=frame;
 const [page,setPage]=useState<BoardLayoutsPage|null>(()=>decoded),pageRef=useRef(page),[draft,setDraft]=useState<Draft|null>(null),draftRef=useRef<Draft|null>(null),[phase,setPhase]=useState<'idle'|'pending'|'blocked'|'reload'>('idle'),[message,setMessage]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null);
 const root=useRef<HTMLElement>(null),alive=useRef(false),busy=useRef(false),blocked=useRef(false),flight=useRef<Flight|null>(null),composing=useRef(false),selects=useRef(new Map<string,HTMLSelectElement>());
 function stop(){const f=flight.current;flight.current=null;busy.current=false;if(f){if(f.timer)clearTimeout(f.timer);f.controller.abort();f.finish();}}
 function same(expected:Frame){const current=latest.current;return alive.current&&!!root.current?.isConnected&&current.props.initialPage===expected.props.initialPage&&current.props.scopeToken===expected.props.scopeToken&&current.props.onSave===expected.props.onSave&&current.props.onReload===expected.props.onReload&&expected.fingerprint!==null&&stamp(current.props.initialPage)===expected.fingerprint;}
 function usable(){return !!root.current?.isConnected&&!root.current.closest('[inert], [aria-disabled="true"]');}
 function setCurrent(next:BoardLayoutsPage|null){pageRef.current=next;setPage(next);}
 function clearDraft(){draftRef.current=null;setDraft(null);}
 function invalidate(){stop();clearDraft();blocked.current=true;if(alive.current){setPhase('blocked');setNotice(null);setMessage('현재 설정을 다시 확인해 주세요.');}}
 useLayoutEffect(()=>{alive.current=true;stop();clearDraft();blocked.current=false;composing.current=false;setCurrent(decode(props.initialPage));setPhase('idle');setMessage(null);setNotice(null);return()=>{alive.current=false;stop();draftRef.current=null;};},[props.initialPage,props.scopeToken,props.onSave,props.onReload,frame.fingerprint]);
 function editable(resource:BoardLayoutResource){return !busy.current&&!blocked.current&&pageRef.current?.writesEnabled===true&&pageRef.current.tabs.find(tab=>tab.resource===resource)?.canEdit===true&&typeof latest.current.props.onSave==='function';}
 function change(resource:BoardLayoutResource,value:string){
  if(composing.current||!usable())return;if(!same(frame)){invalidate();return;}if(!editable(resource)||draftRef.current&&draftRef.current.resource!==resource)return;
  const before=pageRef.current!,tab=before.tabs.find(tab=>tab.resource===resource)!;if(value!=='gallery'&&value!=='board'&&value!=='feed')return;
  setMessage(null);setNotice(null);if(value===tab.layout){clearDraft();return;}const next:Draft={resource,layout:value,frame,version:before.version};draftRef.current=next;setDraft(next);
 }
 function cancel(){if(!usable()||composing.current)return;const selected=draftRef.current?.resource;if(!same(frame)){invalidate();return;}const wasSaving=busy.current;stop();clearDraft();if(wasSaving){blocked.current=true;setPhase('blocked');setMessage(errorText);}else{setPhase('idle');setMessage(null);}setNotice(null);if(selected)selects.current.get(selected)?.focus();}
 function begin(timeout:()=>void):{item:Flight;interrupted:Promise<null>}{const controller=new AbortController();let finish!:()=>void;const interrupted=new Promise<null>(resolve=>{finish=()=>resolve(null);});const item:Flight={controller,timer:null,finish};flight.current=item;busy.current=true;item.timer=setTimeout(timeout,45000);return {item,interrupted};}
 function fail(error?:unknown){stop();clearDraft();blocked.current=true;if(!alive.current)return;setPhase('blocked');setNotice(null);setMessage(errorText);if(denied(error))setCurrent(null);}
 async function save(){
  const selected=draftRef.current;if(!selected||busy.current||blocked.current||composing.current||!usable())return;
  if(!same(selected.frame)||!editable(selected.resource)||pageRef.current?.version!==selected.version){invalidate();return;}
  let input:BoardLayoutSaveInput;try{input=boardLayoutSaveInput({resource:selected.resource,layout:selected.layout,version:selected.version,mutationId:crypto.randomUUID()});}catch{setMessage('변경안을 준비하지 못했습니다. 다시 확인해 주세요.');return;}
  const before=boardLayoutsValue(pageRef.current),beforeStamp=stamp(before),{item,interrupted}=begin(()=>fail());setPhase('pending');setMessage(null);setNotice(null);
  try{
   const response=await Promise.race([Promise.resolve(props.onSave!(input,item.controller.signal)).then(value=>({value})),interrupted]);
   if(flight.current!==item||item.controller.signal.aborted)return;if(!same(selected.frame)||!usable()||stamp(pageRef.current)!==beforeStamp){invalidate();return;}if(!response)return;
   const next=boardLayoutsValue(response.value);
   if(next.actor.id!==before.actor.id||next.actor.label!==before.actor.label||next.version===before.version||next.tabs.some((tab,i)=>tab.label!==before.tabs[i].label||tab.layout!==(tab.resource===input.resource?input.layout:before.tabs[i].layout)))throw new Error();
   if(!same(selected.frame)||!usable()||stamp(pageRef.current)!==beforeStamp){invalidate();return;}
   stop();clearDraft();setCurrent(next);blocked.current=false;setPhase('idle');setNotice('표시형 설정을 저장했습니다.');
  }catch(error){if(flight.current===item){if(!same(selected.frame))invalidate();else fail(error);}}
 }
 async function reload(){
  if(busy.current||composing.current||!usable()||typeof props.onReload!=='function')return;
  if(!same(frame)){invalidate();return;}
  const expectedActor=pageRef.current?.actor.id??decode(props.initialPage)?.actor.id;const {item,interrupted}=begin(()=>fail());setPhase('reload');setNotice(null);clearDraft();
  try{const response=await Promise.race([Promise.resolve(props.onReload(item.controller.signal)).then(value=>({value})),interrupted]);if(flight.current!==item||item.controller.signal.aborted)return;if(!same(frame)||!usable()){invalidate();return;}if(!response)return;const next=boardLayoutsValue(response.value);if(next.actor.id!==expectedActor)throw new Error();stop();setCurrent(next);blocked.current=false;setPhase('idle');setMessage(null);setNotice('현재 표시형 설정을 확인했습니다.');}
  catch(error){if(flight.current===item)fail(error);}
 }
 return <section ref={root} className="board-layout-workspace" aria-label="게시판 표시형 설정" aria-busy={phase==='pending'||phase==='reload'} onCompositionStartCapture={()=>{composing.current=true;}} onCompositionEndCapture={()=>{composing.current=false;}} onKeyDownCapture={event=>{if(event.key==='Enter'&&(composing.current||event.nativeEvent.isComposing||event.keyCode===229))event.preventDefault();}}>
  <h2>게시판 표시형 설정</h2><p>활동 소식의 각 탭에 표시할 목록 형태를 선택합니다. 한 번에 한 탭의 표시형을 변경합니다.</p>
  {page?<div className="board-layout-workspace__tabs">{page.tabs.map(tab=><section key={tab.resource} aria-label={tab.label}><h3>{tab.label}</h3><p>현재: {BOARD_LAYOUT_NAMES[tab.layout]}</p><label>{tab.label} 표시형<select ref={node=>{if(node)selects.current.set(tab.resource,node);else selects.current.delete(tab.resource);}} aria-label={tab.label+' 표시형'} value={draft?.resource===tab.resource?draft.layout:tab.layout} disabled={phase!=='idle'||!page.writesEnabled||!tab.canEdit||!props.onSave||!!draft&&draft.resource!==tab.resource} onChange={event=>change(tab.resource,event.target.value)}>{Object.entries(BOARD_LAYOUT_NAMES).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>{draft?.resource===tab.resource&&<p>변경안: {BOARD_LAYOUT_NAMES[draft.layout]}</p>}</section>)}</div>:<p>현재 설정을 확인할 수 없습니다.</p>}
  {(phase==='pending'||phase==='reload')&&<p role="status"><span className="board-layout-workspace__spinner" aria-hidden="true"/>{phase==='pending'?'표시형을 저장하고 있습니다.':'현재 설정을 불러오고 있습니다.'}</p>}
  {message&&<p role="alert">{message}</p>}{notice&&<p role="status">{notice}</p>}
  {draft&&phase==='idle'&&<button type="button" onClick={()=>void save()}>변경 저장</button>}{draft&&(phase==='idle'||phase==='pending')&&<button type="button" onClick={cancel}>취소</button>}
  {phase==='blocked'&&props.onReload&&<button type="button" onClick={()=>void reload()}>현재 설정 다시 불러오기</button>}
 </section>;
}
