'use client';
import {useEffect,useRef,useState} from 'react';
import {useEditor,EditorContent} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import {EditorToolbarIcon} from './EditorToolbarIcon';
import './popup-rich-editor.css';
function plainHtml(text:string){return '<p>'+text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]!)).replace(/\r\n?|\n/g,'<br>')+'</p>';}
export function PopupRichEditor({html,plain,popupId,disabled,onChange,onEnsureSaved,onBusyChange}:{html:string;plain:string;popupId:string|null;disabled:boolean;onChange:(html:string,text:string)=>void;onEnsureSaved:()=>Promise<string|null|undefined>;onBusyChange:(busy:boolean)=>void}){
 const [uploading,setUploading]=useState(false),[notice,setNotice]=useState(''),file=useRef<HTMLInputElement>(null),uploadController=useRef<AbortController|null>(null),callbacks=useRef({onChange,onEnsureSaved,onBusyChange});callbacks.current={onChange,onEnsureSaved,onBusyChange};
 useEffect(()=>()=>uploadController.current?.abort(),[]);
 const editor=useEditor({immediatelyRender:false,extensions:[StarterKit.configure({heading:{levels:[2,3]},link:{openOnClick:false,autolink:false}}),TextAlign.configure({types:['heading','paragraph']}),Image.configure({allowBase64:false,HTMLAttributes:{class:null}})],content:html||plainHtml(plain),onUpdate:({editor})=>{const content=editor.getHTML(),text=editor.getText({blockSeparator:'\n'});callbacks.current.onChange(content,text||(/<img\b/.test(content)?'팝업 이미지 안내':''));}});
 useEffect(()=>{if(editor){const next=html||plainHtml(plain);if(editor.getHTML()!==next)editor.commands.setContent(next,{emitUpdate:false});}},[editor,html,plain]);
 useEffect(()=>{editor?.setEditable(!disabled&&!uploading,false);},[editor,disabled,uploading]);
 async function upload(image:File){if(disabled||uploading||!editor)return;if(!['image/png','image/jpeg','image/webp'].includes(image.type)||image.size<12||image.size>20*1024*1024){setNotice('JPG, PNG, WebP 사진(20MB 이하)을 선택해 주세요.');return;}setUploading(true);callbacks.current.onBusyChange(true);setNotice('사진을 올리는 중…');
  const controller=new AbortController();uploadController.current=controller;
  try{const id=popupId??await callbacks.current.onEnsureSaved();if(!id){setNotice('팝업 제목과 내용을 확인한 뒤 다시 사진을 선택해 주세요.');return;}if(controller.signal.aborted)return;
   const response=await fetch(`/api/cms/popups/${id}/media`,{method:'POST',headers:{'Content-Type':image.type,'X-CMS-Mutation-Id':crypto.randomUUID()},body:image,credentials:'same-origin',signal:controller.signal});if(!response.ok)throw new Error();const media=await response.json(),variant=media.variants?.detail_960;if(controller.signal.aborted||editor.isDestroyed)return;if(typeof media.assetId!=='string'||!/^[a-f0-9-]{36}$/.test(media.assetId)||typeof variant?.sha256!=='string'||!/^[a-f0-9]{64}$/.test(variant.sha256))throw new Error();
   // Add after the current selection; setImage would replace a selected photo.
   editor.chain().focus().insertContentAt(editor.state.selection.to,{type:'image',attrs:{src:`/api/cms/popup-media/${media.assetId}?variant=detail_960&sha=${variant.sha256}`,alt:'팝업 이미지'}}).run();setNotice('사진을 본문에 넣었습니다. 저장하면 팝업에 반영됩니다.');
  }catch{setNotice('사진을 올리지 못했습니다. 로그인과 팝업 저장 상태를 확인해 주세요.');}finally{setUploading(false);callbacks.current.onBusyChange(false);}
 }
 const tools=[['bold','굵게'],['italic','기울임'],['underline','밑줄'],['strike','취소선']] as const;
 return <div className="popup-rich-editor"><div className="popup-rich-editor__toolbar" role="toolbar" aria-label="팝업 본문 편집 도구" onMouseDown={e=>e.preventDefault()}>
  {tools.map(([mark,label])=><button key={mark} type="button" aria-label={label} aria-pressed={editor?.isActive(mark)??false} disabled={disabled||uploading||!editor} onClick={()=>editor?.chain().focus().toggleMark(mark).run()}><EditorToolbarIcon name={mark}/></button>)}
  {(['left','center','right'] as const).map((align,i)=><button key={align} type="button" aria-label={['왼쪽 정렬','가운데 정렬','오른쪽 정렬'][i]} disabled={disabled||uploading||!editor} onClick={()=>editor?.chain().focus().setTextAlign(align).run()}><EditorToolbarIcon name={align}/></button>)}
  <button type="button" disabled={disabled||uploading||!editor} onClick={()=>editor?.chain().focus().setParagraph().run()}>본문</button><button type="button" disabled={disabled||uploading||!editor} onClick={()=>editor?.chain().focus().toggleHeading({level:2}).run()}>제목</button><button type="button" disabled={disabled||uploading||!editor} onClick={()=>editor?.chain().focus().toggleBulletList().run()}>목록</button>
  <button type="button" aria-label="링크" disabled={disabled||uploading||!editor} onClick={()=>{const href=window.prompt('링크 주소 (https://)');if(href&&/^https:\/\//.test(href))editor?.chain().focus().setLink({href}).run();}}><EditorToolbarIcon name="link"/></button>
  <button type="button" disabled={disabled||uploading||!editor} onClick={()=>file.current?.click()}><EditorToolbarIcon name="photo"/>사진</button><button type="button" disabled={disabled||uploading||!editor} onClick={()=>editor?.chain().focus().undo().run()}>실행 취소</button><button type="button" disabled={disabled||uploading||!editor} onClick={()=>editor?.chain().focus().redo().run()}>다시 실행</button>
 </div><EditorContent editor={editor}/><input ref={file} type="file" aria-label="팝업 본문 사진" accept="image/jpeg,image/png,image/webp" hidden onChange={e=>{const image=e.target.files?.[0];e.target.value='';if(image)void upload(image);}}/>{notice&&<p role="status">{notice}</p>}</div>;
}
