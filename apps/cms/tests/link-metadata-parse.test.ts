// @vitest-environment node
import {describe,expect,it,vi} from 'vitest';
import {extractLinkMetadata} from '../src/server/link-metadata-parse';
const url='https://weact.org/news',fetchedAt='2026-10-10T01:02:03.004Z';
const parse=(head:string,body='')=>extractLinkMetadata('<!doctype html><html><head>'+head+'</head><body>'+body+'</body></html>',url,fetchedAt);
describe('head-only link metadata extraction',()=>{
 it('reads OG title/description and derives authority only from the validated source URL',()=>{
  expect(parse('<meta property="og:title" content="  구조 &amp; 소식  "><meta property="og:description" content="현장 이야기"><title>대체 제목</title><meta name="description" content="대체 설명"><base href="https://attacker.org/"><meta property="og:url" content="https://attacker.org/">')).toEqual({url,title:'구조 & 소식',description:'현장 이야기',source:'weact.org',provider:'web',videoId:null,fetchedAt});
 });
 it('falls back only when OG keys are absent, and normalizes whitespace/NFC without double entity decoding',()=>{
  const result=parse('<title>  구조\n\t소식 e\u0301 &amp;amp;  </title><meta name="DESCRIPTION" content="  현장\r\n  설명  ">');expect(result.title).toBe('구조 소식 é &amp;');expect(result.description).toBe('현장 설명');
 });
 it('ignores body/script/template/noscript and never fetches images or iframes',()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);try{const result=parse('<script>document.title="가짜 제목"</script><template><meta property="og:title" content="가짜"></template><noscript><meta property="og:title" content="가짜"></noscript><meta property="og:image" content="https://attacker.org/private">','<title>본문 제목</title><meta property="og:description" content="본문 설명"><iframe src="https://attacker.org/"></iframe>전체 본문');expect(result.title).toBeNull();expect(result.description).toBeNull();expect(Object.keys(result).sort()).toEqual(['url','title','description','source','provider','videoId','fetchedAt'].sort());expect(fetch).not.toHaveBeenCalled();}finally{vi.unstubAllGlobals();}
 });
 it('returns no invented title or description when metadata is absent',()=>{expect(parse('','본문만')).toEqual({url,title:null,description:null,source:'weact.org',provider:'web',videoId:null,fetchedAt});});
 it.each(['','<b>서식</b>','[gallery]','[video src=x]','bad\u0001text','bad\u0080text','bad\u202etext','bad\u2066text','x'.repeat(301)])('rejects invalid present OG title %j instead of using a fallback',text=>{
  const head='<meta property="og:title" content="'+text.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')+'"><title>대체 제목</title>';expect(parse(head).title).toBeNull();
 });
 it('treats duplicate keys as ambiguous independently, even when values match',()=>{
  expect(parse('<meta property="og:title" content="첫째"><meta property="og:title" content="둘째"><title>대체</title><meta property="og:description" content="단일 설명">')).toMatchObject({title:null,description:'단일 설명'});
  expect(parse('<meta property="og:title" content="같음"><meta property="og:title" content="같음"><title>대체</title>').title).toBeNull();
  expect(parse('<title>하나</title><title>둘</title><meta name="description" content="하나"><meta name="description" content="둘">')).toMatchObject({title:null,description:null});
 });
 it('keeps bounds in UTF16 and never truncates longer metadata',()=>{
  expect(parse('<meta property="og:title" content="'+ '😀'.repeat(150)+'"><meta property="og:description" content="'+ '가'.repeat(500)+'">')).toMatchObject({title:'😀'.repeat(150),description:'가'.repeat(500)});
  expect(parse('<meta property="og:title" content="'+ '😀'.repeat(151)+'"><meta property="og:description" content="'+ '가'.repeat(501)+'">')).toMatchObject({title:null,description:null});
 });
 it('rejects duplicate content/property attrs and replacement characters rather than trusting a repaired metadata value',()=>{
  expect(parse('<meta property="og:title" content="첫째" content="둘째"><title>대체</title>').title).toBeNull();expect(parse('<meta property="og:title" property="og:description" content="값">').title).toBeNull();expect(parse('<title>bad&#0;title</title>').title).toBeNull();
 });
 it('derives supported YouTube metadata from canonical source URL with no fetch or manufactured title',()=>{
  expect(extractLinkMetadata('<html><head><title>구조 영상</title></head></html>','https://youtu.be/Abcdef12_-3?t=4',fetchedAt)).toEqual({url:'https://www.youtube.com/watch?v=Abcdef12_-3',title:'구조 영상',description:null,source:'www.youtube.com',provider:'youtube',videoId:'Abcdef12_-3',fetchedAt});
 });
 it.each(['2026-10-10T01:02:03Z','2026-02-30T01:02:03.004Z','2026-10-10T01:02:03.004+00:00','bad'])('rejects invalid/noncanonical supplied fetchedAt %s',time=>expect(()=>extractLinkMetadata('<title>소식</title>',url,time)).toThrow('Invalid link metadata input'));
 it('rejects unsafe source URLs and malformed/oversized HTML without leaking input',()=>{
  for(const source of ['https://127.0.0.1/','http://weact.org/','https://weact.org:443/'])expect(()=>extractLinkMetadata('<title>소식</title>',source,fetchedAt)).toThrow('Invalid link metadata input');
  for(const html of ['bad\ud800','x'.repeat(512*1024+1),'가'.repeat(180000)])expect(()=>extractLinkMetadata(html,url,fetchedAt)).toThrow('Invalid link metadata input');
 });
});
