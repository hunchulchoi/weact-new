import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { buildExtensions } from '../src/lib/editor/extensions';
import { cmsPhotoAttrsFromAsset, moveCmsPhoto } from '../src/lib/editor/cms-photo';
import type { CmsMediaLibraryItem } from '../src/contracts/media-library';
const identity={resource:'stories.rescue',id:'wp:10',attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};
const asset:CmsMediaLibraryItem={id:3,alt:'동물 < & " 설명',caption:'치료 < & " 소식',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};
const attrs=()=>cmsPhotoAttrsFromAsset(asset,{resource:identity.resource,id:identity.id});
const editors:Editor[]=[];
const editor=(content:string|object)=>{const e=new Editor({extensions:buildExtensions(),content});editors.push(e);return e;};
afterEach(()=>{for(const e of editors)e.destroy();editors.length=0;});
describe('canonical CMS photo atom',()=>{
  it('serializes only the exact wire figure/image/plain caption attributes',()=>{
    const e=editor({type:'doc',content:[{type:'cmsPhoto',attrs:attrs()}]});const html=e.getHTML();
    const dom=new DOMParser().parseFromString(html,'text/html');const figure=dom.body.firstElementChild!;
    expect([...figure.attributes].map(a=>[a.name,a.value])).toEqual([['data-weact-photo','1'],['data-attachment','3'],['data-uuid',identity.uuid],['data-version','1'],['data-sha',identity.sha]]);
    expect([...figure.children].map(e=>e.tagName)).toEqual(['IMG','FIGCAPTION']);const img=figure.children[0]!;
    expect([...img.attributes].map(a=>[a.name,a.value])).toEqual([['src',attrs().src],['alt',asset.alt]]);
    expect(figure.children[1]!.attributes.length).toBe(0);expect(figure.children[1]!.textContent).toBe(asset.caption);expect(html).toContain('&lt;');expect(html).not.toMatch(/class=|style=|width=|height=|_wpnonce|originals/);
    const reopened=editor(html);expect(reopened.getJSON().content?.[0]).toEqual(e.getJSON().content?.[0]);
  });
  it('always includes empty caption/alt fields and preserves atom identity',()=>{
    const a={...attrs(),alt:'',caption:''};const e=editor({type:'doc',content:[{type:'cmsPhoto',attrs:a}]});expect(e.getHTML()).toContain('alt=""');expect(e.getHTML()).toContain('<figcaption></figcaption>');expect(e.state.doc.firstChild?.isAtom).toBe(true);
  });
  it('requires asset identity and canonical owner/resource binding before insertion',()=>{
    for(const bad of [{...asset,id:4},{...asset,image:{...asset.image,variant:'detail_1600'}},{...asset,image:{...asset.image,id:'wp:11'}},{...asset,image:{...asset.image,sha:'A'.repeat(64)}},{...asset,caption:'x'.repeat(4001)},{...asset,alt:'x'.repeat(2001)}])
      expect(()=>cmsPhotoAttrsFromAsset(bad as CmsMediaLibraryItem,{resource:identity.resource,id:identity.id})).toThrow();
    expect(()=>cmsPhotoAttrsFromAsset(asset,{resource:'stories.press',id:identity.id})).toThrow();
  });
  it('uses the backend plain-text limits for both caption and alt',()=>{
    for(const text of ['line\rbreak','\ud800','\udfff','[gallery]','[/caption]','[weact-photo id=3]']) {
      for(const key of ['alt','caption']) expect(()=>cmsPhotoAttrsFromAsset({...asset,[key]:text},{resource:identity.resource,id:identity.id})).toThrow();
    }
    const safe={...asset,alt:'동물\t설명 😀',caption:'첫 줄\n다음 줄 [일반 안내]'};
    const e=editor({type:'doc',content:[{type:'cmsPhoto',attrs:cmsPhotoAttrsFromAsset(safe,identity)}]});
    expect(e.getHTML()).toContain('첫 줄\n다음 줄');
  });
  it('rejects forged/malformed figures without flattening their inner image into a default image',()=>{
    const e=editor({type:'doc',content:[{type:'cmsPhoto',attrs:attrs()}]});const wire=e.getHTML();
    for(const bad of [wire.replace('data-attachment="3"','data-attachment="4"'),wire.replace('data-version="1"','data-version="01"'),wire.replace('data-weact-photo="1"','data-weact-photo="2"'),wire.replace('<figure ','<figure class="foreign" '),wire.replace('<img ','<img width="640" '),wire.replace('<figcaption>','<figcaption><strong>'),wire.replace('<figcaption>','<figcaption><em>').replace('</figcaption>','</em></figcaption>'),wire.replace('detail_960','card_320'),wire.replace(/<figcaption>.*?<\/figcaption>/,''),wire.replace('data-sha="'+identity.sha+'"','data-sha="'+'c'.repeat(64)+'"')]) {
      const parsed=editor(bad);expect(parsed.getJSON().content?.some(n=>n.type==='cmsPhoto'||n.type==='image'),bad).toBe(false);
    }
  });
  it('moves and removes selected photos in document order without dropping neighboring prose',()=>{
    const next={...attrs(),attachment:4,src:attrs().src.replace('attachment=3','attachment=4'),caption:'두 번째'};
    const e=editor({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'원래 본문'}]},{type:'cmsPhoto',attrs:attrs()},{type:'cmsPhoto',attrs:next}]});
    const pos=e.state.doc.child(0).nodeSize+e.state.doc.child(1).nodeSize;e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,pos)));
    expect(moveCmsPhoto(e,-1)).toBe(true);expect(e.getJSON().content?.filter(n=>n.type==='cmsPhoto').map(n=>n.attrs?.attachment)).toEqual([4,3]);expect(e.getText()).toContain('원래 본문');
    expect(moveCmsPhoto(e,1)).toBe(true);expect(e.getJSON().content?.filter(n=>n.type==='cmsPhoto').map(n=>n.attrs?.attachment)).toEqual([3,4]);
    e.commands.deleteSelection();expect(e.getJSON().content?.filter(n=>n.type==='cmsPhoto').map(n=>n.attrs?.attachment)).toEqual([3]);expect(e.getText()).toContain('원래 본문');
  });
});
