import { act,fireEvent,render,screen,waitFor } from '@testing-library/react';
import { afterEach,expect,it,vi } from 'vitest';
import { useState } from 'react';
import type { BlogEditorProps,EditorDocument } from '../src/contracts/cms';
import { AuthenticatedWorkspace } from '../src/components/authenticated-workspace';
vi.mock('../src/components/blog-editor',()=>({BlogEditor:(props:BlogEditorProps)=>{
 const [title,setTitle]=useState(props.initialDocument.title);
 return <div><input aria-label="제목" value={title} onChange={e=>{setTitle(e.target.value);props.onDirtyChange?.(true);}}/><button onClick={()=>props.onSave?.({id:props.initialDocument.id,resource:props.initialDocument.resource,version:props.initialDocument.version,title,html:'<p>본문</p>',category:'rescue',intent:'draft'})}>임시 저장</button></div>;
}}));
const operations={view:true,create:false,edit:true,delete:false};
const resource={id:'stories.rescue',label:'구조 소식',group:'소식과 활동',type:'stories' as const,placement:'소식',publicUrl:null,operations};
function doc(id:number,title:string):EditorDocument{return {id:'wp:'+id,source:'wordpress',sourceId:id,publicId:null,resource:resource.id,title,status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations,html:'<p>본문</p>',compatibility:{editable:true,warnings:[]}};}
const a=doc(10,'첫 글'),b=doc(11,'둘째 글');
const list={items:[a,b],total:2,page:1,perPage:20,hasMore:false};
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
function setup(){const view=render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={list}/>);return view;}
it('blocks normal navigation until the current save completes, then opens another editor',async()=>{
 let finish!:(response:Response)=>void;const pending=new Promise<Response>(resolve=>{finish=resolve;});
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>path.endsWith('/save')?pending:path.includes('detail?')?Response.json(path.includes('wp%3A11')?b:a):Response.json(list)));
 vi.spyOn(window,'confirm').mockReturnValue(true);setup();fireEvent.click(screen.getAllByRole('button',{name:'수정'})[0]!);await screen.findByRole('textbox',{name:/^제목$/});
 fireEvent.change(screen.getByRole('textbox',{name:/^제목$/}),{target:{value:'첫 글 저장'}});fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));fireEvent.click(screen.getByRole('button',{name:'목록으로'}));expect(screen.getByRole('textbox',{name:/^제목$/})).toHaveProperty('value','첫 글 저장');
 await act(async()=>{finish(Response.json({...a,title:'첫 글 저장',version:'sha256:'+'b'.repeat(64)}));await pending;});fireEvent.click(screen.getByRole('button',{name:'목록으로'}));await screen.findByText('둘째 글');fireEvent.click(screen.getAllByRole('button',{name:'수정'})[1]!);await waitFor(()=>expect(screen.getByRole('textbox',{name:/^제목$/})).toHaveProperty('value','둘째 글'));
});
it('keeps new authoritative owner edits when an old scope save finishes late',async()=>{
 let finish!:(response:Response)=>void;const pending=new Promise<Response>(resolve=>{finish=resolve;});vi.stubGlobal('fetch',vi.fn(async(path:string)=>path.endsWith('/save')?pending:Response.json(a)));
 const view=render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={list} initialDocument={a}/>);fireEvent.change(screen.getByRole('textbox',{name:/^제목$/}),{target:{value:'첫 글 저장'}});fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));
 view.rerender(<AuthenticatedWorkspace actorLabel="새 담당자" resources={[resource]} initialResourceId={resource.id} initialPage={list} initialDocument={b}/>);await waitFor(()=>expect(screen.getByRole('textbox',{name:/^제목$/})).toHaveProperty('value','둘째 글'));fireEvent.change(screen.getByRole('textbox',{name:/^제목$/}),{target:{value:'둘째 글 미저장'}});
 await act(async()=>{finish(Response.json({...a,title:'첫 글 저장',version:'sha256:'+'b'.repeat(64)}));await pending;});expect(screen.getByRole('textbox',{name:/^제목$/})).toHaveProperty('value','둘째 글 미저장');
});
it('does not discard unsaved input when leaving is cancelled',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json(a)));const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);setup();
 fireEvent.click(screen.getAllByRole('button',{name:'수정'})[0]!);await screen.findByRole('textbox',{name:/^제목$/});
 fireEvent.change(screen.getByRole('textbox',{name:/^제목$/}),{target:{value:'보존할 제목'}});fireEvent.click(screen.getByRole('button',{name:'목록으로'}));
 expect(confirm).toHaveBeenCalledOnce();expect((screen.getByRole('textbox',{name:/^제목$/}) as HTMLInputElement).value).toBe('보존할 제목');
});
it('shows bounded authorized revision metadata and does not replace the draft',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.includes('revisions?')?{contentId:'wp:10',items:[{id:99,parentId:10,title:'이전 제목',modifiedAt:'2026-10-09T10:00:00Z'}]}:a)));setup();
 fireEvent.click(screen.getAllByRole('button',{name:'수정'})[0]!);await screen.findByRole('textbox',{name:/^제목$/});
 fireEvent.click(screen.getByRole('button',{name:'수정 이력'}));await screen.findByText('이전 제목');
 expect((screen.getByRole('textbox',{name:/^제목$/}) as HTMLInputElement).value).toBe('첫 글');
});
it('invalidates a history request that started before a successful save',async()=>{
 let finish!:(response:Response)=>void;const pending=new Promise<Response>(resolve=>{finish=resolve;});
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>path.includes('revisions?')?pending:Response.json(a)));setup();
 fireEvent.click(screen.getAllByRole('button',{name:'수정'})[0]!);await screen.findByRole('textbox',{name:/^제목$/});
 fireEvent.click(screen.getByRole('button',{name:'수정 이력'}));await screen.findByRole('button',{name:'이력 불러오는 중…'});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));});
 await act(async()=>{finish(Response.json({contentId:a.id,items:[{id:90,parentId:10,title:'저장 전 낡은 이력',modifiedAt:null}]}));await pending;});
 expect(screen.queryByText('저장 전 낡은 이력')).toBeNull();expect(screen.getByRole('button',{name:'수정 이력'})).toBeTruthy();
});
