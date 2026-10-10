// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {previewInput,previewHtml} from '@/server/content-preview-value';
import {prepareForEditor} from '@/server/content-compatibility';
const context={resource:'stories.rescue',id:'wp:12'},version='sha256:'+'a'.repeat(64);
const input={resource:context.resource,version,title:'구조 소식',html:'<p>저장 전 <strong>본문</strong></p>'};
const uuid='12345678-1234-4234-8234-123456789012',sha='b'.repeat(64);
const attrs={id:91,weactNextCms:1,uuid,version:1,sha};
const native='<!-- wp:image '+JSON.stringify(attrs)+' -->\n<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/12/91/'+uuid+'/v1/'+sha+'/detail_960.webp" alt="구조 동물" class="wp-image-91" /><figcaption>구조 현장</figcaption></figure>\n<!-- /wp:image -->';
describe('read-only supported content preview',()=>{
 it('plucks exact plain input and trims its title',()=>expect(previewInput({...input,title:'  구조 소식  '})).toEqual(input));
 it.each([{...input,actor:1},{...input,resource:'animals'},{...input,version:'v1'},{...input,title:'<b>x</b>'},{...input,title:'bad\u0000'},{...input,title:'[gallery]'},{...input,html:'\ud800'},{...input,title:'🐕'.repeat(301)}])('rejects malformed input',value=>expect(()=>previewInput(value)).toThrow());
 it('preserves supported text and disables every anchor',()=>{
  expect(previewHtml('<p>설명 <a href="https://weact.org/">링크</a></p>','<p>기존</p>',context).html).toBe('<p>설명 <a>링크</a></p>');
 });
 it('reuses marked table validation and retains cell text without media',()=>{
  const html='<table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="1"><p>표 내용</p></td></tr></tbody></table>';
  expect(previewHtml(html,'<p>기존</p>',context).html).toContain('<td colspan="1" rowspan="1"><p>표 내용</p></td>');
 });
 it('allows only currently referenced photos, omits binary URLs and retains captions',()=>{
  const wire=prepareForEditor(native,context).html,result=previewHtml(wire,native,context);
  expect(result.html).toContain('<span data-weact-preview-photo="0">사진 미리보기</span>');expect(result.html).toContain('<figcaption>구조 현장</figcaption>');
  expect(result.html).not.toMatch(/<img|src=|data-attachment|api\/cms\/media/);expect(result.references).toHaveLength(1);
  expect(result).toHaveProperty('photos',[{attachment:91,uuid,assetVersion:1,sha,index:0,alt:'구조 동물'}]);
 });
 it.each(['attachment','uuid','version','sha'])('rejects a foreign or pending %s photo identity',kind=>{
  let wire=prepareForEditor(native,context).html;
  if(kind==='attachment')wire=wire.replaceAll('91','92');if(kind==='uuid')wire=wire.replaceAll(uuid,'22345678-1234-4234-8234-123456789012');
  if(kind==='version')wire=wire.replace('data-version="1"','data-version="2"').replace('version=1','version=2');if(kind==='sha')wire=wire.replaceAll(sha,'c'.repeat(64));
  expect(()=>previewHtml(wire,native,context)).toThrow();
 });
 it.each(['<script>alert(1)</script>','<iframe src="https://evil/">x</iframe>','<img src="https://evil/image">','<p style="color:red">x</p>','<p onclick="x()">x</p>','<p><a href="javascript:alert(1)">x</a></p>','<p>unclosed','<table><tr><td>x</td></tr></table>','<!-- wp:html --><p>x</p><!-- /wp:html -->','<p>[gallery]</p>'])('refuses unsupported/repairable input rather than guessing',html=>expect(()=>previewHtml(html,'<p>기존</p>',context)).toThrow());
 it('refuses a protected original instead of treating its sanitized replacement as editable',()=>expect(()=>previewHtml(input.html,'<div class="legacy">기존</div>',context)).toThrow());
 it('refuses a repairable original before its sanitization can hide lost structure',()=>expect(()=>previewHtml(input.html,'<p>unclosed',context)).toThrow());
 it('preserves gallery captions while omitting every image',()=>{
  const original='<!-- wp:gallery {"weactNextCms":1} -->\n<figure class="wp-block-gallery has-nested-images">'+native+native+'</figure>\n<!-- /wp:gallery -->',wire=prepareForEditor(original,context).html;
  const result=previewHtml(wire,original,context);expect(result.references).toHaveLength(2);expect(result.html.match(/구조 현장/g)).toHaveLength(2);expect(result.html).not.toMatch(/<img|src=/);
  expect(result).toHaveProperty('photos',[{attachment:91,uuid,assetVersion:1,sha,index:0,alt:'구조 동물'},{attachment:91,uuid,assetVersion:1,sha,index:1,alt:'구조 동물'}]);
 });
 it('validates an owned card thumbnail and returns static card text without a URL',()=>{
  const photo=native.slice(native.indexOf('\n')+1,native.lastIndexOf('\n')).replace('<figcaption>구조 현장</figcaption>','<figcaption></figcaption>');
  const original='<!-- wp:html '+JSON.stringify({weactNextCms:1,weactLinkCard:3,thumbnail:attrs})+' -->\n<aside class="weact-link-card" data-fetched-at="2026-10-10T06:00:00.000Z">'+photo+'<a href="https://weact.org/" rel="noopener noreferrer"><strong>구조 현장</strong><span>weact.org</span><p>활동 설명</p></a></aside>\n<!-- /wp:html -->';
  const result=previewHtml(prepareForEditor(original,context).html,original,context);expect(result.references).toHaveLength(1);expect(result.html).toContain('활동 설명');expect(result.html).not.toMatch(/<img|src=|href=|data-attachment/);expect(result.html).toContain('data-weact-preview-photo="0"');
 });
 it('keeps the old identity references while bounding photos at one thousand',()=>{
  const wire=prepareForEditor(native,context).html;expect(previewHtml(wire.repeat(1000),native,context).references).toHaveLength(1000);
  expect(()=>previewHtml(wire.repeat(1001),native,context)).toThrow();
 });
 it('refuses caller-created placeholder markers and invalid photo alt metadata',()=>{
  const wire=prepareForEditor(native,context).html;
  expect(()=>previewHtml('<span data-weact-preview-photo="0">사진 미리보기</span>',native,context)).toThrow();
  for(const alt of ['x'.repeat(2001),'bad&#13;alt','[gallery]'])expect(()=>previewHtml(wire.replace('alt="구조 동물"','alt="'+alt+'"'),native,context)).toThrow();
 });
 it('returns decoded literal alt text only as metadata while preserving safe placeholder HTML',()=>{
  const wire=prepareForEditor(native,context).html.replace('alt="구조 동물"','alt="&lt;/span&gt;&lt;img src=&quot;evil&quot;&gt;&amp;🐕"');
  const result=previewHtml(wire,native,context);expect(result.photos[0]?.alt).toBe('</span><img src="evil">&🐕');expect(result.html).not.toMatch(/<img|src=|evil/);
 });
});
