import {afterEach,beforeAll,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {createRef,StrictMode} from 'react';
import {BlogEditor} from '../src/components/blog-editor';
import {PendingMediaUploads,type PendingMediaUploadPicker} from '../src/components/PendingMediaUploads';
import {AuthenticatedWorkspace} from '../src/components/authenticated-workspace';
import type {CmsResource,EditorDocument} from '../src/contracts/cms';
const operations={view:true,create:false,edit:true,delete:false};
const resource:CmsResource={id:'stories.rescue',label:'구조 소식',group:'활동',type:'stories',placement:'활동 소식',publicUrl:null,operations};
const doc:EditorDocument={id:'wp:10',resource:resource.id,source:'wordpress',sourceId:10,publicId:null,title:'초안',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations,compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
async function open(){vi.stubGlobal('fetch',vi.fn(async(path:string)=>path.includes('/media-library?')?Response.json({resource:resource.id,id:doc.id,items:[],page:1,perPage:20,total:0,hasMore:false}):Response.json(doc)));const rendered=render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={{items:[doc],total:1,page:1,perPage:20,hasMore:false}}/>);fireEvent.click(screen.getByRole('button',{name:'수정'}));await screen.findByLabelText('사진 파일 선택');await waitFor(()=>expect(screen.getByRole('toolbar',{name:'서식 도구'})).toBeTruthy());return rendered;}
it('opens the existing queue picker synchronously for photo and gallery without starting network uploads',async()=>{
 await open();const input=screen.getByLabelText('사진 파일 선택') as HTMLInputElement;const modes:boolean[]=[];const click=vi.spyOn(input,'click').mockImplementation(()=>{modes.push(input.multiple);});const toolbar=within(screen.getByRole('toolbar',{name:'서식 도구'}));
 fireEvent.click(toolbar.getByRole('button',{name:'사진'}));expect(click).toHaveBeenCalledTimes(1);expect(modes).toEqual([false]);
 fireEvent.click(toolbar.getByRole('button',{name:'갤러리'}));expect(click).toHaveBeenCalledTimes(2);expect(modes).toEqual([false,true]);
 expect(vi.mocked(fetch).mock.calls.some(([path])=>String(path).includes('media-upload'))).toBe(false);
});
it('refuses toolbar picker while composing or the editor is inert',async()=>{
 await open();const input=screen.getByLabelText('사진 파일 선택');const click=vi.spyOn(input,'click').mockImplementation(()=>{});const toolbar=within(screen.getByRole('toolbar',{name:'서식 도구'}));const title=screen.getByRole('textbox',{name:'제목'});
 fireEvent.compositionStart(title);fireEvent.click(toolbar.getByRole('button',{name:'사진'}));expect(click).not.toHaveBeenCalled();fireEvent.compositionEnd(title);
 const editor=document.querySelector('.ProseMirror')!;editor.parentElement!.setAttribute('inert','');fireEvent.click(toolbar.getByRole('button',{name:'갤러리'}));expect(click).not.toHaveBeenCalled();editor.parentElement!.removeAttribute('inert');
 fireEvent.click(toolbar.getByRole('button',{name:'사진'}));expect(click).toHaveBeenCalledTimes(1);
});
function asset(id:number){const base={resource:doc.resource,id:doc.id,attachment:id,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {id,alt:'사진 '+id,caption:'설명 '+id,width:640,height:480,thumbnail:{...base,variant:'card_320'},image:{...base,variant:'detail_960'}};}
it('uploads toolbar-selected files through the existing queue and inserts their canonical ordered gallery only on explicit request',async()=>{
 await open();let next=3;const uploads:{file:File;query:URLSearchParams}[]=[];
 vi.mocked(fetch).mockImplementation(async(path:RequestInfo|URL,init?:RequestInit)=>{const url=String(path);if(url.includes('/media-upload?')){const query=new URL(url,'https://cms.test').searchParams;uploads.push({file:init!.body as File,query});return Response.json({resource:doc.resource,id:doc.id,mutationId:query.get('mutationId'),expiresAt:Date.now()+900000,pending:true,asset:asset(next++)});}return Response.json(doc);});
 const input=screen.getByLabelText('사진 파일 선택') as HTMLInputElement;vi.spyOn(input,'click').mockImplementation(()=>{});
 fireEvent.click(within(screen.getByRole('toolbar',{name:'서식 도구'})).getByRole('button',{name:'갤러리'}));
 const files=[new File([new Uint8Array(12)],'첫.png',{type:'image/png'}),new File([new Uint8Array(12)],'둘.png',{type:'image/png'})];fireEvent.change(input,{target:{files}});
 const queue=within(screen.getByRole('region',{name:'임시 사진 업로드'}));await waitFor(()=>expect(queue.getAllByRole('button',{name:'본문에 넣기'})).toHaveLength(2));
 expect(uploads.map(row=>row.file)).toEqual(files);for(const row of uploads){expect(row.query.get('version')).toBe(doc.version);expect(row.query.get('mutationId')).toMatch(/^[a-f0-9-]{36}$/);}
 expect(document.querySelector('.ProseMirror [data-weact-gallery]')).toBeNull();const choices=queue.getAllByRole('checkbox');fireEvent.click(choices[1]!);fireEvent.click(choices[0]!);fireEvent.click(queue.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'}));
 await waitFor(()=>expect(document.querySelectorAll('.ProseMirror [data-weact-gallery] figure')).toHaveLength(2));expect([...document.querySelectorAll('.ProseMirror [data-weact-gallery] figure')].map(node=>node.getAttribute('data-attachment'))).toEqual(['4','3']);expect([...document.querySelectorAll('.ProseMirror [data-weact-gallery] figcaption')].map(node=>node.textContent)).toEqual(['설명 4','설명 3']);
});
it('blocks toolbar picker while a queue upload is unresolved and restores it after completion',async()=>{
 await open();let finish!:(value:Response)=>void;vi.mocked(fetch).mockImplementation(()=>new Promise<Response>(resolve=>{finish=resolve;}));const input=screen.getByLabelText('사진 파일 선택') as HTMLInputElement;const click=vi.spyOn(input,'click').mockImplementation(()=>{});const photo=within(screen.getByRole('toolbar',{name:'서식 도구'})).getByRole('button',{name:'사진'});
 fireEvent.click(photo);fireEvent.change(input,{target:{files:[new File([new Uint8Array(12)],'첫.png',{type:'image/png'})]}});await screen.findByText('업로드 중…');fireEvent.click(photo);expect(click).toHaveBeenCalledTimes(1);
 await act(async()=>finish(Response.json({}, {status:503})));await screen.findByRole('button',{name:'다시 시도'});fireEvent.click(photo);expect(click).toHaveBeenCalledTimes(2);
});
it.each(['version','permission','owner'] as const)('refuses files returned from a toolbar picker after %s changes',async(change)=>{
 const pickerRef=createRef<PendingMediaUploadPicker>();const props={resource:doc.resource,id:doc.id,version:doc.version,enabled:true,pickerRef};vi.stubGlobal('fetch',vi.fn());const view=render(<PendingMediaUploads {...props}/>);const old=pickerRef.current!;const input=screen.getByLabelText('사진 파일 선택') as HTMLInputElement;vi.spyOn(input,'click').mockImplementation(()=>{});expect(old.open({...props,mode:'gallery'},()=>true)).toBe(true);
 view.rerender(<PendingMediaUploads {...props} {...(change==='version'?{version:'sha256:'+'c'.repeat(64)}:change==='permission'?{enabled:false}:{id:'wp:11'})}/>);fireEvent.change(input,{target:{files:[new File([new Uint8Array(12)],'過去.png',{type:'image/png'})]}});await act(async()=>{});expect(fetch).not.toHaveBeenCalled();expect(old.open({...props,mode:'photo'},()=>true)).toBe(false);
});
it('checks the latest workspace guard when files return and restores lower picker multiple mode',async()=>{
 const pickerRef=createRef<PendingMediaUploadPicker>();render(<PendingMediaUploads resource={doc.resource} id={doc.id} version={doc.version} enabled pickerRef={pickerRef}/>);let allowed=true;const input=screen.getByLabelText('사진 파일 선택') as HTMLInputElement;const click=vi.spyOn(input,'click').mockImplementation(()=>{});vi.stubGlobal('fetch',vi.fn());expect(pickerRef.current!.open({...doc,mode:'photo'},()=>allowed)).toBe(true);allowed=false;fireEvent.change(input,{target:{files:[new File([new Uint8Array(12)],'늦음.png',{type:'image/png'})]}});expect(fetch).not.toHaveBeenCalled();expect(input.multiple).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'사진 선택'}));expect(click).toHaveBeenCalledTimes(2);expect(input.multiple).toBe(true);
});
it('preserves the prototype onUpload synchronous single and multiple file pickers',async()=>{
 render(<BlogEditor initialDocument={doc} onUpload={vi.fn(async()=>[])}/>);const inputs=[...document.querySelectorAll<HTMLInputElement>('input[type="file"]')];const single=vi.spyOn(inputs[0]!,'click').mockImplementation(()=>{}),gallery=vi.spyOn(inputs[1]!,'click').mockImplementation(()=>{});const toolbar=within(screen.getByRole('toolbar',{name:'서식 도구'}));await waitFor(()=>expect((toolbar.getByRole('button',{name:'사진'}) as HTMLButtonElement).disabled).toBe(false));fireEvent.click(toolbar.getByRole('button',{name:'사진'}));fireEvent.click(toolbar.getByRole('button',{name:'갤러리'}));expect(single).toHaveBeenCalledTimes(1);expect(gallery).toHaveBeenCalledTimes(1);expect(inputs.map(input=>input.multiple)).toEqual([false,true]);
});
it('keeps the picker usable through StrictMode and refuses retained handles after unmount or foreign ownership',()=>{
 const pickerRef=createRef<PendingMediaUploadPicker>();const props={resource:doc.resource,id:doc.id,version:doc.version,enabled:true,pickerRef};const view=render(<StrictMode><PendingMediaUploads {...props}/></StrictMode>);const retained=pickerRef.current!;const input=screen.getByLabelText('사진 파일 선택') as HTMLInputElement;const click=vi.spyOn(input,'click').mockImplementation(()=>{});expect(retained.open({...props,id:'wp:11',mode:'photo'},()=>true)).toBe(false);expect(retained.open({...props,mode:'gallery'},()=>true)).toBe(true);expect(click).toHaveBeenCalledTimes(1);view.unmount();expect(pickerRef.current).toBeNull();expect(retained.open({...props,mode:'photo'},()=>true)).toBe(false);
});
