import {afterEach,beforeAll,describe,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {BlogEditor} from '../src/components/blog-editor';
import {mountLinkPlayer} from '../src/lib/link-player';
import {prepareForEditor} from '../src/server/content-compatibility';
import type {EditorDocument,EditorSaveInput} from '../src/contracts/cms';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(options:Parameters<typeof real.useEditor>[0])=>{const editor=real.useEditor(options);holder.editor=editor;return editor;}};});
const url='https://www.youtube.com/watch?v=abcdefghijk',title='위액트 영상';
const wire=`<aside data-weact-link-card="1"><a href="${url}"><strong>${title}</strong><span>www.youtube.com</span></a></aside><p></p>`;
const doc:EditorDocument={id:'wp:10',source:'wordpress',sourceId:10,publicId:null,resource:'stories.rescue',title:'제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]},html:wire};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{holder.editor=null;vi.restoreAllMocks();vi.unstubAllGlobals();});
async function editor(){await waitFor(()=>expect(holder.editor).toBeTruthy());return holder.editor!;}
function card(e:Editor){return within(e.view.dom.querySelector('aside')! as HTMLElement);}
describe('client-only optional YouTube link card player',()=>{
 it('opens a fixed privacy iframe only after an explicit click and closes with focus restored',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);render(<BlogEditor initialDocument={doc}/>);const e=await editor();
  expect(e.view.dom.querySelector('iframe')).toBeNull();expect(fetch).not.toHaveBeenCalled();
  const open=card(e).getByRole('button',{name:'동영상 보기'});await userEvent.click(open);
  const frame=e.view.dom.querySelector('iframe')!;expect(frame).toBeTruthy();
  expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=0&playsinline=1&rel=0');
  expect(frame.getAttribute('title')).toBe(`유튜브 동영상: ${title}`);
  expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
  expect(frame.getAttribute('allow')?.split(';').map(value=>value.trim())).toEqual(['encrypted-media','picture-in-picture','fullscreen']);
  expect(frame.getAttribute('allow')).not.toContain('autoplay');
  expect(frame.getAttribute('sandbox')?.split(' ').sort()).toEqual(['allow-presentation','allow-same-origin','allow-scripts']);
  expect(e.getHTML()).toBe(wire);await userEvent.click(card(e).getByRole('button',{name:'동영상 닫기'}));
  expect(e.view.dom.querySelector('iframe')).toBeNull();expect(document.activeElement).toBe(card(e).getByRole('button',{name:'동영상 보기'}));expect(e.getHTML()).toBe(wire);
 });
 it('saves and reopens unchanged wire without transient player markup',async()=>{
  const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));const view=render(<BlogEditor initialDocument={doc} onSave={save}/>);const e=await editor();
  await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));expect(e.getHTML()).toBe(wire);
  await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
  const html=save.mock.calls[0]![0].html;expect(html).toBe(wire);expect(html).not.toMatch(/iframe|button|youtube-nocookie/);expect(prepareForEditor(html).compatibility.editable).toBe(true);
  view.unmount();render(<BlogEditor initialDocument={{...doc,html}}/>);const reopened=await editor();expect(reopened.getHTML()).toBe(wire);expect(reopened.view.dom.querySelector('iframe')).toBeNull();expect(card(reopened).getByRole('button',{name:'동영상 보기'})).toBeTruthy();
 });
 it('removes active frame on card deletion',async()=>{render(<BlogEditor initialDocument={doc}/>);const e=await editor();await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));const frame=e.view.dom.querySelector('iframe')!;act(()=>e.view.dispatch(e.state.tr.delete(0,e.state.doc.firstChild!.nodeSize)));expect(frame.isConnected).toBe(false);expect(e.getHTML()).toBe('<p></p>');});
 it('disposes active frame on unmount',async()=>{const view=render(<BlogEditor initialDocument={doc}/>);const e=await editor();await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));const frame=e.view.dom.querySelector('iframe')!;view.unmount();expect(frame.isConnected).toBe(false);expect(document.querySelector('iframe')).toBeNull();});
 it('recreates only static card after attrs change',async()=>{render(<BlogEditor initialDocument={doc}/>);const e=await editor();await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));const frame=e.view.dom.querySelector('iframe')!;act(()=>e.view.dispatch(e.state.tr.setNodeMarkup(0,undefined,{...e.state.doc.firstChild!.attrs,title:'새 영상 제목'})));expect(frame.isConnected).toBe(false);expect(e.view.dom.querySelector('iframe')).toBeNull();expect(card(e).getByRole('button',{name:'동영상 보기'})).toBeTruthy();expect(e.getHTML()).toBe(wire.replace(title,'새 영상 제목'));});
 it('blocks and closes playback during composition',async()=>{render(<BlogEditor initialDocument={doc}/>);const e=await editor();await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));act(()=>e.commands.setTextSelection(e.state.doc.content.size-1));fireEvent.compositionStart(e.view.dom);await waitFor(()=>expect(e.view.dom.querySelector('iframe')).toBeNull());fireEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));expect(e.view.dom.querySelector('iframe')).toBeNull();expect(e.getHTML()).toBe(wire);fireEvent.compositionEnd(e.view.dom);await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));expect(e.view.dom.querySelector('iframe')).toBeTruthy();});
 it('blocks and closes playback while saving then resumes',async()=>{
  let resolve!:(result:EditorDocument)=>void;const save=vi.fn((_input:EditorSaveInput)=>new Promise<EditorDocument>(done=>{resolve=done;}));render(<BlogEditor initialDocument={doc} onSave={save}/>);const e=await editor();await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(e.view.dom.querySelector('iframe')).toBeNull();fireEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));expect(e.view.dom.querySelector('iframe')).toBeNull();expect(e.getHTML()).toBe(wire);await act(async()=>resolve(doc));await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));expect(e.view.dom.querySelector('iframe')).toBeTruthy();
 });
 it('closes active frame after permission revoke',async()=>{const view=render(<BlogEditor initialDocument={doc}/>);const e=await editor();await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));const frame=e.view.dom.querySelector('iframe')!;view.rerender(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);act(()=>e.view.dispatch(e.state.tr));await waitFor(()=>expect(frame.isConnected).toBe(false));const open=screen.queryByRole('button',{name:'동영상 보기'});if(open)fireEvent.click(open);expect(document.querySelector('iframe')).toBeNull();});
 it('never exposes playback in readonly editor',async()=>{render(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);await editor();expect(screen.queryByRole('button',{name:'동영상 보기'})).toBeNull();expect(document.querySelector('iframe')).toBeNull();});
 it.each(['https://weact.org/news','https://youtube.com.evil.org/watch?v=abcdefghijk','https://www.youtube.com/channel/abcdefghijk','https://www.youtube.com/watch?v=abc','https://www.youtube.com/watch?v=abcdefghijk&v=zyxwvutsrqp','https://www.youtube-nocookie.com/embed/abcdefghijk','http://www.youtube.com/watch?v=abcdefghijk'])('rejects nonplayer URL %s',url=>{const container=document.createElement('aside');document.body.append(container);try{expect(mountLinkPlayer(container,{url,title})).toBeNull();expect(container.children).toHaveLength(0);}finally{container.remove();}});
 it('deduplicates opening and keeps errors out of saved wire',async()=>{render(<BlogEditor initialDocument={doc}/>);const e=await editor();const open=card(e).getByRole('button',{name:'동영상 보기'});await userEvent.click(open);fireEvent.click(open);expect(e.view.dom.querySelectorAll('iframe')).toHaveLength(1);fireEvent.error(e.view.dom.querySelector('iframe')!);expect(card(e).getByText(/불러오지 못했습니다/)).toBeTruthy();expect(e.getHTML()).toBe(wire);});
 it('closes and refuses playback under inert gate',async()=>{render(<BlogEditor initialDocument={doc}/>);const e=await editor();await userEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));act(()=>{e.view.dom.setAttribute('inert','');e.view.dispatch(e.state.tr);});expect(e.view.dom.querySelector('iframe')).toBeNull();fireEvent.click(card(e).getByRole('button',{name:'동영상 보기'}));expect(e.view.dom.querySelector('iframe')).toBeNull();expect(e.getHTML()).toBe(wire);});

});
