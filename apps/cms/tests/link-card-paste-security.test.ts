import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {Editor,type JSONContent} from '@tiptap/core';
import {TextSelection,NodeSelection} from '@tiptap/pm/state';
import {buildExtensions} from '../src/lib/editor/extensions';
import {handleCmsLinkCardPaste} from '../src/lib/editor/cms-link-card-paste';

const URL='https://weactkorea.org/news?a=1&b=2';
const VIDEO='https://www.youtube.com/watch?v=AbCdEfGhI_1';
const editors:Editor[]=[];
let fetch:ReturnType<typeof vi.fn>;
beforeEach(()=>{fetch=vi.fn(()=>{throw new Error('Static paste must not fetch');});vi.stubGlobal('fetch',fetch);});
afterEach(()=>{editors.splice(0).forEach(editor=>editor.destroy());expect(fetch).not.toHaveBeenCalled();vi.unstubAllGlobals();});
function editor(content:string|JSONContent='<p></p>'):Editor {
  const value=new Editor({extensions:buildExtensions(),content});editors.push(value);value.commands.setTextSelection(1);return value;
}
function clipboard(text=URL,options:{html?:string;types?:string[];files?:File[];fileItem?:boolean;missing?:boolean}={}) {
  const event={clipboardData:options.missing?null:{
    getData:(type:string)=>type==='text/plain'?text:type==='text/html'?options.html??'':'',
    types:options.types??(options.html?['text/plain','text/html']:['text/plain']),
    files:options.files??[],items:options.fileItem?[{kind:'file',type:'image/png'}]:[{kind:'string',type:'text/plain'}],
  },preventDefault:vi.fn(),defaultPrevented:false};
  return event as unknown as ClipboardEvent;
}
function refused(value:Editor,event:ClipboardEvent,allowed=true) {
  const json=value.getJSON(),html=value.getHTML(),selection=value.state.selection.toJSON();
  expect(handleCmsLinkCardPaste(value.view,event,allowed)).toBe(false);
  expect(value.getJSON()).toEqual(json);expect(value.getHTML()).toBe(html);
  expect(value.state.selection.toJSON()).toEqual(selection);
  expect(event.preventDefault).not.toHaveBeenCalled();
}
function cards(count:number):JSONContent[] {
  return Array.from({length:count},()=>({type:'cmsLinkCard',attrs:{url:URL,title:'보존할 소식'}}));
}

