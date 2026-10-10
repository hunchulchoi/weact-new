import {describe,expect,it} from 'vitest';
import {normalizeLinkCard} from '../src/lib/link-card';
describe('static link card protocol',()=>{
 it('serializes public HTTPS URLs and trims plain titles without fetching',()=>{
  expect(normalizeLinkCard('https://WEACT.org/a/../news?q=1&b=2','  구조 소식  ')).toEqual({url:'https://weact.org/news?q=1&b=2',title:'구조 소식',source:'weact.org',provider:'web',videoId:null});
  expect(normalizeLinkCard('https://weact.org',"위액트 & '소식'")?.url).toBe('https://weact.org/');
 });
 it.each(['http://weact.org','//weact.org','https://user:pass@weact.org','https://weact.org:443/','https://weact.org:80/','https://weact.org/#x','https://weact.org/#','https://weact.org/a\\b','https://weact.org/a b','https://weact.org/a\n','https://weact.org/%0A','https://weact.org/%5c','https://weact.org/%zz','https://weact.org./','https://weact.org:'])('rejects unsafe URL %s',url=>expect(normalizeLinkCard(url,'제목')).toBeNull());
 it.each(['localhost','site','foo.local','foo.internal','foo.test','foo.invalid','foo.example','127.0.0.1','2130706433','0x7f000001','0177.0.0.1','[::1]','-bad.org','bad-.org','bad_.org'])('rejects nonpublic DNS host %s',host=>expect(normalizeLinkCard('https://'+host+'/','제목')).toBeNull());
 it('uses WHATWG canonical path/query escaping without rewriting query braces/backticks',()=>{
  expect(normalizeLinkCard("https://weact.org/a{b}`'?q={x}`'",'제목')?.url).toBe("https://weact.org/a%7Bb%7D%60'?q={x}`%27");
  expect(normalizeLinkCard('https://weact.org/한글','제목')?.url).toBe('https://weact.org/%ED%95%9C%EA%B8%80');
 });
 it('bounds title/URL and rejects controls, malformed Unicode and shortcode titles',()=>{
  expect(normalizeLinkCard('https://weact.org/','가'.repeat(300))).not.toBeNull();
  for(const title of ['', ' ', '가'.repeat(301),'😀'.repeat(151),'나\t다','나\n다','나\r다','나\u007f다','나\u0080다','\ud800','<b>제목</b>','[gallery]','[video src=x]'])expect(normalizeLinkCard('https://weact.org/',title),title).toBeNull();
  expect(normalizeLinkCard('https://weact.org/'+ 'x'.repeat(2048),'제목')).toBeNull();
 });
 it.each(['https://youtu.be/Abcdef12_-3?t=5','https://youtube.com/watch?v=Abcdef12_-3&list=abc','https://www.youtube.com/shorts/Abcdef12_-3','https://m.youtube.com/embed/Abcdef12_-3?start=3'])('canonicalizes supported YouTube %s',url=>{
  expect(normalizeLinkCard(url,'영상')).toEqual({url:'https://www.youtube.com/watch?v=Abcdef12_-3',title:'영상',source:'www.youtube.com',provider:'youtube',videoId:'Abcdef12_-3'});
 });
 it.each(['https://youtube.com/','https://youtube.com/watch?v=x','https://youtube.com/watch?v=Abcdef12_-3&v=Abcdef12_-3','https://youtu.be/Abcdef12_-3/more','https://youtube.com/Watch?v=Abcdef12_-3','https://youtube.com/channel/Abcdef12_-3'])('rejects unsupported YouTube %s',url=>expect(normalizeLinkCard(url,'영상')).toBeNull());
});
