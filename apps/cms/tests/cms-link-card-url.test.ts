import {afterEach,describe,it,expect} from 'vitest';
import {Editor} from '@tiptap/core';
import {buildExtensions} from '@/lib/editor/extensions';
import {linkCardUrlProposal,replaceSelectedLinkCardUrl} from '@/lib/editor/cms-link-card-url';
import type {LinkMetadataResult} from '@/contracts/link-metadata';
import {RESOURCE_IDS} from '@/server/source-contract';
const owner={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64)};
const metadata:LinkMetadataResult={url:'https://weact.org/new',title:'새 구조 소식',description:'새 주소에서 제공한 설명',source:'weact.org',provider:'web',videoId:null,fetchedAt:'2026-10-10T06:00:00.000Z'};
let editor:Editor;
function setup(){editor=new Editor({element:document.createElement('div'),extensions:buildExtensions(),content:'<p>앞 문단</p><aside data-weact-link-card="2" data-fetched-at="2026-10-09T06:00:00.000Z"><a href="https://weact.org/old"><strong>직접 쓴 제목</strong><span>weact.org</span><p>이전 주소 설명</p></a></aside><p>뒤 문단</p>'});let pos=0;editor.state.doc.forEach((node,at)=>{if(node.type.name==='cmsLinkCard')pos=at;});editor.commands.setNodeSelection(pos);return {pos,node:editor.state.doc.nodeAt(pos)!};}
afterEach(()=>editor?.destroy());
describe('reviewed canonical link card URL replacement',()=>{
 it('keeps the manual title by default and proposes only existing codec fields',()=>{
  const proposal=linkCardUrlProposal(metadata,'직접 쓴 제목');expect(proposal).toEqual({url:metadata.url,title:'직접 쓴 제목',description:metadata.description,fetchedAt:metadata.fetchedAt,thumbnail:null,fetchedTitle:metadata.title,source:'weact.org'});
 });
 it('accepts only explicit canonical metadata identity including YouTube provider/video id',()=>{
  const result={...metadata,url:'https://www.youtube.com/watch?v=abcdefghijk',source:'www.youtube.com',provider:'youtube' as const,videoId:'abcdefghijk'};
  expect(linkCardUrlProposal(result,'직접 쓴 제목')?.url).toBe(result.url);expect(linkCardUrlProposal({...result,videoId:'wrong'},'직접 쓴 제목')).toBeNull();
 });
 it.each([
  {url:'http://weact.org/new'},{url:'https://127.0.0.1/new'},{url:'https://weact.org:443/new'},{url:'https://weact.org/new#hash'},
  {url:'https://weact.org'},{source:'fake.org'},{provider:'youtube'},{videoId:'abcdefghijk'},
  {title:'<img src=x>'},{title:'[gallery]'},{description:'<script>x</script>'},{fetchedAt:null},{fetchedAt:'not-a-date'},
  {thumbnailUrl:'https://evil.example/image'},
 ])('rejects malformed or extra metadata %j',change=>{expect(linkCardUrlProposal({...metadata,...change},'직접 쓴 제목')).toBeNull();});
 it('keeps missing title and description absent without invented values',()=>{
  expect(linkCardUrlProposal({...metadata,title:null,description:null},'직접 쓴 제목')).toMatchObject({title:'직접 쓴 제목',description:null,fetchedTitle:null,thumbnail:null});
 });
 it('updates the selected immutable atom only after review, preserving prose and default title',()=>{
  const target=setup(),proposal=linkCardUrlProposal(metadata,target.node.attrs.title)!;
  expect(replaceSelectedLinkCardUrl(editor,target,proposal,false,owner)).toBe(true);const node=editor.state.doc.nodeAt(target.pos)!;
  expect(node.attrs).toMatchObject({url:metadata.url,title:'직접 쓴 제목',description:metadata.description,fetchedAt:metadata.fetchedAt,thumbnail:null});expect(editor.state.doc.textContent).toContain('앞 문단');expect(editor.state.doc.textContent).toContain('뒤 문단');
  const after=editor.getHTML();expect(editor.commands.undo()).toBe(true);expect(editor.getHTML()).toContain('https://weact.org/old');expect(editor.commands.redo()).toBe(true);expect(editor.getHTML()).toBe(after);
 });
 it('requires explicit acceptance before replacing a manual title',()=>{
  const target=setup();expect(replaceSelectedLinkCardUrl(editor,target,linkCardUrlProposal(metadata,target.node.attrs.title)!,true,owner)).toBe(true);expect(editor.state.doc.nodeAt(target.pos)?.attrs.title).toBe(metadata.title);
 });
 it('removes the existing approved old-URL thumbnail, and undo restores its exact identity',()=>{
  const beforeTarget=setup();const thumbnail={attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64),src:'/api/cms/media?'+new URLSearchParams({resource:owner.resource,id:owner.id,attachment:'3',uuid:'a1421946-9047-4c01-b648-994433365967',version:'1',sha:'b'.repeat(64),variant:'detail_960'}),alt:'이전 주소 사진',caption:''};
  editor.view.dispatch(editor.state.tr.setNodeMarkup(beforeTarget.pos,undefined,{...beforeTarget.node.attrs,thumbnail}));
  const target={pos:beforeTarget.pos,node:editor.state.doc.nodeAt(beforeTarget.pos)!},before=editor.getHTML();expect(before).toContain('data-weact-link-card="3"');
  expect(replaceSelectedLinkCardUrl(editor,target,linkCardUrlProposal(metadata,target.node.attrs.title)!,false,owner)).toBe(true);
  expect(editor.getHTML()).not.toContain('data-weact-photo');expect(editor.state.doc.nodeAt(target.pos)?.attrs.thumbnail).toBeNull();editor.commands.undo();expect(editor.getHTML()).toBe(before);
 });
 it.each([{resource:'animals'},{resource:'popups'},{resource:'stories.unknown'},{resource:'constructor'},{id:'wp:01'},{id:'wp:9007199254740991'},{id:'domain:10'},{version:'sha256:'+'A'.repeat(64)},{version:7},{cookie:'private'}])('rejects an invalid exact owner without thumbnail reliance: %j',changes=>{
  const target=setup(),before=editor.getHTML();expect(replaceSelectedLinkCardUrl(editor,target,linkCardUrlProposal(metadata,target.node.attrs.title)!,false,{...owner,...changes} as typeof owner)).toBe(false);expect(editor.getHTML()).toBe(before);
 });
 it.each(RESOURCE_IDS)('retains the actual native metadata resource %s',resource=>{
  const target=setup();expect(replaceSelectedLinkCardUrl(editor,target,linkCardUrlProposal(metadata,target.node.attrs.title)!,false,{...owner,resource})).toBe(true);
 });
 it.each(['new-node','selection','read-only','composing','bad-owner','mutated-proposal','same-url'] as const)('does not replace a %s target',kind=>{
  const target=setup(),proposal=linkCardUrlProposal(metadata,target.node.attrs.title)!;
  if(kind==='new-node')editor.view.dispatch(editor.state.tr.setNodeMarkup(target.pos,undefined,{...target.node.attrs,title:'새로운 수동 제목'}));
  if(kind==='selection')editor.commands.setTextSelection(1);if(kind==='read-only')editor.setEditable(false);if(kind==='composing')(editor.view as unknown as {input:{composing:boolean}}).input.composing=true;
  if(kind==='mutated-proposal')proposal.url='javascript:alert(1)';if(kind==='same-url')proposal.url=target.node.attrs.url;
  const before=editor.getHTML();expect(replaceSelectedLinkCardUrl(editor,target,proposal,false,kind==='bad-owner'?{...owner,version:'bad'}:owner)).toBe(false);expect(editor.getHTML()).toBe(before);
 });
});
