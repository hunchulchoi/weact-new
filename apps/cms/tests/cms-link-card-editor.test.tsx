import {afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {prepareForEditor} from '../src/server/content-compatibility';
import {BlogEditor} from '../src/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '../src/contracts/cms';
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
async function open(){await waitFor(()=>expect(screen.getByRole('button',{name:'링크 카드'})).toHaveProperty('disabled',false));await userEvent.click(screen.getByRole('button',{name:'링크 카드'}));}
async function fill(url='https://weact.org/news?q=1&b=2',title='구조 & 소식'){fireEvent.change(screen.getByLabelText('링크 카드 URL'),{target:{value:url}});fireEvent.change(screen.getByLabelText('링크 카드 제목'),{target:{value:title}});}
async function insert(){await open();await fill();await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));await screen.findByLabelText('링크 카드 편집');}
describe('static link card editor controls',()=>{
 it('inserts canonical static metadata, saves exact atom wire and makes no remote request',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<BlogEditor initialDocument={doc} onSave={save}/>);await insert();
  const card=document.querySelector('.ProseMirror aside[data-weact-link-card]')!;expect(card.textContent).toBe('구조 & 소식weact.org');expect(document.querySelector('.ProseMirror')?.textContent).toContain('기존 본문');await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0]![0].html).toContain('<aside data-weact-link-card="1"><a href="https://weact.org/news?q=1&amp;b=2"><strong>구조 &amp; 소식</strong><span>weact.org</span></a></aside>');expect(fetch).not.toHaveBeenCalled();
 });
 it('retains invalid URL/title and validation message until fixed; cancel does not change body',async()=>{
  render(<BlogEditor initialDocument={doc}/>);await open();await fill('https://127.0.0.1/','입력한 제목');await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));expect(screen.getByLabelText('링크 카드 URL')).toHaveProperty('value','https://127.0.0.1/');expect(screen.getByRole('alert').textContent).toContain('주소와 제목');expect(document.querySelector('.ProseMirror aside')).toBeNull();await userEvent.click(screen.getByRole('button',{name:'카드 삽입 취소'}));expect(screen.queryByLabelText('링크 카드 삽입')).toBeNull();expect(document.querySelector('.ProseMirror')?.textContent).toBe('기존 본문');
 });
 it('converts a selected card to ordinary title link and deletes a card without touching prose',async()=>{
  const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<BlogEditor initialDocument={doc} onSave={save}/>);await insert();await userEvent.click(screen.getByRole('button',{name:'일반 링크로 바꾸기'}));expect(document.querySelector('.ProseMirror aside')).toBeNull();expect(document.querySelector('.ProseMirror a')?.textContent).toBe('구조 & 소식');expect(document.querySelector('.ProseMirror a')?.getAttribute('href')).toBe('https://weact.org/news?q=1&b=2');await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));const html=save.mock.calls[0]![0].html;expect(html).toContain('<p><a href="https://weact.org/news?q=1&amp;b=2">구조 &amp; 소식</a></p>');expect(prepareForEditor(html).compatibility.editable).toBe(true);await insert();await userEvent.click(screen.getByRole('button',{name:'카드 삭제'}));expect(document.querySelector('.ProseMirror aside')).toBeNull();expect(document.querySelector('.ProseMirror')?.textContent).toContain('기존 본문');
 });
 it('blocks insertion during IME composition and resumes only on explicit click',async()=>{
  render(<BlogEditor initialDocument={doc}/>);await open();await fill();const input=screen.getByLabelText('링크 카드 제목');fireEvent.compositionStart(input);expect(screen.getByRole('button',{name:'카드 넣기'})).toHaveProperty('disabled',true);fireEvent.click(screen.getByRole('button',{name:'카드 넣기'}));expect(document.querySelector('.ProseMirror aside')).toBeNull();fireEvent.compositionEnd(input);expect(document.querySelector('.ProseMirror aside')).toBeNull();await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));expect(document.querySelector('.ProseMirror aside')).toBeTruthy();
 });
 it('disables card editing while saving and preserves it after failure',async()=>{
  let reject!:(e:Error)=>void;const save=vi.fn(()=>new Promise<EditorDocument>((_yes,no)=>reject=no));render(<BlogEditor initialDocument={doc} onSave={save}/>);await insert();await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(screen.getByRole('button',{name:'카드 삭제'})).toHaveProperty('disabled',true);expect(screen.getByRole('button',{name:'링크 카드'})).toHaveProperty('disabled',true);await act(async()=>reject(new Error('failure')));expect(document.querySelector('.ProseMirror aside')).toBeTruthy();expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
 });
 it('inserts once when two submit events arrive before the form unmounts',async()=>{
  render(<BlogEditor initialDocument={doc}/>);await open();await fill();const form=screen.getByLabelText('링크 카드 삽입');act(()=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});expect(document.querySelectorAll('.ProseMirror aside')).toHaveLength(1);
 });
 it('keeps the form during composition, then supports keyboard cancel without changing content',async()=>{
  render(<BlogEditor initialDocument={doc}/>);await open();expect(screen.getByLabelText('링크 카드 URL')).toBe(document.activeElement);const input=screen.getByLabelText('링크 카드 제목');fireEvent.compositionStart(input);expect(screen.getByRole('button',{name:'카드 삽입 취소'})).toHaveProperty('disabled',true);fireEvent.keyDown(input,{key:'Escape'});expect(screen.getByLabelText('링크 카드 삽입')).toBeTruthy();fireEvent.compositionEnd(input);fireEvent.keyDown(input,{key:'Escape'});expect(screen.queryByLabelText('링크 카드 삽입')).toBeNull();expect(document.querySelector('.ProseMirror')?.textContent).toBe('기존 본문');
 });
 it('does not show card insertion for read-only bodies',()=>{render(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);expect(screen.queryByRole('button',{name:'링크 카드'})).toBeNull();});
 it('canonicalizes YouTube but does not add iframe or poster fetch',async()=>{
  render(<BlogEditor initialDocument={doc}/>);await open();await fill('https://youtu.be/Abcdef12_-3?t=5','구조 영상');await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));expect(document.querySelector('.ProseMirror aside a')?.getAttribute('href')).toBe('https://www.youtube.com/watch?v=Abcdef12_-3');expect(document.querySelector('.ProseMirror iframe,.ProseMirror img')).toBeNull();
 });
});
