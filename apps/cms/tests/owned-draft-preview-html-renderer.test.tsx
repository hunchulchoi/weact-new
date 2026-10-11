import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {OwnedDraftHtmlPreviewRenderer} from '../src/infrastructure/owned-draft-html-preview-renderer';
import {PublicRichBody} from '../src/components/PublicRichBody';

describe('owned draft HTML to safe structured preview renderer',()=>{
 it('projects supported editor structure into the same validated public display document',async()=>{
  const result=await new OwnedDraftHtmlPreviewRenderer().render('<h2>제목 <strong>강조</strong></h2><p>본문 <a href="https://example.org/path">링크</a><br>다음</p><ol start="3" type="a"><li><p>첫 항목</p></li></ol><hr>');
  expect(result).toEqual({document:{type:'doc',content:[
   {type:'heading',attrs:{level:2,textAlign:null},content:[{type:'text',text:'제목 '},{type:'text',text:'강조',marks:[{type:'bold'}]}]},
   {type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'본문 '},{type:'text',text:'링크',marks:[{type:'link',attrs:{href:'https://example.org/path'}}]},{type:'hardBreak'},{type:'text',text:'다음'}]},
   {type:'orderedList',attrs:{start:3,type:'a'},content:[{type:'listItem',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'첫 항목'}]}]}]},
   {type:'horizontalRule'}]},omittedMedia:0,omittedLinks:0});
 });

 it('drops script payloads and media grants while retaining ordinary safe copy',async()=>{
  const result=await new OwnedDraftHtmlPreviewRenderer().render('<p>앞<img src="https://evil.invalid/a.jpg" alt="비공개 사진">뒤</p><script>alert(1)</script><iframe src="https://evil.invalid"></iframe><a href="javascript:alert(1)">위험 링크</a>');
  expect(result.document.content).toEqual([{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'앞뒤'}]},{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'위험 링크'}]}]);
  expect(result).toMatchObject({omittedMedia:2,omittedLinks:1});
  expect(JSON.stringify(result)).not.toMatch(/evil\.invalid|alert|비공개 사진|javascript:/);
 });

 it('keeps only valid HTTP(S) links and applies nesting marks without executing source HTML',async()=>{
  const result=await new OwnedDraftHtmlPreviewRenderer().render('<p><b><i>기울고 굵게</i></b> <a href="//evil.invalid">상대링크</a></p>');
  expect(result.document.content).toEqual([{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'기울고 굵게',marks:[{type:'bold'},{type:'italic'}]},{type:'text',text:' '},{type:'text',text:'상대링크'}]}]);
  expect(result.omittedLinks).toBe(1);
 });

 it('renders the converted display structure as escaped React text without raw HTML',async()=>{
  const result=await new OwnedDraftHtmlPreviewRenderer().render('<p>&lt;script&gt;텍스트&lt;/script&gt;<img src="/private/key.webp"></p><script>bad()</script>');
  const html=renderToStaticMarkup(<PublicRichBody document={result.document}/>);
  expect(html).toContain('&lt;script&gt;텍스트&lt;/script&gt;');expect(html).not.toContain('<script>');expect(html).not.toContain('<img');
 });

 it('converts a rectangular table into the supported canonical table structure',async()=>{
  const result=await new OwnedDraftHtmlPreviewRenderer().render('<table><tbody><tr><th>A</th><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>');
  expect(result.document.content).toEqual([{type:'table',attrs:{weactNextCms:1},content:[
   {type:'tableRow',content:[{type:'tableHeader',attrs:{colspan:1,rowspan:1,colwidth:null},content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'A'}]}]},{type:'tableCell',attrs:{colspan:1,rowspan:1,colwidth:null},content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'B'}]}]}]},
   {type:'tableRow',content:[{type:'tableCell',attrs:{colspan:1,rowspan:1,colwidth:null},content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'C'}]}]},{type:'tableCell',attrs:{colspan:1,rowspan:1,colwidth:null},content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'D'}]}]}]},
  ]}]);
 });

 it.each(['<table><tr><td>A</td></tr><tr><td colspan="2">B</td></tr></table>','<p>\ud800</p>','x'.repeat(2097153)])('fails closed on malformed or oversized source %j',async html=>{
  await expect(new OwnedDraftHtmlPreviewRenderer().render(html)).rejects.toThrow();
 });
});
