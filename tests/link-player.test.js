'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const {JSDOM}=createRequire(path.resolve(__dirname,'../apps/cms/package.json'))('jsdom');
const script=path.resolve(__dirname,'../wp-content/themes/weact/assets/link-player.js');
const id='AbCdEfGhI_1',url='https://www.youtube.com/watch?v='+id;
const time='2026-10-10T06:00:00.123Z';
const anchor=(href=url,title='구조 &amp; 동행 🐶',host='www.youtube.com')=>`<a href="${href}" rel="noopener noreferrer"><strong>${title}</strong><span>${host}</span></a>`;
const card=(version=1)=>`<aside class="weact-link-card"${version>1?` data-fetched-at="${time}"`:''}>${version===3?'<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/42/81/12345678-1234-4234-8234-123456789abc/v1/'+ 'a'.repeat(64)+'/detail_960.webp" alt="사진" class="wp-image-81" width="320" height="180"><figcaption></figcaption></figure>':''}${anchor()}</aside>`;
function fixture(html=card()){
 const dom=new JSDOM('<!doctype html><body><main class="cms-body">'+html+'</main></body>',{url:'https://weact-new.devfor.link/',runScripts:'outside-only'});
 dom.window.eval(fs.readFileSync(script,'utf8'));dom.window.WeactLinkPlayer.init();return dom;
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
test('theme asset exists',()=>assert.ok(fs.existsSync(script)));
for(const version of [1,2,3])test('v'+version+' has click-only fixed iframe and keyboard close focus',()=>{
 const dom=fixture(card(version));try{
  const document=dom.window.document,source=document.querySelector('aside>a'),open=document.querySelector('button');
  assert.equal(open.textContent,'동영상 보기');assert.equal(open.type,'button');assert.equal(open.getAttribute('aria-expanded'),'false');
  assert.equal(document.querySelectorAll('iframe,script[src],link[rel=preconnect]').length,0);
  open.focus();open.click();open.click();const frame=document.querySelector('iframe');assert.equal(document.querySelectorAll('iframe').length,1);
  assert.equal(frame.src,`https://www.youtube-nocookie.com/embed/${id}?autoplay=0&playsinline=1&rel=0`);
  assert.equal(frame.title,'유튜브 동영상: 구조 & 동행 🐶');assert.equal(frame.getAttribute('referrerpolicy'),'strict-origin-when-cross-origin');
  assert.equal(frame.getAttribute('allow'),'encrypted-media; picture-in-picture; fullscreen');
  assert.equal(frame.getAttribute('sandbox'),'allow-scripts allow-same-origin allow-presentation');assert.equal(frame.allowFullscreen,true);
  assert.equal(source.isConnected,true);assert.equal(source.href,url);assert.equal(open.getAttribute('aria-expanded'),'true');
  const close=document.querySelector('.weact-video-controls button:last-child');assert.equal(close.textContent,'동영상 닫기');close.click();
  assert.equal(document.querySelectorAll('iframe').length,0);assert.equal(document.activeElement,open);assert.equal(open.getAttribute('aria-expanded'),'false');
 }finally{dom.window.close();}
});
for(const href of ['http://www.youtube.com/watch?v='+id,'https://youtube.com/watch?v='+id,'https://www.youtube.com:443/watch?v='+id,'https://user@www.youtube.com/watch?v='+id,url+'&list=x',url+'#x',url.replace('watch','embed'),url.replace(id,'short'),url.replace('www.youtube.com','www.youtube.com.evil.org'),url.replace('watch?v=','watch?%76='),url.replace(id,'%41bCdEfGhI_1'),'javascript:alert(1)'])test('unapproved original href has no controls: '+href,()=>{
 const dom=fixture('<aside class="weact-link-card">'+anchor(href)+'</aside>');try{assert.equal(dom.window.document.querySelectorAll('button,iframe').length,0);}finally{dom.window.close();}
});
for(const html of [card().replace('www.youtube.com</span>','youtube.com</span>'),card().replace('<strong>','<strong onclick="evil()">'),card().replace('구조 &amp; 동행 🐶','<em>nested</em>'),card().replace('<a href=','<a target="_blank" href='),card().replace('class="weact-link-card"','class="weact-link-card" data-video="https://evil.org"'),card(2).replace(time,'2026-02-30T06:00:00.123Z'),card(3).replace('class="wp-image-81"','class="wp-image-81" onerror="evil()"'),card().replace('</a>', '</a><iframe src="https://evil.org"></iframe>')])test('malformed structure is not enhanced',()=>{
 const dom=fixture(html);try{assert.equal(dom.window.document.querySelectorAll('button').length,0);}finally{dom.window.close();}
});
test('same-looking cards outside cms body are untouched',()=>{
 const dom=fixture('');try{dom.window.document.body.insertAdjacentHTML('beforeend',card());dom.window.WeactLinkPlayer.init();assert.equal(dom.window.document.querySelectorAll('button').length,0);}finally{dom.window.close();}
});
test('repeated script/init does not duplicate controls or event handlers',async()=>{
 const dom=fixture();try{dom.window.eval(fs.readFileSync(script,'utf8'));dom.window.WeactLinkPlayer.init();await tick();assert.equal(dom.window.document.querySelectorAll('.weact-video-controls').length,1);dom.window.document.querySelector('button').click();await tick();assert.equal(dom.window.document.querySelectorAll('iframe').length,1);}finally{dom.window.close();}
});
test('source changes invalidate an open frame, rebind only after explicit new click',async()=>{
 const dom=fixture();try{const d=dom.window.document;d.querySelector('button').click();d.querySelector('aside>a').setAttribute('href','https://www.youtube.com/watch?v=ZbCdEfGhI_1');await tick();assert.equal(d.querySelectorAll('iframe').length,0);assert.equal(d.querySelectorAll('.weact-video-controls').length,1);d.querySelector('button').click();assert.match(d.querySelector('iframe').src,/embed\/ZbCdEfGhI_1\?/);}finally{dom.window.close();}
});
test('invalid source/title/node removal cleans player and controls',async()=>{
 const dom=fixture();try{const d=dom.window.document;d.querySelector('button').click();d.querySelector('strong').innerHTML='<em>changed</em>';await tick();assert.equal(d.querySelectorAll('iframe,button').length,0);d.querySelector('main').innerHTML=card();await tick();const c=d.querySelector('aside');d.querySelector('button').click();c.remove();await tick();assert.equal(c.querySelectorAll('iframe,button').length,0);}finally{dom.window.close();}
});
test('click handler checks mutations synchronously before observer delivery',()=>{
 const dom=fixture();try{const d=dom.window.document,b=d.querySelector('button');d.querySelector('aside>a').setAttribute('href','https://evil.org/');b.click();assert.equal(d.querySelectorAll('iframe').length,0);}finally{dom.window.close();}
});
test('explicit destroy cleans all frames and controls',()=>{
 const dom=fixture();try{dom.window.document.querySelector('button').click();dom.window.WeactLinkPlayer.destroy();assert.equal(dom.window.document.querySelectorAll('button,iframe').length,0);}finally{dom.window.close();}
});
test('external removal of own iframe resets controls and allows another explicit click',async()=>{
 const dom=fixture();try{const d=dom.window.document,b=d.querySelector('button');b.click();d.querySelector('iframe').remove();await tick();assert.equal(b.getAttribute('aria-expanded'),'false');assert.equal(d.querySelectorAll('iframe').length,0);b.click();assert.equal(d.querySelectorAll('iframe').length,1);}finally{dom.window.close();}
});
test('external changes to own iframe policy remove it without automatic recreation',async()=>{
 const dom=fixture();try{const d=dom.window.document,b=d.querySelector('button');b.click();d.querySelector('iframe').setAttribute('allow','autoplay');await tick();assert.equal(d.querySelectorAll('iframe').length,0);assert.equal(b.getAttribute('aria-expanded'),'false');}finally{dom.window.close();}
});
test('inert ancestor prevents initial click and closes an already open player',async()=>{
 const dom=fixture();try{const d=dom.window.document,parent=d.querySelector('main'),b=d.querySelector('button');parent.setAttribute('inert','');b.click();assert.equal(d.querySelectorAll('iframe').length,0);parent.removeAttribute('inert');await tick();b.click();assert.equal(d.querySelectorAll('iframe').length,1);parent.setAttribute('inert','');await tick();assert.equal(d.querySelectorAll('iframe').length,0);assert.equal(b.getAttribute('aria-expanded'),'false');parent.removeAttribute('inert');await tick();assert.equal(d.querySelectorAll('iframe').length,0);}finally{dom.window.close();}
});
test('C1 control title is not recognized as a public card',()=>{
 const dom=fixture(card().replace('구조 &amp; 동행 🐶','구조\u0080소식'));try{assert.equal(dom.window.document.querySelectorAll('button,iframe').length,0);}finally{dom.window.close();}
});
