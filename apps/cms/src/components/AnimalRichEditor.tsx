'use client';
import {useEffect,useRef} from 'react';
import {useEditor,EditorContent} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import {EditorToolbarIcon} from './EditorToolbarIcon';
import './popup-rich-editor.css';
const plainHtml=(text:string)=>'<p>'+text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]!)).replace(/\r\n?|\n/g,'<br>')+'</p>';
export function AnimalRichEditor({html,plain,disabled,onChange}:{html:string;plain:string;disabled:boolean;onChange:(html:string,text:string)=>void}){
 const callback=useRef(onChange);callback.current=onChange;
 const editor=useEditor({immediatelyRender:false,extensions:[StarterKit.configure({heading:{levels:[2,3]},link:{openOnClick:false,autolink:false}}),TextAlign.configure({types:['heading','paragraph']})],content:html||plainHtml(plain),editorProps:{attributes:{role:'textbox','aria-label':'개체 기록 본문','aria-multiline':'true'}},onUpdate:({editor})=>callback.current(editor.getHTML(),editor.getText({blockSeparator:'\n'}))});
 useEffect(()=>{if(editor){const next=html||plainHtml(plain);if(editor.getHTML()!==next)editor.commands.setContent(next,{emitUpdate:false});}},[editor,html,plain]);
 useEffect(()=>{editor?.setEditable(!disabled,false);},[editor,disabled]);
 return <div className="popup-rich-editor"><div className="popup-rich-editor__toolbar" role="toolbar" aria-label="개체 기록 편집 도구" onMouseDown={e=>e.preventDefault()}>
 {(['bold','italic','underline','strike'] as const).map((mark,i)=><button type="button" key={mark} aria-label={['굵게','기울임','밑줄','취소선'][i]} aria-pressed={editor?.isActive(mark)??false} disabled={disabled||!editor} onClick={()=>editor?.chain().focus().toggleMark(mark).run()}><EditorToolbarIcon name={mark}/></button>)}
 {(['left','center','right'] as const).map((align,i)=><button type="button" key={align} aria-label={['왼쪽 정렬','가운데 정렬','오른쪽 정렬'][i]} disabled={disabled||!editor} onClick={()=>editor?.chain().focus().setTextAlign(align).run()}><EditorToolbarIcon name={align}/></button>)}
 <button type="button" disabled={disabled||!editor} onClick={()=>editor?.chain().focus().setParagraph().run()}>본문</button><button type="button" disabled={disabled||!editor} onClick={()=>editor?.chain().focus().toggleHeading({level:2}).run()}>제목</button><button type="button" disabled={disabled||!editor} onClick={()=>editor?.chain().focus().toggleBulletList().run()}>목록</button>
 <button type="button" aria-label="링크" disabled={disabled||!editor} onClick={()=>{const href=window.prompt('링크 주소 (https://)');if(href&&/^https:\/\//.test(href))editor?.chain().focus().setLink({href}).run();}}><EditorToolbarIcon name="link"/></button><button type="button" disabled={disabled||!editor} onClick={()=>editor?.chain().focus().undo().run()}>실행 취소</button><button type="button" disabled={disabled||!editor} onClick={()=>editor?.chain().focus().redo().run()}>다시 실행</button>
 </div><EditorContent editor={editor}/></div>;
}
