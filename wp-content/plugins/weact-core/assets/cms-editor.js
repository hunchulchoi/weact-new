(function (wp) {
  if (!wp || !wp.plugins || !wp.editPost) return;
  var el = wp.element.createElement;
  function Details() {
    var type = wp.data.useSelect(function (select) { return select('core/editor').getCurrentPostType(); }, []);
    var meta = wp.data.useSelect(function (select) { return select('core/editor').getEditedPostAttribute('meta') || {}; }, []);
    var edit = wp.data.useDispatch('core/editor').editPost;
    if (type !== 'weact_page' && type !== 'weact_story') return null;
    return el(wp.editPost.PluginDocumentSettingPanel, {name:'weact-details', title:'WEACT 게시 설정'},
      type === 'weact_story' ? el(wp.components.SelectControl, {label:'소식 분류', value:meta._weact_content_kind || 'story',
        options:[{label:'이야기·소식',value:'story'},{label:'공지',value:'notice'},{label:'활동 보고',value:'report'}],
        onChange:function (value) { edit({meta:Object.assign({},meta,{_weact_content_kind:value})}); }}) : null,
      el(wp.components.TextControl, {label:'공식 원문 링크', type:'url', value:meta._weact_source_url || '',
        help:'원본 자료가 있을 때만 위액트 공식 사이트 링크를 입력하세요.',
        onChange:function(value) { edit({meta:Object.assign({},meta,{_weact_source_url:value})}); }}));
  }
  wp.plugins.registerPlugin('weact-content-details', {render:Details});
})(window.wp);
