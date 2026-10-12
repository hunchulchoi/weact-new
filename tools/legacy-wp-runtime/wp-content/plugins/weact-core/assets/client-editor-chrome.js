/* Client-only native editor trimming; replacement toolbar readiness belongs to its owner. */
(function (root, factory) {
  'use strict';
  const api=factory();
  if(typeof module==='object' && module.exports)module.exports=api;
  if(root.document && root.wp && typeof root.wp.domReady==='function')
    root.wp.domReady(()=>api.mount(root.wp,root.document,root.WEACTClientEditorChrome));
})(typeof window==='undefined'?globalThis:window,function () {
  'use strict';
  function configure(wp,document,config) {
    if(config?.enabled!==true || !document?.body || typeof wp?.data?.select!=='function' || typeof wp?.data?.dispatch!=='function')return false;
    try {
      const editor=wp.data.select('core/editor');
      if(!['weact_page','weact_story'].includes(editor?.getCurrentPostType?.()))return false;
      const actions=wp.data.dispatch('core/editor');
      if(typeof actions?.updateEditorSettings!=='function')return false;
      actions.updateEditorSettings({codeEditingEnabled:false,canLockBlocks:false,canEditCSS:false,
        enableCustomFields:false,supportsTemplateMode:false,enableOpenverseMediaCategory:false,__experimentalBlockDirectory:false,
        availableTemplates:[],__experimentalBlockPatterns:[],__experimentalAdditionalBlockPatterns:[],
        __experimentalBlockPatternCategories:[],__experimentalAdditionalBlockPatternCategories:[]});
      if(editor.getEditorMode?.()==='text' && typeof actions.switchEditorMode==='function')actions.switchEditorMode('visual');
      if(typeof actions.removeEditorPanel==='function')
        for(const panel of ['discussion-panel','page-attributes'])actions.removeEditorPanel(panel);
      document.body.classList.add('weact-client-editor-chrome');
      return true;
    } catch (_) {return false;}
  }
  function mount(wp,document,config) {
    if(config?.enabled!==true)return;
    if(configure(wp,document,config) || typeof wp?.data?.subscribe!=='function')return;
    let unsubscribe=null,running=false;
    const retry=()=>{
      if(running)return;
      running=true;
      try{if(configure(wp,document,config) && unsubscribe){unsubscribe();unsubscribe=null;}}
      finally{running=false;}
    };
    unsubscribe=wp.data.subscribe(retry);
  }
  return {configure,mount};
});
