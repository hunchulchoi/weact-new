'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import type {ContentSummary,CmsStatus,StoryCategory} from '@/contracts/cms';
import type {CmsDashboard,DashboardAnimalCard,DashboardContentCard,DashboardContentMode} from '@/contracts/dashboard';
import {dashboardAnimalLink} from '@/lib/dashboard-animal-links';
import {EntryLogout} from './EntryLogout';
import './dashboard-workspace.css';

const RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
const STATUS_LABELS:Record<CmsStatus,string>={publish:'공개',draft:'초안',private:'비공개',pending:'검토 대기',future:'예약',trash:'휴지통',archived:'보관됨',hidden:'숨김'};
const ERROR='대시보드를 불러오지 못했습니다. 다시 시도해 주세요.';
const TIME=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value as Record<string,unknown>;}
function plain(value:unknown,max:number):string{if(typeof value!=='string'||!value.isWellFormed()||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))throw new Error();return value;}
function time(value:unknown):string{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||value.startsWith('0000-'))throw new Error();const date=new Date(value);if(!Number.isFinite(date.valueOf())||date.toISOString()!==value.replace('Z','.000Z'))throw new Error();return value;}
function nullableTime(value:unknown):string|null{return value===null?null:time(value);}
function count(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<0)throw new Error();return value as number;}
function summary(value:unknown,resource:string):ContentSummary{
 const v=record(value),op=record(v.operations);
 const sourceId=v.sourceId===null?null:Number.isSafeInteger(v.sourceId)&&(v.sourceId as number)>0?v.sourceId as number:undefined;
 const validIdentity=v.source==='wordpress'?sourceId!==null&&sourceId!==undefined&&v.id===`wp:${sourceId}`:
  v.source==='domain'&&sourceId!==undefined&&typeof v.publicId==='string'&&UUID.test(v.publicId)&&v.id===`legacy:${v.publicId}`;
 if(!validIdentity||v.resource!==resource||v.category!==resource.slice(8)||typeof v.status!=='string'||!Object.hasOwn(STATUS_LABELS,v.status)||typeof v.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(v.version)||v.publicId!==null&&(typeof v.publicId!=='string'||!UUID.test(v.publicId))||op.view!==true||['create','edit','delete'].some(k=>typeof op[k]!=='boolean'))throw new Error();
 if(v.publicUrl!==null)plain(v.publicUrl,2000);
 return {id:v.id as string,source:v.source as ContentSummary['source'],sourceId:sourceId!,publicId:v.publicId as string|null,resource,title:plain(v.title,10000),status:v.status as CmsStatus,category:v.category as StoryCategory,author:v.author===null?null:plain(v.author,200),createdAt:nullableTime(v.createdAt),modifiedAt:nullableTime(v.modifiedAt),publishedAt:nullableTime(v.publishedAt),publicUrl:null,version:v.version,operations:{view:true,create:false,edit:false,delete:false}};
}
function dashboardValue(value:unknown):CmsDashboard{
 const v=record(value),donations=record(v.donations),contentMode=v.contentMode===undefined?'modified':v.contentMode;
 if(contentMode!=='modified'&&contentMode!=='published')throw new Error();
 if(v.timeZone!=='Asia/Seoul'||donations.status!=='not_connected'||Object.keys(donations).length!==1||!Array.isArray(v.content)||v.content.length>5)throw new Error();
 let animals:DashboardAnimalCard|null=null;
 if(v.animals!==null){const a=record(v.animals);if(a.status==='unavailable')animals={status:'unavailable'};else if(a.status==='ready'){
  const c=record(a.counts),total=count(c.total),inCare=count(c.inCare),adopted=count(c.adopted),underReview=count(c.underReview);
  const recruiting=Object.hasOwn(c,'recruiting')?count(c.recruiting):undefined;
  if(Object.keys(c).length!==(recruiting===undefined?4:5)||[inCare,adopted,underReview,...(recruiting===undefined?[]:[recruiting])].some(n=>n>total))throw new Error();
  animals={status:'ready',asOf:time(a.asOf),counts:{total,inCare,adopted,underReview,...(recruiting===undefined?{}:{recruiting})}};
 }else throw new Error();}
 const seen=new Set<string>();
 const content:DashboardContentCard[]=v.content.map(raw=>{
  const card=record(raw),resource=plain(card.resource,100),label=plain(card.label,200);
  if(!RESOURCES.includes(resource)||seen.has(resource)||!label.trim())throw new Error();seen.add(resource);
  if(card.status==='unavailable')return {resource,label,status:'unavailable'};
  if(card.status!=='ready'||!Array.isArray(card.items))throw new Error();const total=count(card.total);
  if(card.items.length!==Math.min(5,total))throw new Error();const items=card.items.map(row=>summary(row,resource));
  if(new Set(items.map(row=>row.id)).size!==items.length||contentMode==='published'&&items.some(row=>row.status!=='publish'))throw new Error();
  return {resource,label,status:'ready',total,items};
 });
 return {actorLabel:plain(v.actorLabel,200),asOf:time(v.asOf),timeZone:'Asia/Seoul',contentMode,animals,content,donations:{status:'not_connected'}};
}
function safe(value:unknown):CmsDashboard|null{try{return dashboardValue(value);}catch{return null;}}
async function readDashboard(signal:AbortSignal,mode:DashboardContentMode):Promise<CmsDashboard>{
 const response=await fetch('/api/cms/dashboard'+(mode==='published'?'?content=published':''),{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{Accept:'application/json'}});
 if(response.status!==200)throw new Error(response.status===401?'로그인이 필요합니다.':response.status===403?'대시보드를 열람할 권한이 없습니다.':ERROR);
 if(response.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json'||!response.body)throw new Error(ERROR);
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 const cancel=()=>{try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{/* Cleanup cannot disclose or invalidate a verified response. */}};signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
 try{for(;;){if(signal.aborted)throw new Error(ERROR);const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024)throw new Error(ERROR);chunks.push(value);}}
 finally{signal.removeEventListener('abort',cancel);cancel();try{reader.releaseLock();}catch{/* A cleanup failure does not change the response proof. */}}
 if(signal.aborted)throw new Error(ERROR);const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
 const dashboard=dashboardValue(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
 if(dashboard.contentMode!==mode)throw new Error(ERROR);return dashboard;
}
function locationMode():DashboardContentMode|null{
 if(window.location.pathname!=='/admin/dashboard')return null;
 const raw=window.location.search;if(raw==='')return 'modified';
 if(raw.length>200)throw new Error(ERROR);
 const parts=raw.slice(1).split('&');if(parts.length!==1)throw new Error(ERROR);
 const at=parts[0]!.indexOf('=');
 const key=decodeURIComponent((at<0?parts[0]!:parts[0]!.slice(0,at)).replace(/\+/g,' '));
 const value=decodeURIComponent((at<0?'':parts[0]!.slice(at+1)).replace(/\+/g,' '));
 if(key!=='content'||(value!=='modified'&&value!=='published'))throw new Error(ERROR);
 return value;
}
function modeLocation(mode:DashboardContentMode,push:boolean){
 if(window.location.pathname!=='/admin/dashboard')return;
 const path='/admin/dashboard'+(mode==='published'?'?content=published':'')+window.location.hash;
 if(window.location.pathname+window.location.search+window.location.hash!==path){
  // Keep the router's state; no private dashboard data enters browser history.
  if(push)window.history.pushState(window.history.state,'',path);
  else window.history.replaceState(window.history.state,'',path);
 }
}
function contentLink(resource:string,mode:DashboardContentMode,id?:string,status?:CmsStatus){return '/admin/content?'+new URLSearchParams({...{resource},...(id?{id}:{}),...(status?{status}:mode==='published'?{status:'publish'}:{}),sort:mode==='published'?'published_desc':'modified_desc'});}
function dateLabel(label:string,value:string|null){return value?<span>{label} <time dateTime={value}>{TIME.format(new Date(value))}</time></span>:<span>{label} 미상</span>;}

export function DashboardWorkspace({initialDashboard}:{initialDashboard:CmsDashboard}){
 const [dashboard,setDashboard]=useState<CmsDashboard|null>(()=>safe(initialDashboard)),[mode,setMode]=useState<DashboardContentMode>(()=>safe(initialDashboard)?.contentMode??'modified'),[loading,setLoading]=useState(false),[error,setError]=useState<string|null>(()=>safe(initialDashboard)?null:ERROR);
 const frame=useRef<HTMLDivElement|null>(null),composing=useRef(false),receivedOwner=useRef<CmsDashboard|null>(null);
 const [board,setBoard]=useState('');const currentDashboard=useRef(dashboard),reviewedOwner=useRef(initialDashboard);currentDashboard.current=dashboard;
 const [logoutBusy,setLogoutBusy]=useState(false),[logoutEpoch,setLogoutEpoch]=useState(0);
 const generation=useRef(0),sending=useRef(false),controller=useRef<AbortController|null>(null),current=useRef(initialDashboard),modeRef=useRef(mode),loggingOut=useRef(false),logoutGeneration=useRef(0),logoutOwner=useRef(initialDashboard);
 current.current=initialDashboard;
 useLayoutEffect(()=>{
  const changedOwner=receivedOwner.current!==null&&receivedOwner.current!==initialDashboard;receivedOwner.current=initialDashboard;
  generation.current++;controller.current?.abort();controller.current=null;sending.current=false;
  if(logoutOwner.current!==initialDashboard){logoutOwner.current=initialDashboard;logoutGeneration.current++;setLogoutEpoch(logoutGeneration.current);}
  loggingOut.current=false;setLogoutBusy(false);
  const value=safe(initialDashboard);modeRef.current=value?.contentMode??'modified';setMode(modeRef.current);reviewedOwner.current=initialDashboard;currentDashboard.current=value;setDashboard(value);setBoard('');setLoading(false);setError(value?null:ERROR);composing.current=false;
  try{const restored=locationMode();if(value&&restored!==null){
   if(changedOwner)modeLocation(modeRef.current,false);
   else if(restored!==modeRef.current)void refresh(restored,true,false);
  }}catch{/* Only a recognized dashboard URL defines a restored mode. */}
  const onHistory=()=>{
   if(loggingOut.current||current.current!==initialDashboard||composing.current||frame.current?.closest('[inert],[aria-disabled="true"]'))return;
   try{const next=locationMode();if(next!==null)void refresh(next,true,false);}
   catch{generation.current++;controller.current?.abort();controller.current=null;sending.current=false;currentDashboard.current=null;setDashboard(null);setBoard('');setLoading(false);setError(ERROR);}
  };
  window.addEventListener('popstate',onHistory);
  return()=>{window.removeEventListener('popstate',onHistory);generation.current++;controller.current?.abort();sending.current=false;};
 },[initialDashboard]);
 async function refresh(nextMode:DashboardContentMode=modeRef.current,changing=false,updateHistory=true){
  if(current.current!==initialDashboard||composing.current||frame.current?.closest('[inert],[aria-disabled="true"]')||loggingOut.current||(changing?nextMode===modeRef.current&&(sending.current||currentDashboard.current!==null):sending.current))return;
  if(updateHistory)modeLocation(nextMode,true);
  controller.current?.abort();const epoch=++generation.current,owner=initialDashboard,request=new AbortController();controller.current=request;sending.current=true;modeRef.current=nextMode;setMode(nextMode);currentDashboard.current=null;setDashboard(null);setBoard('');setError(null);setLoading(true);
  const active=()=>generation.current===epoch&&current.current===owner&&modeRef.current===nextMode;
  let rejectAbort!:(error:Error)=>void;const aborted=new Promise<never>((_resolve,reject)=>{rejectAbort=reject;});
  const onAbort=()=>rejectAbort(new Error(ERROR));request.signal.addEventListener('abort',onAbort,{once:true});
  const timer=setTimeout(()=>request.abort(),45000);
  try{const value=await Promise.race([readDashboard(request.signal,nextMode),aborted]);if(active()&&!request.signal.aborted){currentDashboard.current=value;setDashboard(value);}}
  catch(error){if(active())setError(error instanceof Error&&['로그인이 필요합니다.','대시보드를 열람할 권한이 없습니다.'].includes(error.message)?error.message:ERROR);}
  finally{clearTimeout(timer);request.signal.removeEventListener('abort',onAbort);if(active()){sending.current=false;setLoading(false);controller.current=null;}}
 }
 const logoutChanged=(busy:boolean,epoch:number)=>{
  if(epoch!==logoutGeneration.current)return;
  loggingOut.current=busy;setLogoutBusy(busy);
  if(busy){generation.current++;controller.current?.abort();controller.current=null;sending.current=false;currentDashboard.current=null;setDashboard(null);setBoard('');setError(null);setLoading(false);}
 };
 const visibleContent=dashboard?.content.filter(card=>!board||card.resource===board)??[];
 const metrics=dashboard?.animals?.status==='ready'?[
  {label:'전체 개체',value:dashboard.animals.counts.total,href:dashboardAnimalLink('total')},
  {label:'보호 중',value:dashboard.animals.counts.inCare,href:dashboardAnimalLink('inCare')},
  ...(dashboard.animals.counts.recruiting===undefined?[]:[{label:'입양 모집 중 (공개)',value:dashboard.animals.counts.recruiting,href:dashboardAnimalLink('recruiting')}]),
  {label:'입양 완료',value:dashboard.animals.counts.adopted,href:dashboardAnimalLink('adopted')},
  {label:'신청 심사 중',value:dashboard.animals.counts.underReview,href:dashboardAnimalLink('underReview')},
 ]:[];
 return <div ref={frame} className="dashboard-workspace" onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}>
  <header className="dashboard-workspace__header"><a href="/" aria-label="위액트 홈페이지"><img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81}/></a>
   <nav aria-label="관리 화면"><a href="/admin/dashboard" aria-current="page">대시보드</a><a href="/admin">콘텐츠 관리</a>{dashboard?.animals&&<a href="/admin/animals">개체관리</a>}</nav>
   <div className="dashboard-workspace__actor">{dashboard&&<span>{dashboard.actorLabel}</span>}<EntryLogout key={logoutEpoch} onBusyChange={busy=>logoutChanged(busy,logoutEpoch)}/></div>
  </header>
  <main id="main" className="dashboard-workspace__main">
   <div className="dashboard-workspace__heading"><div><p className="dashboard-workspace__eyebrow">WEACT 운영 현황</p><h1>대시보드</h1><p className="dashboard-workspace__help">현시점 집계와 활동 소식을 확인합니다.</p></div><button type="button" className="button" disabled={loading||logoutBusy} onClick={()=>void refresh()}>{error?'대시보드 다시 불러오기':'대시보드 새로고침'}</button></div>
   <div className="dashboard-workspace__modes" role="group" aria-label="활동 소식 표시 기준">{([{id:'modified',label:'최근 수정글'},{id:'published',label:'최근 공개글'}] as const).map(choice=><button key={choice.id} type="button" className="button" aria-pressed={mode===choice.id} disabled={logoutBusy} onClick={()=>void refresh(choice.id,true)}>{choice.label}</button>)}</div>
   {loading&&<p role="status" aria-label="대시보드 상태" className="dashboard-workspace__loading"><span aria-hidden="true" className="dashboard-workspace__spinner"/>대시보드를 불러오는 중…</p>}
   {error&&<div className="dashboard-workspace__error"><p role="alert">{error}</p>{error==='로그인이 필요합니다.'&&<a href="/admin">로그인 안내 보기</a>}</div>}
   {dashboard&&<>
    <p className="dashboard-workspace__asof">기준 시각 <time dateTime={dashboard.asOf}>{TIME.format(new Date(dashboard.asOf))}</time> · Asia/Seoul · UTC+09:00</p>
    {dashboard.animals&&<section aria-label="현시점 개체 집계" className="dashboard-workspace__animals"><h2>현시점 개체 집계</h2><p className="dashboard-workspace__help">열람 가능한 개체의 현재 상태입니다. 보호·입양·신청 상태는 중복 집계될 수 있습니다.</p>
     {dashboard.animals.status==='unavailable'?<p className="dashboard-workspace__unavailable">조회 불가</p>:<><div className="dashboard-workspace__metrics">{metrics.map(metric=><a key={metric.label} href={metric.href} aria-label={`${metric.label} ${metric.value} 마리`} className="dashboard-workspace__metric"><span>{metric.label}</span><strong>{metric.value}</strong><span className="dashboard-workspace__metric-unit">마리</span></a>)}</div><p className="dashboard-workspace__help">개체 집계 기준 <time dateTime={dashboard.animals.asOf}>{TIME.format(new Date(dashboard.animals.asOf))}</time> · Asia/Seoul</p></>}
    </section>}
    <section className="dashboard-workspace__content" aria-label="활동 소식"><h2>활동 소식</h2><p className="dashboard-workspace__help">열람할 수 있는 게시판별 {mode==='published'?'최근 공개 글':'최근 수정 글'}을 최대 5개씩 표시합니다.</p>
     {dashboard.content.length>0&&<label className="dashboard-workspace__board-filter">활동 소식 게시판<select aria-label="활동 소식 게시판" value={board} disabled={loading||logoutBusy} onChange={event=>{
      // Only the currently rendered, online-reviewed snapshot defines selectable boards.
      if(sending.current||loggingOut.current||current.current!==initialDashboard||reviewedOwner.current!==initialDashboard||currentDashboard.current!==dashboard||event.currentTarget.closest('[inert],[aria-disabled="true"]'))return;
      const selected=event.currentTarget.value;if(selected===''||dashboard.content.some(card=>card.resource===selected))setBoard(selected);
     }}><option value="">모든 허용 게시판</option>{dashboard.content.map(card=><option key={card.resource} value={card.resource}>{card.label}</option>)}</select><span>현재 조회된 게시판의 최근 글을 분류별로 확인합니다.</span></label>}
     {dashboard.content.length===0?<p>현재 열람 가능한 활동 게시판이 없습니다.</p>:<div className="dashboard-workspace__boards">{visibleContent.map(card=><section className="dashboard-workspace__board" aria-label={card.label} key={card.resource}>
      <div className="dashboard-workspace__board-heading"><h3>{card.label}</h3><a href={contentLink(card.resource,mode)}>게시판 보기</a></div>
      {card.status==='unavailable'?<p className="dashboard-workspace__unavailable">조회 불가</p>:<><p className="dashboard-workspace__total">{mode==='published'?'공개':'전체'} {card.total}개 · {mode==='published'?'최근 공개':'최근 수정'}</p>{card.items.length===0?<p>등록된 글이 없습니다.</p>:<ol className="dashboard-workspace__recent">{card.items.map(item=><li key={item.id}><a href={contentLink(card.resource,mode,item.id)}>{item.title||'제목 없음'}</a><div className="dashboard-workspace__row-meta"><a className={'dashboard-workspace__badge dashboard-workspace__status-link dashboard-workspace__badge--'+item.status} href={contentLink(card.resource,mode,undefined,item.status)} aria-label={card.label+' '+STATUS_LABELS[item.status]+' 글 보기'}>{STATUS_LABELS[item.status]}</a>{mode==='published'?dateLabel('공개일',item.publishedAt):dateLabel('수정일',item.modifiedAt)}</div><div className="dashboard-workspace__row-details"><span>작성자 {item.author||'미상'}</span>{dateLabel('등록일',item.createdAt)}{mode==='published'?dateLabel('수정일',item.modifiedAt):dateLabel('공개일',item.publishedAt)}</div></li>)}</ol>}</>}
     </section>)}</div>}
    </section>
    <section aria-label="후원" className="dashboard-workspace__donations"><div><h2>후원</h2><p className="dashboard-workspace__help">후원 집계는 아직 연결되지 않았습니다.</p></div><span className="dashboard-workspace__disconnected">미연동</span></section>
   </>}
  </main>
 </div>;
}
