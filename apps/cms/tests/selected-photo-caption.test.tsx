import {afterEach,beforeAll,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {StrictMode} from 'react';
import {flushSync} from 'react-dom';
import {readFileSync} from 'node:fs';
import {Editor} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import {BlogEditor} from '@/components/blog-editor';
import {cmsPhotoAttrsFromAsset} from '@/lib/editor/cms-photo';
import {cmsGalleryFromAssets} from '@/lib/editor/cms-gallery';
import {buildExtensions} from '@/lib/editor/extensions';
import {SelectedPhotoCaption,applySelectedPhotoCaption} from '@/components/SelectedPhotoCaption';
import type {EditorDocument} from '@/contracts/cms';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(...args:Parameters<typeof real.useEditor>)=>{const editor=real.useEditor(...args);holder.editor=editor;return editor;}};});
const owner={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64)};
function asset(id:number):CmsMediaLibraryItem{const identity={resource:owner.resource,id:owner.id,attachment:id,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {id,alt:'사진 ALT '+id,caption:'사진 설명 '+id,width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};}
const doc:EditorDocument={...owner,source:'wordpress',sourceId:10,publicId:null,title:'원래 제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
let standalone:Editor|undefined,host:HTMLDivElement|undefined;
afterEach(()=>{standalone?.destroy();host?.remove();standalone=undefined;host=undefined;vi.restoreAllMocks();vi.unstubAllGlobals();holder.editor=null;});
it('preserves invalid caption input and explains its rejection without changing the body',async()=>{
 render(<BlogEditor initialDocument={doc} photoToInsert={{token:'one',asset:asset(3)}}/>);
 const field=await screen.findByLabelText('사진 설명'),before=holder.editor!.getHTML();
 fireEvent.change(field,{target:{value:'[gallery]'}});
 expect(field).toHaveProperty('value','[gallery]');expect(holder.editor!.getHTML()).toBe(before);
 fireEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));
 expect(screen.getByRole('alert').textContent).toContain('일반 텍스트');expect(field).toHaveProperty('value','[gallery]');
});
it('cannot restore old asset attributes through a retained caption handler after a photo replacement',async()=>{
 render(<BlogEditor initialDocument={doc} photoToInsert={{token:'one',asset:asset(3)}}/>);
 const field=await screen.findByLabelText('사진 설명') as HTMLTextAreaElement;
 const key=Object.keys(field).find(key=>key.startsWith('__reactProps$'))!;
 const oldChange=(field as unknown as Record<string,{onChange:(event:{currentTarget:HTMLTextAreaElement;target:{value:string}})=>void}>)[key].onChange;
 const editor=holder.editor!,pos=editor.state.selection.from,replacement=cmsPhotoAttrsFromAsset(asset(4),owner);
 act(()=>editor.view.dispatch(editor.state.tr.setNodeMarkup(pos,undefined,replacement)));
 act(()=>oldChange({currentTarget:field,target:{value:'늦게 도착한 설명'}}));
 expect(editor.state.doc.nodeAt(pos)!.attrs).toEqual(replacement);
});
function setup(gallery=false){
 host=document.createElement('div');document.body.append(host);
 const photo=gallery?cmsGalleryFromAssets([asset(3),asset(4)],owner):{type:'cmsPhoto',attrs:cmsPhotoAttrsFromAsset(asset(3),owner)};
 const editor=standalone=new Editor({element:host,extensions:buildExtensions(),content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'주변 본문'}]},photo,{type:'paragraph'}]}});
 const pos=editor.state.doc.firstChild!.nodeSize+(gallery?2:0);editor.commands.setNodeSelection(pos);
 const props={editor,target:{pos,node:(editor.state.selection as NodeSelection).node},owner:{...owner},scopeToken:{},enabled:true,canAct:()=>true,onUpdated:vi.fn()};
 return {editor,props,view:render(<SelectedPhotoCaption {...props}/>)};
}
const field=()=>screen.getByLabelText('사진 설명');
const apply=()=>screen.getByRole('button',{name:'사진 설명 적용'});
it.each([false,true])('applies caption alone with one Undo/Redo and exact asset/order metadata for gallery=%s',async gallery=>{
 const {editor,props}=setup(gallery),before=editor.getHTML(),attrs={...props.target.node.attrs};
 const caption='첫 줄  그대로\n둘째 줄\t<&>';fireEvent.change(field(),{target:{value:caption}});expect(editor.getHTML()).toBe(before);
 apply().focus();await userEvent.keyboard('{Enter}');expect(editor.state.doc.nodeAt(props.target.pos)!.attrs).toEqual({...attrs,caption});expect(props.onUpdated).toHaveBeenCalledOnce();
 expect(editor.state.selection).toBeInstanceOf(NodeSelection);expect(editor.state.selection.from).toBe(props.target.pos);
 act(()=>{expect(editor.commands.undo()).toBe(true);});expect(editor.getHTML()).toBe(before);
 act(()=>{expect(editor.commands.redo()).toBe(true);});expect(editor.state.doc.nodeAt(props.target.pos)!.attrs.caption).toBe(caption);
});
it('can clear caption explicitly and cancel a local draft without any document changes',()=>{
 const {editor,props}=setup(),before=editor.getHTML();fireEvent.change(field(),{target:{value:'미완성 설명'}});fireEvent.click(screen.getByRole('button',{name:'사진 설명 편집 취소'}));
 expect(field()).toHaveProperty('value','사진 설명 3');expect(editor.getHTML()).toBe(before);
 fireEvent.change(field(),{target:{value:''}});fireEvent.click(apply());expect(editor.state.doc.nodeAt(props.target.pos)!.attrs).toEqual({...props.target.node.attrs,caption:''});
});
it.each(['\u0000','\ud800','[gallery]','가'.repeat(4001)])('retains invalid raw caption and links its Korean error to the field',value=>{
 const {editor}=setup(),before=editor.getHTML();fireEvent.change(field(),{target:{value}});fireEvent.click(apply());
 expect(editor.getHTML()).toBe(before);expect(field()).toHaveProperty('value',value);expect(field().getAttribute('aria-invalid')).toBe('true');
 const alert=screen.getByRole('alert');expect(alert.textContent).toContain('4,000자');expect(field().getAttribute('aria-describedby')).toContain(alert.id);
});
it('accepts the existing 4000 UTF16 limit without widening canonical caption policy',()=>{
 const {editor,props}=setup(),caption='😀'.repeat(2000);fireEvent.change(field(),{target:{value:caption}});fireEvent.click(apply());expect(editor.state.doc.nodeAt(props.target.pos)!.attrs.caption).toBe(caption);
});
it.each(['enabled','canAct','inert','aria-disabled','readonly','composing','selection','node','mutatedAttrs','mutatedOwner'] as const)('rejects current %s at apply time',kind=>{
 const {editor,props,view}=setup();fireEvent.change(field(),{target:{value:'늦은 설명'}});
 if(kind==='enabled')view.rerender(<SelectedPhotoCaption {...props} enabled={false}/>);
 if(kind==='canAct')view.rerender(<SelectedPhotoCaption {...props} canAct={()=>false}/>);
 if(kind==='inert'||kind==='aria-disabled')screen.getByRole('region',{name:'선택한 사진 설명 편집'}).setAttribute(kind,kind==='inert'?'':'true');
 if(kind==='readonly')editor.setEditable(false);
 if(kind==='composing')Object.defineProperty(editor.view,'composing',{configurable:true,value:true});
 if(kind==='selection')act(()=>editor.commands.setTextSelection(1));
 if(kind==='node')act(()=>editor.view.dispatch(editor.state.tr.setNodeMarkup(props.target.pos,undefined,{...props.target.node.attrs,alt:'새 ALT'})));
 if(kind==='mutatedAttrs')(props.target.node.attrs as {alt:string}).alt='조용히 변한 ALT';
 if(kind==='mutatedOwner')props.owner.id='wp:11';
 const before=editor.getHTML();fireEvent.click(apply());expect(editor.getHTML()).toBe(before);expect(props.onUpdated).not.toHaveBeenCalled();
});
it.each(['id','version','scope','node'] as const)('wipes old local caption when %s changes',kind=>{
 const {editor,props,view}=setup();fireEvent.change(field(),{target:{value:'이전 비공개 설명'}});const next={...props};
 if(kind==='id')next.owner={...owner,id:'wp:11'};
 if(kind==='version')next.owner={...owner,version:'sha256:'+'c'.repeat(64)};
 if(kind==='scope')next.scopeToken={};
 if(kind==='node'){act(()=>editor.view.dispatch(editor.state.tr.setNodeMarkup(props.target.pos,undefined,{...props.target.node.attrs,caption:'현재 설명'})));next.target={pos:props.target.pos,node:editor.state.doc.nodeAt(props.target.pos)!};}
 view.rerender(<SelectedPhotoCaption {...next}/>);expect(field()).toHaveProperty('value',kind==='node'?'현재 설명':'사진 설명 3');
});
it('preserves the same-photo raw draft when authority is revoked but denies both actions',()=>{
 const {editor,props,view}=setup(),before=editor.getHTML();fireEvent.change(field(),{target:{value:'보존할 설명'}});view.rerender(<SelectedPhotoCaption {...props} enabled={false}/>);
 expect(field()).toHaveProperty('value','보존할 설명');expect(apply()).toHaveProperty('disabled',true);expect(screen.getByRole('button',{name:'사진 설명 편집 취소'})).toHaveProperty('disabled',true);fireEvent.click(apply());expect(editor.getHTML()).toBe(before);
});
it('finishes IME locally, never applies during composition, and releases a detached composition lock',()=>{
 const {editor,props,view}=setup(),onComposition=vi.fn(),before=editor.getHTML();view.rerender(<SelectedPhotoCaption {...props} onComposition={onComposition}/>);
 fireEvent.compositionStart(field());view.rerender(<SelectedPhotoCaption {...props} enabled={false} onComposition={onComposition}/>);fireEvent.change(field(),{target:{value:'조합 중 설명'}});expect(field()).toHaveProperty('disabled',false);fireEvent.click(apply());expect(editor.getHTML()).toBe(before);
 fireEvent.compositionEnd(field());view.rerender(<SelectedPhotoCaption {...props} onComposition={onComposition}/>);fireEvent.click(apply());expect(editor.state.doc.nodeAt(props.target.pos)!.attrs.caption).toBe('조합 중 설명');expect(onComposition.mock.calls.map(([value])=>value)).toEqual([true,false]);
});
it('rejects retained apply after node replacement and after unmount without any network request',()=>{
 const {editor,props,view}=setup(),fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);fireEvent.change(field(),{target:{value:'옛 설명'}});
 const button=apply(),key=Object.keys(button).find(key=>key.startsWith('__reactProps$'))!,callback=(button as unknown as Record<string,{onClick:()=>void}>)[key].onClick;
 act(()=>editor.view.dispatch(editor.state.tr.setNodeMarkup(props.target.pos,undefined,cmsPhotoAttrsFromAsset(asset(4),owner))));const before=editor.getHTML();act(()=>callback());expect(editor.getHTML()).toBe(before);
 view.unmount();act(()=>callback());expect(editor.getHTML()).toBe(before);expect(fetcher).not.toHaveBeenCalled();
});
it('rechecks a synchronous owner transition performed by canAct before dispatch',()=>{
 const {editor,props,view}=setup(),before=editor.getHTML();const canAct=()=>{flushSync(()=>view.rerender(<SelectedPhotoCaption {...props} owner={{...owner,id:'wp:11'}}/>));return true;};
 view.rerender(<SelectedPhotoCaption {...props} canAct={canAct}/>);fireEvent.change(field(),{target:{value:'잘못된 소유자 설명'}});fireEvent.click(apply());expect(editor.getHTML()).toBe(before);
});
it('rejects foreign ownership and malformed version in the local transaction helper',()=>{
 const {editor,props}=setup(),before=editor.getHTML();expect(applySelectedPhotoCaption(editor,props.target,'위조',{...owner,id:'wp:11'})).toBe(false);expect(applySelectedPhotoCaption(editor,props.target,'위조',{...owner,version:'broken'})).toBe(false);expect(editor.getHTML()).toBe(before);
});
it('does not merge later document edits into the caption Undo step',()=>{
 const {editor,props}=setup(),before=editor.getHTML();fireEvent.change(field(),{target:{value:'적용한 설명'}});fireEvent.click(apply());const applied=editor.getHTML();
 act(()=>editor.view.dispatch(editor.state.tr.setNodeMarkup(props.target.pos,undefined,{...editor.state.doc.nodeAt(props.target.pos)!.attrs,alt:'나중 ALT'})));
 act(()=>editor.commands.undo());expect(editor.getHTML()).toBe(applied);act(()=>editor.commands.undo());expect(editor.getHTML()).toBe(before);
});
it('uses Korean accessible controls, green 44px actions and 500px wrapping under StrictMode',()=>{
 const {props,view}=setup();view.unmount();render(<StrictMode><SelectedPhotoCaption {...props}/></StrictMode>);expect(apply()).toHaveProperty('disabled',true);
 const css=readFileSync('src/components/selected-photo-caption.css','utf8');expect(css).toContain('#146d63');expect(css).toContain('min-height:44px');expect(css).toContain('@media(max-width:500px)');
});
it('saves only an explicitly applied caption and preserves it through a save failure',async()=>{
 const save=vi.fn(async(_input:import('@/contracts/cms').EditorSaveInput)=>{throw new Error('private secret');});render(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'one',asset:asset(3)}}/>);
 const caption=await screen.findByLabelText('사진 설명');fireEvent.change(caption,{target:{value:'확인한 설명\n둘째 줄'}});fireEvent.click(apply());
 await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save).toHaveBeenCalledOnce();expect(save.mock.calls[0][0].html).toContain('확인한 설명\n둘째 줄');expect(screen.getByLabelText('사진 설명')).toHaveProperty('value','확인한 설명\n둘째 줄');expect(document.body.textContent).not.toContain('private secret');expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
});
it('blocks both current and retained caption apply while a real save is pending',async()=>{
 let finish!:(value:EditorDocument)=>void;const save=vi.fn((_input:import('@/contracts/cms').EditorSaveInput)=>new Promise<EditorDocument>(resolve=>{finish=resolve;}));
 render(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'one',asset:asset(3)}}/>);await screen.findByLabelText('사진 설명');
 fireEvent.change(field(),{target:{value:'아직 적용 안 한 설명'}});const button=apply(),key=Object.keys(button).find(key=>key.startsWith('__reactProps$'))!,oldApply=(button as unknown as Record<string,{onClick:()=>void}>)[key].onClick;
 await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(field()).toHaveProperty('disabled',true);expect(apply()).toHaveProperty('disabled',true);
 const before=holder.editor!.getHTML();fireEvent.click(apply());act(()=>oldApply());expect(holder.editor!.getHTML()).toBe(before);expect(field()).toHaveProperty('value','아직 적용 안 한 설명');
 await act(async()=>finish({...doc,html:before}));expect(field()).toHaveProperty('value','아직 적용 안 한 설명');fireEvent.click(apply());expect(holder.editor!.getHTML()).toContain('아직 적용 안 한 설명');
});
