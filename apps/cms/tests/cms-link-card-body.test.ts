// @vitest-environment node
import {createHash} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {prepareForEditor} from '../src/server/content-compatibility';

const wire='<aside data-weact-link-card="1"><a href="https://news.khan.co.kr/article?id=12&amp;ref=weact"><strong>위액트 구조 소식 &amp; 활동</strong><span>news.khan.co.kr</span></a></aside>';
const native='<!-- wp:html {"weactNextCms":1,"weactLinkCard":1} -->\n<aside class="weact-link-card"><a href="https://news.khan.co.kr/article?id=12&amp;ref=weact" rel="noopener noreferrer"><strong>위액트 구조 소식 &amp; 활동</strong><span>news.khan.co.kr</span></a></aside>\n<!-- /wp:html -->';
describe('static link card canonical body',()=>{
  it('opens a marked native card for editing without losing source SHA',()=>{
    const raw='<p>현장 기록</p>'+native+'<p>감사합니다</p>';
    const prepared=prepareForEditor(raw);
    expect(prepared.compatibility.editable).toBe(true);
    expect(prepared.html).toBe('<p>현장 기록</p>'+wire+'<p>감사합니다</p>');
    expect(prepared.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(prepareForEditor(prepared.html).html).toBe(prepared.html);
    expect(prepareForEditor(prepared.html).compatibility.editable).toBe(true);
  });
  it('accepts the editor wire form and preserves the title and exact target',()=>{
    const prepared=prepareForEditor(wire);
    expect(prepared.compatibility.editable).toBe(true);
    expect(prepared.html).toBe(wire);
  });
  it.each([
    native.replace('"weactLinkCard":1','"weactLinkCard":2'),
    native.replace('"weactLinkCard":1','"weactLinkCard":1,"weactLinkCard":1'),
    native.replace('"weactLinkCard":1','"weactLinkCard": 1'),
    native.replace('<!-- /wp:html -->',''),
    native.replace('rel="noopener noreferrer"','rel="noopener"'),
    native.replace('class="weact-link-card"','class="weact-link-card" style="color:red"'),
    native.replace('</strong>',''),
    native.replace('news.khan.co.kr</span>','other.example.org</span>'),
    '<!-- wp:html -->\n<aside>legacy</aside>\n<!-- /wp:html -->',
    '<p>'+wire+'</p>',
    wire.replace('data-weact-link-card="1"','data-weact-link-card="1" onclick="evil()"'),
    wire.replace('<strong>','<strong style="color:red">'),
    wire.replace('https://news.khan.co.kr/article?id=12&amp;ref=weact','javascript:alert(1)'),
    wire.replace('https://news.khan.co.kr/article?id=12&amp;ref=weact','https://127.0.0.1/'),
    wire.replace('https://news.khan.co.kr/article?id=12&amp;ref=weact','https://news.khan.co.kr:443/'),
    wire.replace('위액트 구조 소식 &amp; 활동','[gallery]'),
  ])('protects malformed, unknown and unsafe card bytes',raw=>{
    expect(prepareForEditor(raw).compatibility.editable,raw).toBe(false);
    expect(prepareForEditor(raw).sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
  });
  it('protects more than 100 cards in one document',()=>{
    expect(prepareForEditor(wire.repeat(100)).compatibility.editable).toBe(true);
    expect(prepareForEditor(wire.repeat(101)).compatibility.editable).toBe(false);
  });
});
