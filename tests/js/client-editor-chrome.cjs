/* Offline native API contract: no browser, WordPress, network or storage. */
const assert=require('node:assert/strict');
const chrome=require('../../wp-content/plugins/weact-core/assets/client-editor-chrome.js');
function fixture(type='weact_story',mode='text') {
  const calls=[];const classes=new Set();
  const wp={data:{select:()=>({getCurrentPostType:()=>type,getEditorMode:()=>mode}),dispatch:()=>({
    updateEditorSettings:settings=>calls.push(['settings',settings]),
    switchEditorMode:value=>calls.push(['mode',value]),removeEditorPanel:value=>calls.push(['panel',value])})}};
  const document={body:{classList:{add:value=>classes.add(value)}}};return {wp,document,calls,classes};
}
for(const type of ['weact_page','weact_story']) {
  const f=fixture(type);assert.equal(chrome.configure(f.wp,f.document,{enabled:true}),true);
  const settings=f.calls.find(call=>call[0]==='settings')[1];
  assert.equal(settings.codeEditingEnabled,false);assert.equal(settings.richEditingEnabled,undefined);
  assert.equal(settings.allowedBlockTypes,undefined);assert.equal(settings.canLockBlocks,false);
  assert.deepEqual(f.calls.filter(call=>call[0]==='mode'),[['mode','visual']]);
  assert(f.classes.has('weact-client-editor-chrome'));
  assert(!f.classes.has('weact-editor-toolbar-ready'),'Chrome must never assert replacement toolbar readiness');
  assert(!f.calls.some(call=>call[0]==='panel' && ['post-status','post-featured-image','block'].includes(call[1])),'Basic inspector removed');
}
for(const config of [null,{}, {enabled:false},{enabled:'true'}]){const f=fixture();assert.equal(chrome.configure(f.wp,f.document,config),false);assert.deepEqual(f.calls,[]);}
for(const type of ['post','page','wp_template',undefined]){const f=fixture(type);if(type===undefined)f.wp.data.select=()=>({getCurrentPostType:()=>undefined});assert.equal(chrome.configure(f.wp,f.document,{enabled:true}),false);assert.deepEqual(f.calls,[]);}
const missing=fixture();delete missing.wp.data.dispatch;assert.equal(chrome.configure(missing.wp,missing.document,{enabled:true}),false);
const visual=fixture('weact_story','visual');chrome.configure(visual.wp,visual.document,{enabled:true});assert(!visual.calls.some(c=>c[0]==='mode'));
const fs=require('node:fs');const css=fs.readFileSync('wp-content/plugins/weact-core/assets/client-editor-chrome.css','utf8');
const selectors=css.replace(/\/\*[\s\S]*?\*\//g,'').split('}').filter(s=>s.includes('{')).flatMap(rule=>rule.split('{')[0].trim().split(','));
for(const selector of selectors){assert(selector.includes('body.weact-simple-editor.weact-client-editor-chrome'),'Unscoped native CSS');
 if(/publish|save-draft|preview/.test(selector))assert(selector.includes('.weact-editor-toolbar-ready'),'Native persistence controls hidden before replacement ready');
 assert(!/interface-skeleton__sidebar|interface-interface-skeleton__sidebar|block-editor-block-list__layout|editor-styles-wrapper/.test(selector),'Whole inspector/body hidden');}
console.log('Client editor chrome JS assertions passed');
