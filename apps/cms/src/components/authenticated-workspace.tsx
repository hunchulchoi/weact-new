'use client';
import { useEffect, useRef, useState } from 'react';
import type { CmsFilters, CmsResource, ContentPage, EditorDocument, EditorSaveInput } from '@/contracts/cms';
import { WorkspaceShell } from './workspace-shell';
import { WorkspacePanel } from './workspace-panel';
import { ContentGrid } from './content-grid';
import { BlogEditor } from './blog-editor';
import { EditorRequestError } from '@/lib/editor/request-error';
const ERRORS: Record<string,string> = { AUTH_REQUIRED:'로그인이 필요합니다.', FORBIDDEN:'접근 권한이 없습니다.', NOT_FOUND:'자료를 찾을 수 없습니다.' };
async function read<T>(path:string,signal:AbortSignal):Promise<T> {
  const response=await fetch('/api/cms/'+path,{cache:'no-store',credentials:'same-origin',signal});
  if (!response.ok) { const data=await response.json().catch(()=>null);throw new Error(ERRORS[data?.error?.code] ?? '자료를 불러올 수 없습니다. 다시 시도해 주세요.'); }
  return response.json();
}
export function AuthenticatedWorkspace({actorLabel,resources,initialResourceId,initialPage}:{actorLabel:string;resources:CmsResource[];initialResourceId:string|null;initialPage:ContentPage|null}) {
  const [resourceId,setResourceId]=useState(initialResourceId);
  const [filters,setFilters]=useState<CmsFilters>({q:'',status:'all',sort:'modified_desc'});
  const [page,setPage]=useState(1);const [retry,setRetry]=useState(0);
  const [result,setResult]=useState(initialPage);const [document,setDocument]=useState<EditorDocument|null>(null);
  const [loading,setLoading]=useState(false);const [error,setError]=useState<string|null>(null);
  const pending=useRef<{hash:string;id:string}|null>(null);
  const first=useRef(true);const active=useRef<AbortController|null>(null);
  const resource=resources.find(r=>r.id===resourceId);
  useEffect(()=>{
    if(first.current){first.current=false;return;}
    if(!resourceId)return;
    active.current?.abort();const controller=new AbortController();active.current=controller;
    setLoading(true);setResult(null);setDocument(null);setError(null);
    const params=new URLSearchParams({...filters,resource:resourceId,page:String(page),perPage:'20'});
    read<ContentPage>('items?'+params,controller.signal).then(data=>{if(!controller.signal.aborted)setResult(data);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[resourceId,filters,page,retry]);
  useEffect(()=>()=>active.current?.abort(),[]);
  const open=async(id:string)=>{
    if(!resourceId)return;active.current?.abort();const controller=new AbortController();active.current=controller;
    setResult(null);setDocument(null);setLoading(true);setError(null);
    try{const doc=await read<EditorDocument>('detail?'+new URLSearchParams({resource:resourceId,id}),controller.signal);if(!controller.signal.aborted)setDocument(doc);}
    catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'자료를 불러올 수 없습니다.');}
    finally{if(!controller.signal.aborted)setLoading(false);}
  };
  const save=async(input:EditorSaveInput)=>{
    const payload={id:input.id,resource:input.resource,version:input.version,title:input.title,html:input.html,category:input.category,intent:input.intent};
    const hash=JSON.stringify(payload);
    if(pending.current?.hash!==hash)pending.current={hash,id:crypto.randomUUID()};
    const response=await fetch('/api/cms/save',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,mutationId:pending.current.id})});
    if(!response.ok){const data=await response.json().catch(()=>null);throw new EditorRequestError(typeof data?.error?.code==='string'?data.error.code:'SOURCE_UNAVAILABLE');}
    const saved:EditorDocument=await response.json();pending.current=null;setDocument(saved);return saved;
  };
  return <><p className="prototype-note" role="status">기존 자료를 확인하고 있습니다. 저장 검증은 별도로 만든 테스트 초안에서 진행합니다.</p>
    <WorkspaceShell resources={resources} selectedResourceId={resourceId} actorLabel={actorLabel}
      onSelect={id=>{setResourceId(id);setPage(1);setFilters({q:'',status:'all',sort:'modified_desc'});}}>
      {!resource?<p>열람할 수 있는 업무 메뉴가 없습니다.</p>:document?<div className="prototype-editor">
        <button type="button" className="button" onClick={()=>{setDocument(null);setRetry(n=>n+1);}}>목록으로</button>
        <BlogEditor key={document.id} initialDocument={document} allowPublish={false} onSave={document.operations.edit && document.compatibility.editable?save:undefined}/>
      </div>:<WorkspacePanel resource={resource}><ContentGrid resource={resource} result={result} loading={loading} error={error}
        filters={filters} onFiltersChange={f=>{setFilters(f);setPage(1);}} onPageChange={setPage} onRetry={()=>setRetry(n=>n+1)} onEdit={open}/></WorkspacePanel>}
    </WorkspaceShell></>;
}
