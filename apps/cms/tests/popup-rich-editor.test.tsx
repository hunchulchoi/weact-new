import {beforeAll,describe,expect,it,vi} from 'vitest';
import {render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {PopupRichEditor} from '@/components/PopupRichEditor';
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;window.Element.prototype.getClientRects=function(){return{item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]} as unknown as DOMRectList};document.elementFromPoint=()=>null;});
describe('popup rich editor image insertion',()=>{
 it('keeps a selected existing photo and adds the newly uploaded photo after it',async()=>{
  const popup='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',old='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',next='cccccccc-cccc-4ccc-8ccc-cccccccccccc',sha='d'.repeat(64),oldSrc=`/api/cms/popup-media/${old}?variant=detail_960&sha=${sha}`;
  const change=vi.fn(),ensureSaved=vi.fn();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({assetId:next,variants:{detail_960:{sha256:sha}}},{status:201})));
  render(<PopupRichEditor html={`<p style="text-align:center"><strong>안내</strong></p><img src="${oldSrc}" alt="기존 사진">`} plain="안내" popupId={popup} disabled={false} onChange={change} onEnsureSaved={ensureSaved} onBusyChange={()=>{}}/>);
  await waitFor(()=>expect(document.querySelector('.ProseMirror img')).toBeTruthy());
  const editor=(document.querySelector('.ProseMirror') as HTMLElement&{editor:Editor}).editor;let position=0;editor.state.doc.descendants((node,pos)=>{if(node.type.name==='image')position=pos;});editor.commands.setNodeSelection(position);
  await userEvent.upload(screen.getByLabelText('팝업 본문 사진'),new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'새 사진.png',{type:'image/png'}));
  await waitFor(()=>expect(document.querySelectorAll('.ProseMirror img')).toHaveLength(2));
  expect([...document.querySelectorAll('.ProseMirror img')].map(n=>n.getAttribute('src'))).toEqual([oldSrc,`/api/cms/popup-media/${next}?variant=detail_960&sha=${sha}`]);expect(change.mock.calls.at(-1)?.[0]).toContain(next);expect(change.mock.calls.at(-1)?.[0]).toContain(old);expect(ensureSaved).not.toHaveBeenCalled();
 });
});
