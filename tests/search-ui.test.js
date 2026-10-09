'use strict';
const assert = require('node:assert/strict');
const ui = require('../wp-content/themes/weact/assets/search.js');

class Node {
  constructor(name = 'div', text = '') {
    this.nodeName = name.toUpperCase(); this.nodeType = name === '#text' ? 3 : 1;
    this.nodeValue = text; this.children = []; this.attrs = {}; this.listeners = {};
    this.hidden = false; this.dataset = {}; this.value = ''; this._text = '';
    this.classList = { toggle: () => {} };
  }
  get childNodes() { return this.children; }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren(...children) { this.children = children; this._text = ''; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return this.attrs[key] ?? null; }
  removeAttribute(key) { delete this.attrs[key]; }
  addEventListener(key, handler) { (this.listeners[key] ??= []).push(handler); }
  dispatch(key, props = {}) {
    const event = { target:this, preventDefault() { this.prevented = true; }, ...props };
    for (const handler of this.listeners[key] || []) handler(event);
    return event;
  }
  get textContent() { return this._text + (this.nodeType === 3 ? this.nodeValue : '') + this.children.map(n => n.textContent).join(''); }
  set textContent(value) { this.children = []; this._text = String(value); }
  contains(target) { return target === this || this.children.some(n => n.contains(target)); }
  scrollIntoView() {}
}
const home = 'https://weact-new.devfor.link/';
const uuid = '66b68cf5-dff0-4cfe-a32d-6df0c2232458';
const target = home + '?content=' + uuid;
assert.equal(ui.safeUrl(target, home), target);
assert.equal(ui.safeUrl('/?view=about', home), home + '?view=about');
assert.equal(ui.safeUrl('/?cms_page=2', home), home + '?cms_page=2');
for (const unsafe of ['https://evil.test/?content=' + uuid, 'javascript:alert(1)',
  home + 'wp-admin/', home + '?view=missing', home + '?content=' + uuid + '&redirect=https://evil.test',
  home + '?cms_page=0', home + '?view=stories&cms_page=2', home + '?content=' + uuid + '&content=' + uuid,
  'https://user@weact-new.devfor.link/?content=' + uuid, home + '?content=' + uuid + '#x']) {
  assert.equal(ui.safeUrl(unsafe, home), null, unsafe);
}
assert.deepEqual(ui.normalizeItems({ items: 'bad' }, home), []);
assert.deepEqual(ui.normalizeItems({ items: Array(7).fill({title:'x',url:target}) }, home), []);
assert.equal(ui.normalizeItems({items:[{title:'구조 소식',url:target,label:'구조',excerpt:'내용'}]},home).length,1);
assert.deepEqual(ui.normalizeItems({items:[{title:'x',url:'https://evil.test'}]},home), []);

const doc = new Node('document');
doc.createElement = name => new Node(name);
doc.createTextNode = text => new Node('#text', text);
const rendered = new Node();
ui.renderHighlight(rendered, '구조 <mark>소식</mark>', 'fallback', doc);
assert.equal(rendered.textContent, '구조 소식');
assert.equal(rendered.children.filter(n => n.nodeName === 'MARK').length, 1);
assert.deepEqual(rendered.children.find(n => n.nodeName === 'MARK').attrs, {});
assert.equal(rendered.children.some(n => ['STRONG','IMG','SCRIPT'].includes(n.nodeName)), false);
ui.renderHighlight(rendered, '<strong>구조 <mark onclick="evil()">소식</mark></strong><img src="bad">', '안전한 제목', doc);
assert.equal(rendered.textContent, '안전한 제목');
assert.equal(rendered.children.length, 0);
ui.renderHighlight(rendered, '&lt;script&gt; <mark>&amp; &#039; &#x1f436;</mark>', 'fallback', doc);
assert.equal(rendered.textContent, "<script> & ' 🐶");
assert.equal(rendered.children.some(n => n.nodeName === 'SCRIPT'), false);
ui.renderHighlight(rendered, '<mark>닫히지 않은 태그', '원본 제목', doc);
assert.equal(rendered.textContent, '원본 제목');

