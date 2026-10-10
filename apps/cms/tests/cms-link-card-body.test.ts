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

describe('persisted v2 metadata canonical body',()=>{
 const time='2026-10-10T06:00:00.000Z';
 const wireV2=(description:string|null='구조 &amp; 가')=>`<aside data-weact-link-card="2" data-fetched-at="${time}"><a href="https://weact.org/"><strong>위액트</strong><span>weact.org</span>${description===null?'':`<p>${description}</p>`}</a></aside>`;
 const nativeV2=(description:string|null='구조 &amp; 가')=>`<!-- wp:html {"weactNextCms":1,"weactLinkCard":2} -->\n<aside class="weact-link-card" data-fetched-at="${time}"><a href="https://weact.org/" rel="noopener noreferrer"><strong>위액트</strong><span>weact.org</span>${description===null?'':`<p>${description}</p>`}</a></aside>\n<!-- /wp:html -->`;
 it.each(['구조 &amp; 가',null])('opens native v2 preserving metadata, source hash and exact reopen %j',description=>{
  const raw='<p>전</p>'+nativeV2(description)+'<p>후</p>',prepared=prepareForEditor(raw);
  expect(prepared.compatibility.editable).toBe(true);expect(prepared.html).toBe('<p>전</p>'+wireV2(description)+'<p>후</p>');expect(prepared.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
  expect(prepareForEditor(prepared.html)).toMatchObject({html:prepared.html,compatibility:{editable:true}});
 });
 it.each([wireV2().replace(` data-fetched-at="${time}"`,''),wireV2('').toString(),wireV2('x\u202ey'),wireV2('x\ufffdy'),wireV2(' x'),wireV2('x  y'),wireV2('x\u00a0y'),wireV2('[gallery]'),wireV2().replace('<p>','<p style="color:red">'),wireV2().replace('<p>','<p><b>').replace('</p>','</b></p>'),wireV2().replace('</span>','</span><!--x-->'),wireV2().replace(time,'2026-02-30T06:00:00.000Z'),nativeV2().replace('"weactLinkCard":2','"weactLinkCard":1'),nativeV2().replace('"weactLinkCard":2','"weactLinkCard": 2'),nativeV2().replace(' data-fetched-at=', ' data-other='),wireV2().replace('</a>','<img src="https://weact.org/x"></a>')])('protects malformed metadata and unknown native byte shapes',raw=>{
  const prepared=prepareForEditor(raw);expect(prepared.compatibility.editable).toBe(false);expect(prepared.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
 });
});
