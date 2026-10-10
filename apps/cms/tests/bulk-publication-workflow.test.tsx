import {afterEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {AuthenticatedWorkspace} from '../src/components/authenticated-workspace';
import type {CmsResource,EditorDocument} from '../src/contracts/cms';
const resource:CmsResource={id:'stories.rescue',label:'구조 소식',group:'활동',type:'stories',placement:'활동 소식',publicUrl:'/?view=stories',operations:{view:true,create:false,edit:true,delete:false}};
function doc(id:number,status:'draft'|'publish'):EditorDocument{return {id:'wp:'+id,source:'wordpress',sourceId:id,publicId:`00000000-0000-4000-8000-${String(id).padStart(12,'0')}`,resource:resource.id,title:id===1?'첫 글':'둘째 글',status,category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:status==='publish'?'/?content='+id:null,version:'sha256:'+'a'.repeat(64),operations:resource.operations,html:'<p>보존할 본문</p>',compatibility:{editable:true,warnings:[]},lifecycle:{publish:status==='draft',unpublish:status==='publish'},visibility:{private:true,draft:false,schedule:status==='draft',cancelSchedule:false}};}
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
it.each([['publish','draft','선택한 글 공개','공개 완료'],['private','publish','선택한 글 숨김','숨김 완료']] as const)('runs the actual grid and coordinator for %s and refreshes current owners',async(intent,status,button,finished)=>{
 window.history.replaceState({},'','/admin');const docs=[doc(1,status),doc(2,status)],writes:Array<Record<string,unknown>>=[];
 const fetcher=vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.includes('/detail?'))return Response.json(docs[Number(new URL(path,'http://localhost').searchParams.get('id')!.slice(3))-1]);
  if(init?.method==='POST'){
   const input=JSON.parse(init.body as string);writes.push(input);const index=Number(input.id.slice(3))-1;
   const before=docs[index]!;docs[index]={...before,status:intent,publicUrl:intent==='private'?null:before.publicUrl,version:'sha256:'+'b'.repeat(64),lifecycle:{publish:false,unpublish:intent==='publish'},visibility:{private:intent==='publish',draft:intent==='private',schedule:false,cancelSchedule:false}};
   return Response.json(docs[index]);
  }
  return Response.json({items:docs,total:2,page:1,perPage:20,hasMore:false});
 });vi.stubGlobal('fetch',fetcher);
 render(<AuthenticatedWorkspace actorLabel="담당자" resources={[resource]} initialResourceId={resource.id} initialPage={{items:[...docs],total:2,page:1,perPage:20,hasMore:false}}/>);
 fireEvent.click(screen.getByRole('checkbox',{name:'첫 글 선택'}));fireEvent.click(screen.getByRole('checkbox',{name:'둘째 글 선택'}));fireEvent.click(screen.getByRole('button',{name:button}));expect(screen.getByRole('dialog')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'확인하고 실행'}));await waitFor(()=>expect(screen.getAllByText(finished)).toHaveLength(2));
 expect(writes).toHaveLength(2);expect(writes.map(row=>row.id)).toEqual(['wp:1','wp:2']);expect(new Set(writes.map(row=>row.mutationId)).size).toBe(2);expect(writes.every(row=>row.version==='sha256:'+'a'.repeat(64))).toBe(true);
 if(intent==='publish')expect(writes.every(row=>row.html==='<p>보존할 본문</p>'&&row.category==='rescue')).toBe(true);else expect(writes.every(row=>!Object.hasOwn(row,'html'))).toBe(true);
 expect(fetcher).toHaveBeenCalledTimes(4);fireEvent.click(screen.getByRole('button',{name:'결과 닫기'}));await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(5));expect(screen.queryByLabelText('일괄 처리 결과')).toBeNull();
});