let timerId=0;
const timers = new Map();
const requests=[];
const destinations=[];
const win={
  AbortController,
  setTimeout(fn){timers.set(++timerId,fn);return timerId},
  clearTimeout(id){timers.delete(id)},
  location:{assign(url){destinations.push(url)}},
  fetch(url,options){return new Promise(resolve=>requests.push({url,options,resolve}))},
};
const wrapper=new Node(); wrapper.dataset={home,api:home+'wp-json/weact/v1/search'};
const input=new Node('input'); input.id='site-search';
const list=new Node(); list.id='search-suggestions';
const popover=new Node(); popover.hidden=true;
const status=new Node();
const all=new Node('a');
const nodes={'input[type="search"]':input,'#search-suggestions':list,'.search-popover':popover,'.search-status':status,'.search-view-all':all};
wrapper.children=[input,popover]; popover.children=[list,status,all];
wrapper.querySelector=selector=>nodes[selector];
ui.mount(wrapper,doc,win);
const flush=()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn()}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const reply=(index,items,query)=>requests[index].resolve({ok:true,json:async()=>({items,query,has_more:false})});
(async()=>{
  assert.equal(wrapper.getAttribute('aria-busy'),'false');
  input.value='구';input.dispatch('input');flush();assert.equal(requests.length,0);
  assert.equal(wrapper.getAttribute('aria-busy'),'false');
  input.value='구조';input.dispatch('compositionstart');input.dispatch('input');flush();assert.equal(requests.length,0);
  input.dispatch('compositionend');assert.equal(wrapper.getAttribute('aria-busy'),'true');flush();assert.equal(requests.length,1);
  assert.match(requests[0].url,/mode=suggest/);
  assert.equal(requests[0].options.credentials,'same-origin');
  input.value='소식';input.dispatch('input');flush();assert.equal(requests.length,2);
  assert.equal(requests[0].options.signal.aborted,true);
  reply(0,[{title:'오래된 응답',url:target}],'구조');await tick();
  assert.equal(wrapper.getAttribute('aria-busy'),'true','Old completion cannot hide the current spinner');
  reply(1,[{title:'소식',url:target,label:'구조',excerpt:'내용'}],'소식');await tick();
  assert.equal(wrapper.getAttribute('aria-busy'),'false');
  assert.equal(list.children.length,1);
  assert.equal(input.getAttribute('aria-expanded'),'true');
  reply(0,[{title:'오래된 응답',url:target}],'구조');await tick();
  assert.equal(list.children[0].textContent.includes('오래된 응답'),false);
  const down=input.dispatch('keydown',{key:'ArrowDown'});assert.equal(down.prevented,true);
  assert.equal(input.getAttribute('aria-activedescendant'),list.children[0].id);
  input.dispatch('keydown',{key:'Enter'});assert.deepEqual(destinations,[target]);
  input.dispatch('keydown',{key:'Escape'});assert.equal(popover.hidden,true);
  assert.equal(input.getAttribute('aria-activedescendant'),null);
  input.value='다시';input.dispatch('input');flush();
  input.value='';input.dispatch('input');assert.equal(wrapper.getAttribute('aria-busy'),'false');
  reply(2,[{title:'늦은 응답',url:target}],'다시');await tick();assert.equal(popover.hidden,true);
  input.value='구조';input.dispatch('input');flush();input.dispatch('keydown',{key:'Escape'});
  assert.equal(wrapper.getAttribute('aria-busy'),'false');
  reply(3,[{title:'취소 응답',url:target}],'구조');await tick();assert.equal(popover.hidden,true);
  input.value='없음';input.dispatch('input');flush();reply(4,[],'없음');await tick();
  assert.equal(wrapper.getAttribute('aria-busy'),'false');
  assert.match(status.textContent,/검색 결과가 없습니다/);
  const tab=input.dispatch('keydown',{key:'Tab'});assert.equal(tab.prevented,undefined);assert.equal(popover.hidden,true);
  input.value='오류';input.dispatch('input');flush();requests[5].resolve({ok:false});await tick();
  assert.equal(wrapper.getAttribute('aria-busy'),'false');
  assert.match(status.textContent,/다시/);
  doc.dispatch('click',{target:new Node()});assert.equal(popover.hidden,true);
  console.log('Search UI: safe URLs/highlights, IME, debounce, stale responses, clear/Escape abort, keyboard, status passed');
})().catch(error=>{console.error(error);process.exitCode=1});
