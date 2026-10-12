'use client';
import {useMemo,useRef,useState} from 'react';
import type {CmsResource,ContentSummary,ContentPage,EditorDocument,EditorSaveInput} from '@/contracts/cms';
import type {CmsGridNavigation} from '@/contracts/cms-grid-navigation';
import {catalogUrl} from '@/lib/catalog-selection';
import {BlogEditor} from './blog-editor';
import {EntryLogout} from './EntryLogout';
import {useRouter} from 'next/navigation';
import {CmsLiveFilters} from './CmsLiveFilters';
import {CmsGridThumbnail} from './CmsGridThumbnail';
import {CmsPagination} from './CmsPagination';
import {CmsDataGrid} from './CmsDataGrid';
import type {ColumnDef} from '@tanstack/react-table';
const status:Record<string,string>={publish:'공개',draft:'초안',private:'비공개',pending:'검토 대기',future:'예약',trash:'휴지통',archived:'보관',hidden:'숨김'};
export function CmsCatalogWorkspace({resources,selection,page,initialDocument}:{resources:CmsResource[];selection:CmsGridNavigation;page:ContentPage;initialDocument:EditorDocument|null}){
 const router=useRouter();
 const [document,setDocument]=useState(initialDocument),[dirty,setDirty]=useState(false),[saving,setSaving]=useState(false);
 const columns=useMemo<ColumnDef<ContentSummary>[]>(()=>[
  {id:'photo',header:'사진',cell:({row:{original:item}})=><CmsGridThumbnail id={item.id} resource={item.resource} label={item.title||'제목 없음'} href={catalogUrl(selection,{id:item.id})}/>},
  {accessorKey:'title',header:'제목',cell:({row:{original:item}})=><a href={catalogUrl(selection,{id:item.id})}>{item.title||'제목 없음'}</a>},
  {accessorKey:'status',header:'상태',cell:({row:{original:item}})=><span className="cms-catalog-badge">{status[item.status]}</span>},
  {accessorKey:'publishedAt',header:'게시일',cell:({row:{original:item}})=>item.publishedAt?<time dateTime={item.publishedAt}>{new Date(item.publishedAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})}</time>:'미상'},
  {accessorKey:'modifiedAt',header:'수정일',cell:({row:{original:item}})=>item.modifiedAt?<time dateTime={item.modifiedAt}>{new Date(item.modifiedAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})}</time>:'미상'},
  {id:'detail',header:'상세',cell:({row:{original:item}})=><a href={catalogUrl(selection,{id:item.id})}>{item.operations.edit?'보기·수정':'보기'} ↗</a>},
 ],[selection]);
 const mutation=useRef<{key:string;id:string}|null>(null);
 async function save(input:EditorSaveInput){setSaving(true);try{
  const command={id:input.id,resource:input.resource,version:input.version,title:input.title,html:input.html,category:input.category,intent:'save',...(input.summary!==undefined?{summary:input.summary}:{})},key=JSON.stringify(command);
  if(mutation.current?.key!==key)mutation.current={key,id:crypto.randomUUID()};
  const r=await fetch('/api/cms/catalog/save',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...command,mutationId:mutation.current.id})});
  if(!r.ok)throw new Error(r.status===409?'다른 수정 사항이 있습니다. 목록을 새로고침해 최신 내용을 확인해 주세요.':r.status===403?'수정 권한이 없습니다.':'저장하지 못했습니다. 입력을 유지했습니다.');
  const value=await r.json() as EditorDocument;if(value.id!==input.id||value.resource!==input.resource||value.source!=='domain'||typeof value.html!=='string'||!/^sha256:[a-f0-9]{64}$/.test(value.version))throw new Error('저장 결과를 확인하지 못했습니다.');
  setDocument(value);setDirty(false);return value;
 }finally{setSaving(false);}}
 return <main id="main" className="cms-catalog"><EntryLogout blocked={saving} onBeforeLogout={()=>!dirty||window.confirm('저장하지 않은 입력이 있습니다. 로그아웃할까요?')}/>
  <div className="cms-catalog-heading"><div><p className="cms-eyebrow">ACTIVITY STORIES</p><h1>{document?'활동 소식 상세·수정':'활동 소식'}</h1><p>기본 목록은 사용자 화면과 같은 최신 글순입니다. 수정일순은 정렬에서 선택할 수 있습니다.</p></div><div className="cms-catalog-actions"><a className="button" href="/admin/owned-drafts">작성한 초안</a><a className="button button-primary" href="/admin/owned-drafts/new">새 소식 작성</a></div></div>
  {document?<><p><a className="button" href={catalogUrl(selection,{id:null})}>← 목록으로</a></p><p className="cms-catalog-note">수정 내용은 CMS 초안으로 저장됩니다. 공개 원문은 게시 전까지 유지됩니다.</p><BlogEditor initialDocument={document} allowPublish={false} onDirtyChange={setDirty} onSave={document.operations.edit?save:undefined}/></>:<>
   <nav className="cms-catalog-tabs" aria-label="활동 소식 게시판">{resources.map(r=><a key={r.id} href={catalogUrl(selection,{resource:r.id,id:null,page:1})} aria-current={selection.resource===r.id?'page':undefined}>{r.label}</a>)}</nav>
   <CmsLiveFilters action="/admin/content" hidden={{resource:selection.resource??''}} fields={[
    {name:'q',label:'제목 또는 내용 검색',value:selection.filters.q},
    {name:'status',label:'공개 상태',value:selection.filters.status,options:[{value:'all',label:'전체 상태'},{value:'publish',label:'공개'}]},
    {name:'sort',label:'정렬',value:selection.filters.sort,options:[{value:'modified_desc',label:'최근 수정순'},{value:'modified_asc',label:'오래된 수정순'},{value:'published_desc',label:'최신 글순 (사용자 화면 순서)'},{value:'title_asc',label:'제목 오름차순'},{value:'title_desc',label:'제목 내림차순'}]},
   ]}/>
   <p className="cms-catalog-count">총 {page.total.toLocaleString('ko-KR')}건 · {page.page}페이지</p><CmsDataGrid data={page.items} columns={columns} serverSort={{value:selection.filters.sort,keys:{title:{asc:'title_asc',desc:'title_desc'},modifiedAt:{asc:'modified_asc',desc:'modified_desc'}},onChange:sort=>router.replace(catalogUrl(selection,{page:1,id:null,filters:{...selection.filters,sort:sort as typeof selection.filters.sort}}),{scroll:false})}} getRowId={item=>item.id} label="활동 소식 목록" emptyMessage="검색 조건에 맞는 소식이 없습니다."/>
   <CmsPagination page={page.page} total={page.total} perPage={page.perPage} label="소식 페이지" href={target=>catalogUrl(selection,{page:target,id:null})}/>
  </>}
 </main>;
}