describe('URL-only static card paste security and default-paste preservation',()=>{
  it.each([
    [URL,URL],
    ['https://youtu.be/AbCdEfGhI_1?t=5',VIDEO],
    ['https://m.youtube.com/shorts/AbCdEfGhI_1',VIDEO],
    ['https://weactkorea.org/소식','https://weactkorea.org/%EC%86%8C%EC%8B%9D'],
  ])('creates one canonical card and a fresh typing paragraph for %s',(input,canonical)=>{
    const value=editor(),event=clipboard(input);
    expect(handleCmsLinkCardPaste(value.view,event)).toBe(true);
    expect(value.getJSON().content?.map(node=>node.type)).toEqual(['cmsLinkCard','paragraph']);
    expect(value.state.doc.firstChild?.attrs).toEqual({url:canonical,title:canonical,description:null,fetchedAt:null,thumbnail:null});
    expect(value.state.doc.lastChild?.content.size).toBe(0);
    expect(value.state.selection).toBeInstanceOf(TextSelection);
    expect(value.state.selection.$from.depth).toBe(1);
    expect(value.state.selection.$from.parent.type.name).toBe('paragraph');
    expect(value.view.dom.querySelectorAll('img,iframe,video')).toHaveLength(0);
    expect(value.view.dom.querySelector('strong')?.textContent).toBe(canonical);
  });

  it.each([
    '', ' ', URL+'\n', '\n'+URL, URL+'\r\n', URL+'\n'+URL,
    '소식 '+URL, URL+' 소식', '<'+URL+'>', ' '+URL, URL+' ', URL+'\t',
    'http://weactkorea.org/news','javascript:alert(1)','data:text/html,hello',
    '//weactkorea.org/news','/news','https://actor:secret@weactkorea.org/news',
    'https://weactkorea.org:443/news','https://weactkorea.org:8443/news',
    URL+'#',URL+'#section','https://weactkorea.org\\@attacker.org/news',
    'https://127.0.0.1/news','https://127.1/news','https://2130706433/news',
    'https://0x7f000001/news','https://0177.0.0.1/news','https://[::1]/news',
    'https://localhost/news','https://singlelabel/news','https://bad-.org/news',
    'https://private.local/news','https://private.internal/news','https://private.test/news',
    'https://private.invalid/news','https://private.example/news',
    'https://weactkorea.org/%0a','https://weactkorea.org/%5c','https://weactkorea.org/%',
    'https://youtu.be/not-valid','https://youtu.be/AbCdEfGhI_1/extra',
    'https://www.youtube.com/channel/AbCdEfGhI_1',
    VIDEO+'&v=AbCdEfGhI_1',
    'https://weactkorea.org/?q=[gallery]',
    'https://weactkorea.org/'+'x'.repeat(2048), '\ud800',
  ])('leaves unsupported plaintext untouched for default paste: %j',text=>{
    refused(editor(),clipboard(text));
  });

  it.each([
    {html:'<a href="https://weactkorea.org/news">소식</a>'},
    {html:'<script>alert(1)</script>'},
    {html:'<img src="https://attacker.org/pixel" onerror="alert(1)">'},
    {html:' ',types:['text/plain','text/html']},
    {html:'',types:['text/plain','text/html']},
    {types:['text/plain','Files']},
    {files:[new File(['x'],'image.png',{type:'image/png'})]},
    {fileItem:true},
    {missing:true},
  ])('does not intercept rich HTML/files or absent clipboard %#',options=>{
    refused(editor(),clipboard(URL,options));
  });

  it('keeps caller edit/busy gates authoritative and does not queue deferred insertion',()=>{
    const value=editor(),event=clipboard();refused(value,event,false);
    expect(value.state.doc.childCount).toBe(1);
    value.setEditable(false);refused(value,clipboard());
  });

  it('does not convert during native composition or after it ends without a new paste',()=>{
    const value=editor();Object.defineProperty(value.view,'composing',{configurable:true,value:true});
    try{refused(value,clipboard());}finally{delete (value.view as unknown as {composing?:boolean}).composing;}
    expect(value.state.doc.firstChild?.type.name).toBe('paragraph');
    expect(value.state.doc.firstChild?.content.size).toBe(0);
  });

  it('does not bypass an inert workspace even when editor.isEditable is still true',()=>{
    const value=editor(),host=document.createElement('div');host.setAttribute('inert','');host.append(value.view.dom);
    document.body.append(host);try{refused(value,clipboard());}finally{host.remove();}
  });

  it('preserves empty paragraph formatting through conversion, undo, and redo',()=>{
    const value=editor('<p style="text-align:center"></p>'),before=value.getJSON(),attrs={...value.state.doc.firstChild!.attrs};
    expect(handleCmsLinkCardPaste(value.view,clipboard())).toBe(true);
    expect(value.state.doc.lastChild!.attrs).toEqual(attrs);
    const converted=value.getJSON();
    expect(value.commands.undo()).toBe(true);expect(value.getJSON()).toEqual(before);
    expect(value.commands.redo()).toBe(true);expect(value.getJSON()).toEqual(converted);
  });

  it('handles the same clipboard event only once, without queueing another card',()=>{
    const value=editor(),event=clipboard();expect(handleCmsLinkCardPaste(value.view,event)).toBe(true);
    const json=value.getJSON();expect(handleCmsLinkCardPaste(value.view,event)).toBe(true);
    expect(value.getJSON()).toEqual(json);
    expect(value.state.doc.childCount).toBe(2);
  });

  it.each(['<p>기존 본문</p>','<h2></h2>','<blockquote><p></p></blockquote>',
    '<ul><li><p></p></li></ul>',
    '<table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="1"><p></p></td></tr></tbody></table>'])('preserves nonempty, nonparagraph, or nested context: %s',content=>{
    const value=editor(content);
    let pos:number|undefined;
    if(content.startsWith('<h2>'))pos=1;
    else value.state.doc.descendants((node,offset)=>{if(pos===undefined && node.type.name==='paragraph')pos=offset+1;});
    value.commands.setTextSelection(pos??1);refused(value,clipboard());
  });

  it('does not replace a nonempty text selection',()=>{
    const value=editor('<p>기존 본문</p>');value.commands.setTextSelection({from:1,to:3});refused(value,clipboard());
  });
  it('does not replace an atom NodeSelection',()=>{
    const value=editor({type:'doc',content:[...cards(1),{type:'paragraph'}]});
    value.view.dispatch(value.state.tr.setSelection(NodeSelection.create(value.state.doc,0)));refused(value,clipboard());
  });
  it('allows the hundredth card while preserving all existing nodes and surrounding prose',()=>{
    const value=editor({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'앞 본문'}]},...cards(99),{type:'paragraph'},{type:'paragraph',content:[{type:'text',text:'뒤 본문'}]}]});
    const before=value.getJSON().content!;
    const pos=value.state.doc.child(0).nodeSize+99+1;value.commands.setTextSelection(pos);
    expect(handleCmsLinkCardPaste(value.view,clipboard())).toBe(true);
    const after=value.getJSON().content!;
    expect(after.slice(0,100)).toEqual(before.slice(0,100));
    expect(after.slice(-1)).toEqual(before.slice(-1));
    expect(after.filter(node=>node.type==='cmsLinkCard')).toHaveLength(100);
  });
  it('keeps the full document unchanged when the card budget is exhausted',()=>{
    const value=editor({type:'doc',content:[...cards(100),{type:'paragraph'}]});value.commands.setTextSelection(101);refused(value,clipboard());
  });
  it('uses the canonical URL title bound instead of silently truncating it',()=>{
    const base='https://weactkorea.org/';const exact=base+'x'.repeat(300-base.length);
    const value=editor();expect(handleCmsLinkCardPaste(value.view,clipboard(exact))).toBe(true);
    expect(value.state.doc.firstChild?.attrs.title).toBe(exact);
    refused(editor(),clipboard(exact+'x'));
    // Unicode expansion during serialization also counts toward the canonical title limit.
    refused(editor(),clipboard(base+'가'.repeat(40)));
  });

  it('converts through the installed handlePaste plugin, not just the pure helper',()=>{
    const value=editor();expect(value.view.pasteText(URL,clipboard())).toBe(true);
    expect(value.state.doc.firstChild?.type.name).toBe('cmsLinkCard');
    expect(value.state.doc.firstChild?.attrs).toEqual({url:URL,title:URL,description:null,fetchedAt:null,thumbnail:null});
    expect(value.state.doc.childCount).toBe(2);
  });

  it.each(['https://127.0.0.1/news',URL])('default paste replaces the selected text with plain URL instead of rewriting it as a link: %s',input=>{
    const value=editor('<p>기존 본문</p>');
    value.commands.setTextSelection({from:1,to:value.state.doc.firstChild!.nodeSize-1});
    expect(value.view.pasteText(input,clipboard(input))).toBe(true);
    expect(value.state.doc.textContent).toBe(input);
    expect(value.state.doc.firstChild?.type.name).toBe('paragraph');
    value.state.doc.descendants(node=>{expect(node.marks.map(mark=>mark.type.name)).not.toContain('link');});
    expect(value.view.dom.querySelectorAll('aside[data-weact-link-card]')).toHaveLength(0);
  });

  it('default paste into existing prose retains the exact URL text and original surrounding text',()=>{
    const value=editor('<p>앞 뒤</p>');value.commands.setTextSelection(3);
    const input='https://private.local/news';expect(value.view.pasteText(input,clipboard(input))).toBe(true);
    expect(value.state.doc.textContent).toBe('앞 '+input+'뒤');
    expect(value.state.doc.childCount).toBe(1);
    value.state.doc.descendants(node=>{expect(node.marks.map(mark=>mark.type.name)).not.toContain('link');});
  });
});
