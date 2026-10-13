'use client';
import {AnimalPhotoManager} from './AnimalPhotoManager';
import {AnimalRichEditor} from './AnimalRichEditor';
import {PopupRichBody} from './PopupRichBody';
import {EntryLogout} from './EntryLogout';
import {CmsRemoteDataGrid} from './CmsRemoteDataGrid';
import {useState} from 'react';
import type {OwnedAnimalPage,OwnedAnimalRecord,OwnedAnimalSaveInput,OwnedAnimalSpecies} from '@/contracts/owned-animals';
import './owned-animal-workspace.css';
const speciesName:Record<OwnedAnimalSpecies,string>={dog:'강아지',cat:'고양이',other:'기타'};
function uuid(){return crypto.randomUUID();}
export function OwnedAnimalList({page}:{page:OwnedAnimalPage}){return <main id="main" className="owned-animals"><header><a href="/admin">위액트 CMS</a><EntryLogout/></header><section><p><a href="/admin">관리 메뉴</a></p><h1>개체관리</h1><p>작성자가 소유한 비공개 구조 동물 초안입니다. 공개 입양 프로필과 분리되어 있습니다.</p>{page.operations.create&&<p><a className="button button-primary" href="/admin/animals/new">새 구조 동물 기록</a></p>}<CmsRemoteDataGrid resource="animal_drafts" parseRow={raw=>{if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('개체 결과 오류');const item=raw as OwnedAnimalRecord;if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.id)||typeof item.name!=='string'||!Object.hasOwn(speciesName,item.species)||item.publication!=='draft'||!Number.isSafeInteger(item.version)||typeof item.updatedAt!=='string'||!Number.isFinite(Date.parse(item.updatedAt)))throw new Error('개체 결과 오류');return item;}} statusOptions={[{value:'draft',label:'초안'}]} data={page.items} getRowId={animal=>animal.id} label="개체 초안 목록" emptyMessage="저장된 구조 동물 초안이 없습니다." columns={[
 {accessorKey:'name',header:'이름',cell:({row:{original:animal}})=><a href={'/admin/animals/'+animal.id}>{animal.name}</a>},
 {accessorKey:'species',header:'동물 종류',cell:({row})=>speciesName[row.original.species]},
 {id:'status',header:'상태',cell:()=> '초안'},
 {accessorKey:'version',header:'버전',cell:({row})=>'v'+row.original.version},
 {accessorKey:'updatedAt',header:'수정일',cell:({row:{original:animal}})=><time dateTime={animal.updatedAt}>{new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeZone:'Asia/Seoul'}).format(new Date(animal.updatedAt))}</time>},
 ]}/></section></main>}
export function OwnedAnimalEditor({record,canEdit,isNew=false}:{record:OwnedAnimalRecord|null;canEdit:boolean;isNew?:boolean}){
 const [current,setCurrent]=useState(isNew?null:record),[name,setName]=useState(record?.name??''),[species,setSpecies]=useState<OwnedAnimalSpecies>(record?.species??'dog'),[description,setDescription]=useState(record?.description??''),[bodyHtml,setBodyHtml]=useState(record?.bodyHtml??''),[photos,setPhotos]=useState(record?.photos??[]),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[message,setMessage]=useState(''),[mutationId]=useState(record?.id??uuid());
 async function persist(navigate:boolean){
  if(busy||!canEdit)return null;
  if(!name.trim()||!description.trim()||Array.from(description).length>2000||new TextEncoder().encode(bodyHtml).length>65536){setMessage('이름과 구조·보호 기록을 입력해 주세요. 기록은 2,000자까지 저장할 수 있습니다.');return null;}
  setBusy(true);setMessage('');
  const input:OwnedAnimalSaveInput={id:current?.id??null,version:current?.version??null,mutationId,name,species,description,...(bodyHtml?{bodyHtml}:{}),...(photos.length||record?.photos?{photos}:{})};
  try{const response=await fetch('/api/cms/owned-animals',{method:current?'PUT':'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
   if(!response.ok){const code=(await response.json().catch(()=>null))?.error?.code;setMessage(code==='CONFLICT'?'다른 변경사항이 있어 저장하지 않았습니다. 목록을 새로고침해 최신 내용을 확인해 주세요.':code==='FORBIDDEN'?'저장 권한이 없습니다.':'저장하지 못했습니다. 입력을 유지했으니 다시 시도해 주세요.');return null;}
   const saved=await response.json() as OwnedAnimalRecord;setCurrent(saved);if(navigate)location.assign('/admin/animals/'+saved.id);return saved.id;
  }catch{setMessage('저장 결과를 확인하지 못했습니다. 입력을 유지했습니다. 다시 시도해 주세요.');return null;}finally{setBusy(false);}
 }
 const dirty=name!==(record?.name??'')||species!==(record?.species??'dog')||description!==(record?.description??'')||bodyHtml!==(record?.bodyHtml??'')||JSON.stringify(photos)!==JSON.stringify(record?.photos??[]);
 return <main id="main" className="owned-animals"><header><a href="/admin">위액트 CMS</a><EntryLogout blocked={busy||uploading} onBeforeLogout={()=>!dirty||window.confirm('저장하지 않은 입력이 있습니다. 로그아웃할까요?')}/></header><section><p><a href="/admin/animals">개체 목록</a></p><h1>{record?.name??'새 구조 동물 기록'}</h1>{record&&!canEdit?<><p>초안 상세 정보입니다. 이 계정은 편집 권한이 없습니다.</p><dl><dt>동물 종류</dt><dd>{speciesName[record.species]}</dd><dt>기록</dt><dd className="owned-animals__description">{record.bodyHtml?<PopupRichBody html={record.bodyHtml}/>:record.description}</dd></dl><AnimalPhotoManager photos={photos} disabled onChange={setPhotos} animalId={current?.id??null} onEnsureSaved={()=>persist(false)} onBusyChange={setUploading}/></>:<form onSubmit={event=>{event.preventDefault();if(!uploading)void persist(true);}}>{isNew&&!current&&<p className="owned-animals__notice">공개 개체 프로필에서 정보를 가져왔습니다. 수정 후 저장하면 비공개 초안으로 보관됩니다.</p>}<label>이름<input disabled={busy||uploading} required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>동물 종류<select disabled={busy||uploading} value={species} onChange={e=>setSpecies(e.target.value as OwnedAnimalSpecies)}><option value="dog">강아지</option><option value="cat">고양이</option><option value="other">기타</option></select></label><p id="animal-record-label">구조·보호 기록</p><AnimalRichEditor html={bodyHtml} plain={description} disabled={busy||uploading} onChange={(html,text)=>{setBodyHtml(html);setDescription(text);}}/><AnimalPhotoManager photos={photos} disabled={busy} onChange={setPhotos} animalId={current?.id??null} onEnsureSaved={()=>persist(false)} onBusyChange={setUploading}/><p>이 자료는 비공개 초안으로 저장되며 공개 입양 프로필에는 노출되지 않습니다.</p>{message&&<p role="alert">{message}</p>}<button className="button button-primary" disabled={busy||uploading}>{busy?'저장 중…':'초안 저장'}</button></form>}</section></main>;
}
