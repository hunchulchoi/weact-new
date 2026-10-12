import {expect,it} from 'vitest';
import {Editor} from '@tiptap/core';
import {buildExtensions} from '@/lib/editor/extensions';
import {restoreLegacyStoryEditorBody} from '@/server/legacy-story-paragraphs';
import {prepareForEditor} from '@/server/content-compatibility';
import {legacyEditorImageUrl} from '@/lib/legacy-editor-image';
import layouts from '@/server/data/legacy-story-paragraphs.json';
import fixture from './fixtures/legacy-story-flat-body.json';
const context={resource:'stories.rescue',id:'legacy:7f2c1dd0-ee14-4f91-86b9-e403868d0579'};
const images=(layouts as Record<string,{images:{before:number;sourceUrl:string}[]}>)[fixture.sourceUrl]!.images;
const references=images.map(i=>({source_url:i.sourceUrl,alt_text:'현장 사진',rights_status:'pending'}));
it('shows all six photos in original order, preserves five paragraphs and survives an actual Tiptap save round trip',()=>{
 const html=restoreLegacyStoryEditorBody(fixture.html,fixture.sourceUrl,context,references);
 const ready=prepareForEditor(html,context);expect(ready.compatibility.editable).toBe(true);
 const editor=new Editor({extensions:buildExtensions(),content:ready.html});
 expect(editor.view.dom.querySelectorAll('img')).toHaveLength(6);
 expect([...editor.view.dom.children].map(e=>e.tagName)).toEqual(['IMG','IMG','IMG','P','IMG','IMG','IMG','P','P','P','P']);
 const saved=prepareForEditor(editor.getHTML().replace('산불','수정한 산불'),context);
 expect(saved.compatibility.editable).toBe(true);expect(saved.html.match(/<img /g)).toHaveLength(6);expect(saved.html).toContain('수정한 산불');
 editor.commands.setContent(saved.html);expect(editor.view.dom.querySelectorAll('img')).toHaveLength(6);expect(editor.view.dom.querySelectorAll('p')).toHaveLength(5);editor.destroy();
});
it('keeps article text intact and excludes absent/rejected references',()=>{
 const edited=fixture.html.replace('산불','수정한 산불');expect(restoreLegacyStoryEditorBody(edited,fixture.sourceUrl,context,references)).toContain(edited);
 expect(restoreLegacyStoryEditorBody(fixture.html,fixture.sourceUrl,context,[])).not.toContain('<img');
 expect(restoreLegacyStoryEditorBody(fixture.html,fixture.sourceUrl,context,references.map(r=>({...r,rights_status:'rejected'})))).not.toContain('<img');
});
it('rejects foreign owners, resources, external images and additional image attributes',()=>{
 const src=legacyEditorImageUrl(context,0);expect(prepareForEditor(`<img src="${src.replaceAll('&','&amp;')}" alt="사진">`,context).compatibility.editable).toBe(true);
 for(const image of [`<img src="https://evil.test/photo.jpg" alt="사진">`,`<img src="${src}" alt="사진" onerror="alert(1)">`,`<img src="${legacyEditorImageUrl({...context,resource:'stories.press'},0)}" alt="사진">`,`<img src="${legacyEditorImageUrl({...context,id:'legacy:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'},0)}" alt="사진">`])expect(prepareForEditor(image,context).compatibility.editable).toBe(false);
});
