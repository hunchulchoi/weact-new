// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {compareRevisionText} from '@/lib/revision-comparison';
describe('bounded linear read-only revision text comparison',()=>{
 it('compares Korean title and decoded body without returning HTML/URLs/media authority',()=>{
  const result=compareRevisionText({title:'현재',html:'<p>구조 &amp; 소식 <b>현재</b></p>'},{title:'이전',html:'<p>구조 &amp; 소식 <b>이전</b></p>'});
  expect(result.title).toMatchObject({current:'현재',historical:'이전',changed:true});expect(result.body).toMatchObject({current:'구조 & 소식 현재',historical:'구조 & 소식 이전',changed:true});expect(result.body.currentSegments).toEqual([{text:'구조 & 소식 ',changed:false},{text:'현재',changed:true}]);expect(result.limited).toBe(false);
 });
 it('treats format-only differences as identical extracted text and marks that boundary',()=>{
  const result=compareRevisionText({title:'같음',html:'<p><strong>같은 글</strong></p>'},{title:'같음',html:'<p>같은 글</p>'});expect(result.title.changed).toBe(false);expect(result.body.changed).toBe(false);expect(result.body.currentSegments).toEqual([{text:'같은 글',changed:false}]);
 });
 it('drops active/hidden embedded content without browser parsing or network',()=>{
  const html='<script>SECRET_SCRIPT</script><style>SECRET_STYLE</style><iframe src="https://evil/">SECRET_FRAME</iframe><img src="https://evil/image" alt="SECRET_ALT"><svg><text>SECRET_SVG</text></svg><template>SECRET_TEMPLATE</template><p>&lt;img src=&quot;literal&quot;&gt;</p>';
  const result=compareRevisionText({title:'제목',html},{title:'제목',html:'<p>다름</p>'});expect(result.body.current).toBe('<img src="literal">');expect(JSON.stringify(result)).not.toMatch(/SECRET|https:|iframe|script/);
 });
 it('keeps paragraph, caption, list and table cell order in extracted text',()=>{
  const html='<p>첫째</p><figure><img src="evil"><figcaption>설명</figcaption></figure><ul><li>하나</li><li>둘</li></ul><table><tr><td>가</td><td>나</td></tr></table>';const result=compareRevisionText({title:'제목',html},{title:'제목',html});expect(result.body.current).toBe('첫째\n설명\n하나\n둘\n가\t나');
 });
 it('uses common prefix/suffix once, including whole Unicode scalar changes',()=>{
  const result=compareRevisionText({title:'제목',html:'<p>🐕새글🐈</p>'},{title:'제목',html:'<p>🐕옛글🐈</p>'});expect(result.body.currentSegments).toEqual([{text:'🐕',changed:false},{text:'새',changed:true},{text:'글🐈',changed:false}]);expect(result.body.historicalSegments).toEqual([{text:'🐕',changed:false},{text:'옛',changed:true},{text:'글🐈',changed:false}]);
 });
 it('limits both display sides to 500 lines explicitly while comparing complete bounded text',()=>{
  const current=Array.from({length:501},(_,i)=>'<p>'+i+'</p>').join(''),historical=current.replace('<p>500</p>','<p>달라짐</p>');const result=compareRevisionText({title:'제목',html:current},{title:'제목',html:historical});expect(result.limited).toBe(true);expect(result.body.changed).toBe(true);expect(result.body.current.split('\n')).toHaveLength(500);expect(result.body.historical).not.toContain('달라짐');
 });
 it('bounds a long single line without splitting Unicode scalars',()=>{
  const result=compareRevisionText({title:'제목',html:'<p>'+'🐕'.repeat(40000)+'</p>'},{title:'제목',html:'<p>기존</p>'});expect(result.limited).toBe(true);expect(new TextEncoder().encode(result.body.current).byteLength).toBeLessThanOrEqual(128*1024);expect(result.body.current.isWellFormed()).toBe(true);
 });
 it.each(['\ud800','x'.repeat(2*1024*1024+1)])('rejects malformed/oversize source without a partial comparison',html=>expect(()=>compareRevisionText({title:'제목',html},{title:'제목',html:'기존'})).toThrow());
 it('accepts an exact 2MiB source and makes only an explicit bounded display',()=>{
  const result=compareRevisionText({title:'제목',html:'x'.repeat(2*1024*1024)},{title:'제목',html:'기존'});expect(result.body.changed).toBe(true);expect(result.limited).toBe(true);expect(result.body.current).toHaveLength(128*1024);
 });
});
