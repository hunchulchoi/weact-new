(function (root, factory) {
    'use strict';
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root && root.document && root.wp) api.boot(root);
})(typeof window === 'undefined' ? null : window, function () {
    'use strict';
    var categories = ['rescue', 'animal_updates', 'press', 'notice', 'report'];
    function safeUrl(value, base, sameOrigin) {
        if (typeof value !== 'string' || !value || value.length > 4096 || /[\\\u0000-\u0020\u007f]/.test(value) || value.indexOf('//') === 0) return null;
        try {
            var url = new URL(value, base), origin = new URL(base);
            if (!/^https?:$/.test(url.protocol) || url.username || url.password || (sameOrigin && url.origin !== origin.origin)) return null;
            return url.href;
        } catch (_) { return null; }
    }
    function normalize(raw, base) {
        raw = raw && typeof raw === 'object' ? raw : {};
        var operations = {}, choices = [];
        ['view', 'create', 'edit', 'delete'].forEach(function (key) { operations[key] = !!raw.operations && raw.operations[key] === true; });
        (Array.isArray(raw.categories) ? raw.categories : []).forEach(function (choice) {
            if (!choice || categories.indexOf(choice.value) < 0 || choices.some(function (old) { return old.value === choice.value; })) return;
            choices.push({ label: typeof choice.label === 'string' ? choice.label.slice(0,160) : choice.value, value: choice.value });
        });
        return { enabled: raw.enabled === true, label: typeof raw.label === 'string' ? raw.label.slice(0,160) : '콘텐츠 편집',
            resource: typeof raw.resource === 'string' && /^[a-zA-Z0-9:._\/-]{1,80}$/.test(raw.resource) ? raw.resource : '',
            public_url: safeUrl(raw.public_url, base, true), back_url: safeUrl(raw.back_url, base, true), operations: operations, categories: choices };
    }
    function insert(wp, tool, canWrite) {
        var names = { paragraph:'core/paragraph', heading:'core/heading', photo:'core/image', gallery:'core/gallery', table:'core/table', list:'core/list' };
        if (!canWrite || !names[tool]) return false;
        var attrs = {};
        if (tool === 'heading') attrs.level = 2;
        if (tool === 'table') attrs = { hasFixedLayout:true, body:[0,1,2].map(function () { return { cells:[{content:'',tag:'td'},{content:'',tag:'td'}] }; }) };
        wp.data.dispatch('core/block-editor').insertBlocks(wp.blocks.createBlock(names[tool], attrs));
        return true;
    }
    function escape(value) { return String(value).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
    function linkBlock(wp, value, text, base) {
        var url = safeUrl(value, base, false);
        if (!url || typeof text !== 'string' || !text.trim() || text.length > 1000) return null;
        return wp.blocks.createBlock('core/paragraph', { content:'<a href="' + escape(url) + '" rel="noopener noreferrer">' + escape(text) + '</a>' });
    }
    function status(state) { return state.saving ? '저장 중…' : state.dirty ? '저장하지 않은 변경사항' : '저장됨'; }
    var pendingSaves = new WeakMap();
    function ensureSaved(wp) {
        if (!wp.data.select('core/editor').didPostSaveRequestSucceed()) throw new Error('저장하지 못했습니다. 입력한 내용은 유지됩니다. 다시 시도해 주세요.');
    }
    async function save(wp, publish) {
        if (pendingSaves.has(wp)) return pendingSaves.get(wp);
        var pending = (async function () {
            var editor = wp.data.select('core/editor'), actions = wp.data.dispatch('core/editor');
            var originalStatus = editor.getEditedPostAttribute('status');
            if (publish) actions.editPost({status:'publish'});
            else if (originalStatus === 'auto-draft') actions.editPost({status:'draft'});
            try { await actions.savePost();ensureSaved(wp); }
            catch (error) {
                if (publish && originalStatus !== 'publish') actions.editPost({status:originalStatus});
                throw error;
            }
        })();
        pendingSaves.set(wp,pending);
        try { return await pending; } finally { pendingSaves.delete(wp); }
    }
    async function preparePreview(wp) {
        await wp.data.dispatch('core/editor').autosave();ensureSaved(wp);
    }
    function mountPoint(document) {
        return document.querySelector('.interface-interface-skeleton__content') || document.querySelector('.edit-post-layout__content');
    }
    function toolbarButtons(toolbar) {
        return Array.prototype.filter.call(toolbar.querySelectorAll('button'), function (button) {
            return !button.disabled && !button.closest('[hidden]');
        });
    }
    function toolbarFocus(toolbar, active) {
        var buttons = toolbarButtons(toolbar);
        if (buttons.indexOf(active) < 0) active = buttons[0];
        buttons.forEach(function (button) { button.tabIndex = button === active ? 0 : -1; });
    }
    function toolbarKey(event) {
        if (['ArrowLeft','ArrowRight','Home','End'].indexOf(event.key) < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
        var toolbar = event.currentTarget, buttons = toolbarButtons(toolbar), index = buttons.indexOf(event.target);
        if (index < 0 || !buttons.length) return;
        var next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
            : (index + (event.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length;
        toolbarFocus(toolbar, buttons[next]);buttons[next].focus();event.preventDefault();
    }
    function ready(root, wp, config, host) {
        var operative = false;
        try {
            var editor = wp.data.select('core/editor'), actions = wp.data.dispatch('core/editor');
            operative = !!host.isConnected && !!host.querySelector('[data-weact-editing-toolbar]')
                && !!editor && typeof editor.getCurrentPostId === 'function'
                && typeof wp.apiFetch === 'function' && (!config.operations.edit
                    || (typeof actions.savePost === 'function' && !!wp.blocks && typeof wp.blocks.createBlock === 'function'
                        && typeof wp.data.dispatch('core/block-editor').insertBlocks === 'function'));
        } catch (_) { operative = false; }
        root.document.body.classList.toggle('weact-editor-toolbar-ready',operative);
        return operative;
    }
    function boot(root) {
        var wp = root.wp, config = normalize(root.WEACTCmsEditor, root.location.href);
        if (!config.enabled || !wp.element || !wp.components || !wp.data) return;
        var h = wp.element.createElement, components = wp.components, canWrite = config.operations.edit;
        function Workspace() {
            var state = wp.data.useSelect(function (select) {
                var editor = select('core/editor');
                return { saving:editor.isSavingPost(), dirty:editor.isEditedPostDirty(), id:editor.getCurrentPostId(),
                    valid:editor.isEditedPostSaveable(), published:editor.getEditedPostAttribute('status') === 'publish' };
            }, []);
            var busyState = wp.element.useState(false), busy = busyState[0], setBusy = busyState[1];
            var running = wp.element.useRef(false);
            var errorState = wp.element.useState(''), error = errorState[0], setError = errorState[1];
            var dialogState = wp.element.useState(''), dialog = dialogState[0], setDialog = dialogState[1];
            var urlState = wp.element.useState(''), url = urlState[0], setUrl = urlState[1];
            var textState = wp.element.useState(''), text = textState[0], setText = textState[1];
            wp.element.useEffect(function () {
                var toolbar = host.querySelector('[data-weact-editing-toolbar]');
                if (toolbar) toolbarFocus(toolbar,root.document.activeElement);
                ready(root,wp,config,host);
            });
            async function run(action) {
                if (running.current || state.saving) return;
                running.current = true;setBusy(true);setError('');
                try { await action(); } catch (_) { setError('처리하지 못했습니다. 입력한 내용은 유지됩니다. 권한과 연결 상태를 확인하고 다시 시도해 주세요.'); }
                finally { running.current = false;setBusy(false); }
            }
            function preview() {
                if (!config.operations.view || running.current || state.saving) return;
                var tab = root.open('about:blank','_blank');
                if (tab) tab.opener = null;
                run(async function () {
                    try {
                        if (canWrite && state.dirty) await preparePreview(wp);
                        var result = await wp.apiFetch({path:'/weact/v1/manage/cms/' + state.id + '/preview'});
                        var target = safeUrl(result && result.url, root.location.href, true);
                        if (!target) throw new Error('Preview unavailable');
                        if (tab) tab.location.href = target;
                        else throw new Error('Preview window blocked');
                    } catch (error) { if (tab) tab.close(); throw error; }
                });
            }
            function button(label, onClick, primary, extra) {
                return h(components.Button, Object.assign({variant:primary?'primary':'secondary',onClick:onClick,disabled:busy || state.saving},extra || {}), label);
            }
            var tools = canWrite ? [['paragraph','본문'],['heading','소제목'],['photo','사진'],['gallery','갤러리'],['table','표'],['list','목록']].map(function (tool) {
                return h(components.Button,{key:tool[0],variant:'secondary',disabled:busy || state.saving,onClick:function () { insert(wp,tool[0],canWrite); }},tool[1]);
            }) : [];
            if (canWrite) tools.push(h(components.Button,{key:'link',variant:'secondary',onClick:function () { setError('');setDialog('link'); },disabled:busy || state.saving},'링크'));
            return h('div',null,
                h('div',{className:'weact-editor-heading'},h('strong',null,config.label),
                    config.back_url && h(components.Button,{href:config.back_url,variant:'link'},'목록으로'),
                    h('span',{className:'weact-editor-status',role:'status','aria-live':'polite'},status(state))),
                h('div',{className:'weact-editor-toolbar',role:'toolbar','aria-label':'글 편집 도구','aria-orientation':'horizontal','data-weact-editing-toolbar':'',
                    onKeyDown:toolbarKey,onFocus:function (event) { toolbarFocus(event.currentTarget,event.target); }},
                    h('div',{className:'weact-editor-tools',role:'group','aria-label':'본문 편집'},tools),
                    h('div',{className:'weact-editor-actions',role:'group','aria-label':'저장 및 미리보기'},
                    canWrite && button(state.published?'변경 저장':'임시 저장',function () { run(function () { return save(wp,false); }); },true,{disabled:busy || state.saving || !state.valid}),
                    config.operations.view && button('미리보기',preview,false),
                    canWrite && !state.published && button('게시',function () { setError('');setDialog('publish'); },true,{disabled:busy || state.saving || !state.valid}))),
                !canWrite && h('p',{className:'weact-editor-readonly'},'보기 권한으로 열었습니다. 내용 변경 및 저장은 허용되지 않습니다.'),
                error && !dialog && h('p',{className:'weact-editor-error',role:'alert'},error),
                dialog === 'publish' && h(components.Modal,{title:'글 게시',aria:{describedby:error?'weact-editor-publish-error':undefined},onRequestClose:function () { if (!busy) setDialog(''); }},
                    h('p',null,'게시하면 공개 홈페이지에 표시됩니다.'),
                    error && h('p',{id:'weact-editor-publish-error',className:'weact-editor-error',role:'alert'},error),
                    button('게시하기',function () { run(async function () { await save(wp,true);setDialog(''); }); },true)),
                dialog === 'link' && h(components.Modal,{title:'링크 추가',aria:{describedby:error?'weact-editor-link-error':undefined},onRequestClose:function () { setDialog(''); }},
                    h(components.TextControl,{label:'주소 (http 또는 https)',value:url,onChange:setUrl}),
                    h(components.TextControl,{label:'표시할 글자',value:text,onChange:setText}),
                    error && h('p',{id:'weact-editor-link-error',className:'weact-editor-error',role:'alert'},error),
                    button('추가',function () { var block = linkBlock(wp,url,text,root.location.href);if (!block) { setError('올바른 주소와 표시할 글자를 입력해 주세요.');return; }
                        wp.data.dispatch('core/block-editor').insertBlocks(block);setDialog('');setUrl('');setText(''); },true)));
        }
        // Native Gutenberg retains its own dirty-navigation, conflict, revisions and media controls.
        if (!canWrite) {
            var actions = wp.data.dispatch('core/editor');
            if (actions.lockPostSaving) actions.lockPostSaving('weact-client-view');
            if (actions.lockPostAutosaving) actions.lockPostAutosaving('weact-client-view');
        }
        var host = root.document.createElement('div');host.className = 'weact-editor-workspace';
        var rendered = false;
        function mount() {
            var target = mountPoint(root.document);
            if (!target) { root.document.body.classList.remove('weact-editor-toolbar-ready');return; }
            if (!host.isConnected) target.prepend(host);
            if (!rendered) {
                rendered = true;
                if (wp.element.createRoot) wp.element.createRoot(host).render(h(Workspace));
                else wp.element.render(h(Workspace),host);
            }
            ready(root,wp,config,host);
        }
        mount();
        new root.MutationObserver(mount).observe(root.document.body,{childList:true,subtree:true});
    }
    return {safeUrl:safeUrl,normalize:normalize,insert:insert,linkBlock:linkBlock,status:status,save:save,preparePreview:preparePreview,
        mountPoint:mountPoint,toolbarKey:toolbarKey,ready:ready,boot:boot};
});
