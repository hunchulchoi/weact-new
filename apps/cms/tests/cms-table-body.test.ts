// @vitest-environment node
import { createHash } from 'node:crypto';
import { parseFragment } from 'parse5';
import { describe,expect,it } from 'vitest';
import { convertNativeTables,isEditorTable } from '../src/server/cms-table-body';
import { prepareForEditor } from '../src/server/content-compatibility';

const cell=(text='<p>현장</p>',colspan=1,rowspan=1,tag='td')=>`<${tag} colspan="${colspan}" rowspan="${rowspan}">${text}</${tag}>`;
const table=(rows:string[]=[cell()+cell()])=>`<table><tbody>${rows.map(row=>`<tr>${row}</tr>`).join('')}</tbody></table>`;
const native=(body=table())=>`<!-- wp:table {"weactNextCms":1} -->\n<figure class="wp-block-table">${body}</figure>\n<!-- /wp:table -->`;
const wire=(body=table())=>body.replace('<table>','<table data-weact-table="1">').replaceAll('<br />','<br>');
const node=(html:string)=>parseFragment(html,{sourceCodeLocationInfo:true}).childNodes[0]!;
describe('marked table conversion and compatibility',()=>{
  it('converts a canonical table and keeps the original source SHA',()=>{
    const raw='<p>전</p>'+native()+'<p>후</p>';
    expect(convertNativeTables(raw)).toBe('<p>전</p>'+wire()+'<p>후</p>');
    const result=prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html).toContain('data-weact-table="1"');
    expect(result.html).not.toContain('wp:table');
    expect(result.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
  });
  it('accepts strict wire tables and survives another compatibility pass',()=>{
    expect(isEditorTable(node(wire()))).toBe(true);
    const result=prepareForEditor(wire());
    expect(result.compatibility.editable).toBe(true);
    expect(prepareForEditor(result.html).compatibility.editable).toBe(true);
  });
  it('preserves paragraphs, marks, Unicode and literal entity text',()=>{
    const text='<p>한글 &amp;amp; &lt;text&gt; &quot; &#039; 😀<strong>굵게</strong><em><u><s>취소</s></u></em><br />다음</p><p></p>';
    const raw=native(table([cell(text,1,1,'th')]));
    expect(convertNativeTables(raw)).toBe(wire(table([cell(text,1,1,'th')])));
    expect(prepareForEditor(raw).compatibility.editable).toBe(true);
  });
  it.each([
    [cell('<p>a</p>',2)+cell('<p>b</p>'),cell('<p>c</p>')+cell('<p>d</p>')+cell('<p>e</p>')],
    [cell('<p>a</p>',1,2)+cell(),cell()],
    [cell('<p>a</p>',2,2),''],
  ])('validates rectangular rowspan and colspan geometry',(...rows)=>{
    const body=table(rows);
    expect(convertNativeTables(native(body))).toBe(wire(body));
    expect(prepareForEditor(native(body)).compatibility.editable).toBe(true);
  });
  it.each([1,50])('accepts %i rows',count=>{
    expect(prepareForEditor(native(table(Array.from({length:count},()=>cell())))).compatibility.editable).toBe(true);
  });
  it.each([1,20])('accepts %i logical columns',count=>{
    expect(prepareForEditor(native(table([Array.from({length:count},()=>cell()).join('')]))).compatibility.editable).toBe(true);
  });
  it('accepts 1000 physical cells at the row and column limits',()=>{
    expect(prepareForEditor(native(table(Array.from({length:50},()=>cell().repeat(20))))).compatibility.editable).toBe(true);
  });
  it.each([
    ['no rows',table([])],['51 rows',table(Array.from({length:51},()=>cell()))],
    ['21 columns',table([cell().repeat(21)])],['hole',table([cell()+cell(),cell()])],
    ['rowspan overflow',table([cell('<p>a</p>',1,2)])],
    ['overlap',table([cell()+cell('<p>a</p>',1,2),cell('<p>b</p>',2)])],
    ['zero span',table([cell().replace('colspan="1"','colspan="0"')])],
    ['large span',table([cell().replace('colspan="1"','colspan="21"')])],
    ['leading zero',table([cell().replace('colspan="1"','colspan="01"')])],
    ['missing span',table([cell().replace(' rowspan="1"','')])],
    ['colwidth',table([cell().replace('colspan="1"','colwidth="100" colspan="1"')])],
    ['style',table([cell().replace('colspan="1"','style="color:red" colspan="1"')])],
    ['bare text',table([cell('bare')])],['no paragraph',table([cell('')])],
    ['link',table([cell('<p><a href="https://example.com">x</a></p>')])],
    ['image',table([cell('<p><img src="x"></p>')])],['nested table',table([cell(table())])],
    ['list',table([cell('<ul><li>x</li></ul>')])],['comment',table([cell('<p>x<!-- hidden --></p>')])],
    ['shortcode',table([cell('<p>[gallery]</p>')])],['control',table([cell('<p>bad\rtext</p>')])],
    ['thead',table().replace('<tbody>','<thead>').replace('</tbody>','</thead>')],
    ['caption',table().replace('<tbody>','<caption>x</caption><tbody>')],
  ])('protects invalid table %s',(_name,body)=>{
    const raw=native(body);
    expect(convertNativeTables(raw)).toBe(raw);
    expect(prepareForEditor(raw).compatibility.editable).toBe(false);
    expect(prepareForEditor(wire(body)).compatibility.editable).toBe(false);
  });
  it.each([
    ['unmarked',(raw:string)=>raw.replace('{"weactNextCms":1}','{}')],
    ['duplicate marker',(raw:string)=>raw.replace('{"weactNextCms":1}','{"weactNextCms":1,"weactNextCms":1}')],
    ['extra metadata',(raw:string)=>raw.replace('{"weactNextCms":1}','{"weactNextCms":1,"x":2}')],
    ['noncanonical JSON',(raw:string)=>raw.replace('{"weactNextCms":1}','{"weactNextCms": 1}')],
    ['extra wrapper',(raw:string)=>raw.replace('class="wp-block-table"','class="wp-block-table" style="x"')],
    ['missing close',(raw:string)=>raw.replace('<!-- /wp:table -->','')],
    ['wrong slash',(raw:string)=>raw.replace('<p>현장</p>','<p>현장<br></p>')],
    ['reversed spans',(raw:string)=>raw.replace('colspan="1" rowspan="1"','rowspan="1" colspan="1"')],
    ['duplicate attribute',(raw:string)=>raw.replace('colspan="1"','colspan="1" colspan="1"')],
    ['repaired cell',(raw:string)=>raw.replace('</td>','')],
    ['extra whitespace',(raw:string)=>raw.replace('<tbody>','<tbody>\n')],
  ])('does not convert noncanonical native %s',(_name,mutate)=>{
    const raw=mutate(native());
    expect(convertNativeTables(raw)).toBe(raw);
    expect(prepareForEditor(raw).compatibility.editable).toBe(false);
  });
  it('keeps all legacy bare tables and unmarked core/table read-only',()=>{
    for(const raw of [table(),native().replace('{"weactNextCms":1}',''),'<table><tr><td>old</td></tr></table>']) {
      const result=prepareForEditor(raw);
      expect(result.compatibility.editable).toBe(false);
      expect(result.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
    }
  });
  it('rejects nesting, invalid wire markers and parser repairs',()=>{
    for(const raw of ['<div>'+wire()+'</div>',wire().replace('data-weact-table="1"','data-weact-table="2"'),wire().replace('data-weact-table="1"','data-weact-table="1" data-weact-table="1"'),wire().replace('</td>',''),wire().replace('</table>','')]) {
      expect(prepareForEditor(raw).compatibility.editable).toBe(false);
    }
  });
  it.each(['<tbody>discarded','<tr>discarded'])('rejects foster-parented wire text in %s',replacement=>{
    const raw=wire().replace(replacement.startsWith('<tbody>')?'<tbody>':'<tr>',replacement);
    expect(prepareForEditor(raw).compatibility.editable).toBe(false);
  });
  it.each([32,33])('bounds inline mark nesting at depth %i',depth=>{
    const text='<p>'+'<strong>'.repeat(depth)+'text'+'</strong>'.repeat(depth)+'</p>';
    expect(prepareForEditor(native(table([cell(text)]))).compatibility.editable).toBe(depth<=32);
  });
  it('rejects omitted tbody, unquoted spans and wire attributes in a different order',()=>{
    for(const raw of [wire().replace('<tbody>','').replace('</tbody>',''),wire().replace('colspan="1"','colspan=1'),wire().replace('colspan="1" rowspan="1"','rowspan="1" colspan="1"')])expect(prepareForEditor(raw).compatibility.editable).toBe(false);
  });
  it('rejects decoded controls and ill-formed Unicode',()=>{
    for(const text of ['<p>&#13;</p>','<p>&#0;</p>','<p>\ud800</p>'])expect(prepareForEditor(wire(table([cell(text)]))).compatibility.editable).toBe(false);
  });
  it.each(['&NotEqualTilde;','&copy;','&amp','&unknown;','bare & value','&#128;','&#x80;','&#x9F;','&#xD800;','&#0;','&#xFDD0;','&#xFFFF;','&#x110000;'])('restricts entity syntax to the shared parser repertoire: %s',entity=>{
    expect(prepareForEditor(wire(table([cell(`<p>${entity}</p>`)]))).compatibility.editable).toBe(false);
  });
  it.each(['&amp;','&lt;','&gt;','&quot;','&apos;','&nbsp;','&#39;','&#x1F600;','&#9;','&#10;','&amp;NotEqualTilde;'])('accepts common serialized entities and safe Unicode scalars: %s',entity=>{
    expect(prepareForEditor(wire(table([cell(`<p>${entity}</p>`)]))).compatibility.editable).toBe(true);
  });
  it('does not lose marked identity when other content remains protected',()=>{
    const result=prepareForEditor(native()+'<!-- private metadata -->');
    expect(result.compatibility.editable).toBe(false);
    expect(result.html).toContain('data-weact-table="1"');
  });
});
