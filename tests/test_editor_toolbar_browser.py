"""Fixed toolbar QA. Native writes require root's serialized, dedicated opt-in.

Credentials and preview URLs stay in memory: no private screenshot/HAR/trace,
raw subprocess output, or exception URL is written to an artifact.
"""
import copy
import json
import os
import pathlib
import subprocess
import unittest
import urllib.parse
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
PHP_IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
MARKER = 'WEACT_EDITOR_TOOLBAR_JSON='


def owned_frame_url(value, base):
    """Core's editor canvas may use a same-origin blob document."""
    if value in ('about:blank','about:srcdoc'):
        return True
    parsed=urllib.parse.urlsplit(value)
    if parsed.scheme == 'blob':
        parsed=urllib.parse.urlsplit(parsed.path)
    origin=urllib.parse.urlsplit(base)
    return parsed.scheme==origin.scheme and parsed.netloc==origin.netloc and not parsed.username and not parsed.password


def parse_output(output, run, cleanup=False, verify=False):
    try:
        if str(uuid.UUID(run, version=4)) != run:
            raise ValueError()
        rows = [line[len(MARKER):] for line in output.splitlines() if line.startswith(MARKER)]
        if len(rows) != 1:
            raise ValueError()
        data = json.loads(rows[0])
        tag = 'editor-toolbar-' + run.replace('-', '')
        if data['run_id'] != run or data['fixture_tag'] != tag:
            raise ValueError()
        if cleanup:
            if data['residual'] != dict(users=0, posts=0, media=0, projections=0, options=0) or any(type(v) is not int for v in data['residual'].values()):
                raise ValueError()
            return data
        if verify:
            if data['verified'] != dict(posts=2, media=2) or any(type(v) is not int for v in data['verified'].values()):
                raise ValueError()
            return data
        if set(data['users']) != {'administrator', 'operator'} or set(data['posts']) != set(data['users']):
            raise ValueError()
        ids, uuids = [], []
        for actor, user in data['users'].items():
            suffix = 'admin' if actor == 'administrator' else actor
            if type(user['id']) is not int or user['id'] < 1 or user['username'] != tag + '-' + suffix:
                raise ValueError()
            if not isinstance(user['password'], str) or not 16 <= len(user['password']) <= 256:
                raise ValueError()
            post = data['posts'][actor]
            if any(type(post[key]) is not int or post[key] < 1 for key in ('id', 'attachment_id')):
                raise ValueError()
            if type(post['author']) is not int or post['author'] != user['id'] or str(uuid.UUID(post['public_id'], version=4)) != post['public_id']:
                raise ValueError()
            ids.extend([user['id']])
            uuids.append(post['public_id'])
        if len(set(ids)) != 2 or len(set(uuids)) != 2:
            raise ValueError()
        if len({p['id'] for p in data['posts'].values()}) != 2 or len({p['attachment_id'] for p in data['posts'].values()}) != 2:
            raise ValueError()
        return data
    except Exception:
        raise AssertionError('Editor toolbar fixture identity invalid') from None


class EditorToolbarProtocolTests(unittest.TestCase):
    def test_only_owned_editor_frame_origins_allowed_including_native_blob(self):
        base='http://localhost:18080'
        for value in (base+'/wp-admin/post.php','blob:'+base+'/memory-only','about:blank','about:srcdoc'):
            self.assertTrue(owned_frame_url(value,base))
        for value in ('https://localhost:18080/','blob:https://outside.invalid/x','blob:http://localhost:18081/x',
                      'http://private:secret@localhost:18080/x','javascript:alert(1)','data:text/html,x'):
            self.assertFalse(owned_frame_url(value,base))

    def sample(self):
        run = str(uuid.uuid4()); tag = 'editor-toolbar-' + run.replace('-', '')
        data = {'run_id': run, 'fixture_tag': tag, 'users': {}, 'posts': {}}
        for n, actor in enumerate(('administrator', 'operator'), 1):
            data['users'][actor] = dict(id=n, username=tag + '-' + ('admin' if actor == 'administrator' else actor), password='private-memory-secret')
            data['posts'][actor] = dict(id=n+10, author=n, attachment_id=n+20, public_id=str(uuid.uuid4()))
        return run, data

    def test_protocol_identity_and_secret_safe_errors(self):
        run, data = self.sample()
        self.assertEqual(parse_output(MARKER + json.dumps(data), run), data)
        variants = []
        wrong = copy.deepcopy(data); wrong['users']['operator']['username'] = 'real-account'; variants.append(wrong)
        wrong = copy.deepcopy(data); wrong['posts']['operator']['author'] = 1; variants.append(wrong)
        wrong = copy.deepcopy(data); wrong['posts']['operator']['public_id'] = wrong['posts']['administrator']['public_id']; variants.append(wrong)
        wrong = copy.deepcopy(data); wrong['posts']['operator']['attachment_id'] = True; variants.append(wrong)
        wrong = copy.deepcopy(data); wrong['run_id'] = str(uuid.uuid4()); variants.append(wrong)
        for wrong in variants:
            with self.assertRaisesRegex(AssertionError, '^Editor toolbar fixture identity invalid$'):
                parse_output(MARKER + json.dumps(wrong), run)
        for output in ('private-memory-secret', (MARKER + json.dumps(data) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Editor toolbar fixture identity invalid$'):
                parse_output(output, run)

    def test_cleanup_protocol_requires_zero_everywhere(self):
        run, data = self.sample()
        clean = {key: data[key] for key in ('run_id', 'fixture_tag')}
        clean['residual'] = dict(users=0, posts=0, media=0, projections=0, options=0)
        self.assertEqual(parse_output(MARKER + json.dumps(clean), run, True), clean)
        for key in clean['residual']:
            bad = copy.deepcopy(clean); bad['residual'][key] = 1
            with self.assertRaisesRegex(AssertionError, '^Editor toolbar fixture identity invalid$'):
                parse_output(MARKER + json.dumps(bad), run, True)

    def test_storage_verify_protocol_does_not_require_credentials(self):
        run, data = self.sample()
        data = {key:data[key] for key in ('run_id','fixture_tag')}
        data['verified'] = dict(posts=2, media=2)
        self.assertEqual(parse_output(MARKER+json.dumps(data),run,verify=True),data)
        data['verified']['media']=1
        with self.assertRaisesRegex(AssertionError,'^Editor toolbar fixture identity invalid$'):
            parse_output(MARKER+json.dumps(data),run,verify=True)

    def test_php_fixture_scope_ownership_and_manifest_protocol_offline(self):
        code = '''define('WEACT_EDITOR_TOOLBAR_OFFLINE',true);
require '/workspace/scripts/fixtures/editor-toolbar.php';
echo json_encode(EditorToolbarFixture::selfTest());'''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '-v', str(ROOT)+':/workspace:ro',
                                 PHP_IMAGE, 'php', '-r', code], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, 'Offline toolbar fixture protocol failed')
        self.assertGreaterEqual(json.loads(result.stdout)['assertions'], 20)


class EditorToolbarBrowserTests(unittest.TestCase):
    def test_native_tools_save_preview_scroll_geometry_and_keyboard(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1' or os.getenv('WEACT_EDITOR_TOOLBAR_TEST_ALLOW') != '1':
            self.skipTest('Toolbar native writes await root serialized dedicated opt-in')
        from playwright.sync_api import sync_playwright, expect
        base = os.getenv('WEACT_EDITOR_TOOLBAR_BASE_URL', 'http://localhost:18080').rstrip('/')
        parsed = urllib.parse.urlsplit(base)
        self.assertTrue(parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1')
                        and not parsed.username and not parsed.password and not parsed.path and not parsed.query and not parsed.fragment,
                        'Toolbar browser requires explicit loopback base')
        run = str(uuid.uuid4())
        command = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime', 'run', '--rm', '-T',
                   '--no-deps', '--user', '33:33', '-v', str(ROOT)+':/workspace:ro',
                   '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_EDITOR_TOOLBAR_TEST_ALLOW=1',
                   '-e', 'WEACT_TEST_RUN_ID='+run]

        def fixture(mode):
            try:
                result = subprocess.run(command + ['-e', 'WEACT_TEST_MODE='+mode, 'wpcli', 'wp', 'eval',
                    'require "/workspace/scripts/fixtures/editor-toolbar.php";'], cwd=ROOT,
                    capture_output=True, text=True, timeout=240)
                if result.returncode != 0:
                    raise ValueError()
                return parse_output(result.stdout, run, mode == 'cleanup', mode == 'verify')
            except Exception:
                raise AssertionError('Editor toolbar fixture '+mode+' failed') from None

        phase = 'setup'; failure = None; diagnostics = {}; page_errors = []

        def diagnose(page):
            try:
                state = page.evaluate("""() => {
                    const w=window.wp, c=window.WEACTCmsEditor;
                    let editor=false, blocks=false;try{editor=!!w?.data?.select('core/editor');blocks=!!w?.data?.select('core/block-editor');}catch{}
                    let native={};try{
                        const b=w?.data?.select('core/block-editor'), e=w?.data?.select('core/editor');
                        const lock=b?.getSettings?.()?.templateLock;
                        native={blockCount:b?.getBlocks?.()?.length??-1,
                            paragraphCount:b?.getBlocks?.()?.filter(x=>x.name==='core/paragraph').length??-1,
                            canInsertParagraph:b?.canInsertBlockType?.('core/paragraph')===true,
                            lock:['all','insert','contentOnly'].includes(lock)?lock:'none',
                            nativeSaveable:e?.isEditedPostSaveable?.()===true};
                    }catch{native={nativeProbeFailed:true};}
                    const button=[...document.querySelectorAll('[data-weact-editing-toolbar] button')].find(e=>e.textContent==='본문');
                    const rect=button?.getBoundingClientRect();
                    const hit=rect&&document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
                    return {ready:document.body.classList.contains('weact-editor-toolbar-ready'),
                        toolbarCount:document.querySelectorAll('[data-weact-editing-toolbar]').length,
                        hostCount:document.querySelectorAll('.weact-editor-workspace').length,
                        targetCount:document.querySelectorAll('.interface-interface-skeleton__content,.edit-post-layout__content').length,
                        scriptCount:document.querySelectorAll('script[src*="cms-simple-editor.js"]').length,
                        wp:!!w,components:!!w?.components,element:!!w?.element,
                        apiFetch:typeof w?.apiFetch==='function',editor,blocks,
                        contextEnabled:c?.enabled===true,contextEdit:c?.operations?.edit===true,
                        loginPage:!!document.querySelector('#loginform'),...native,
                        paragraphEnabled:!!button&&!button.disabled,
                        paragraphHit:!!button&&!!hit&&(hit===button||button.contains(hit)),
                        paragraphViewport:!!rect&&rect.y>=0&&rect.x>=0&&rect.bottom<=innerHeight&&rect.right<=innerWidth,
                        guideCount:document.querySelectorAll('.components-guide,.edit-post-welcome-guide').length,
                        modalCount:document.querySelectorAll('[role="dialog"]').length,
                        hitIsModal:!!hit&&!!hit.closest('[role="dialog"],.components-modal__screen-overlay'),
                        hitIsGuide:!!hit&&!!hit.closest('.components-guide,.edit-post-welcome-guide'),
                        canvasBlockCount:document.querySelectorAll('[data-block]').length};
                }""")
                diagnostics.update(state)
                diagnostics['frameCanvasBlockCount']=sum(frame.locator('[data-block]').count() for frame in page.frames
                    if owned_frame_url(frame.url,base))
                diagnostics['ownedBlobFrames']=sum(urllib.parse.urlsplit(frame.url).scheme=='blob' and owned_frame_url(frame.url,base) for frame in page.frames)
            except Exception:
                diagnostics['probeUnavailable']=True

        def classify(error):
            # Never return the message, stack, URL or server-supplied error text.
            message=str(error)
            if 'Timeout' in type(error).__name__:
                return 'timeout'
            for name in ('TypeError','ReferenceError','SyntaxError'):
                if name in message:
                    return name
            if isinstance(error,AssertionError):
                return 'assertion'
            return 'other'

        try:
            data = fixture('setup')
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(channel='chrome', headless=True)
                try:
                    for actor in ('administrator', 'operator'):
                        phase = actor + ' native tools'
                        user, post = data['users'][actor], data['posts'][actor]
                        context = browser.new_context(viewport={'width':1440, 'height':1000})
                        try:
                            phase=actor+' login'
                            context.route('**/*', lambda route: route.continue_() if
                                urllib.parse.urlsplit(route.request.url).netloc == parsed.netloc else route.abort())
                            edit_url=base+'/wp-admin/post.php?post='+str(post['id'])+'&action=edit'
                            context.request.get(base+'/wp-login.php')
                            response = context.request.post(base+'/wp-login.php', form={'log':user['username'],
                                'pwd':user['password'], 'wp-submit':'Log In', 'redirect_to':edit_url,
                                'testcookie':'1'})
                            if response.status != 200:
                                raise AssertionError()
                            page = context.new_page()
                            page.on('pageerror', lambda error: page_errors.append(classify(error)))
                            page.on('dialog', lambda dialog: dialog.accept() if dialog.type == 'beforeunload' else dialog.dismiss())
                            phase=actor+' editor navigation'
                            page.goto(edit_url, wait_until='domcontentloaded')
                            toolbar = page.locator('[data-weact-editing-toolbar]')
                            phase=actor+' toolbar visibility'
                            expect(toolbar).to_be_visible(timeout=45000)
                            phase=actor+' native stores'
                            page.wait_for_function("!!window.wp?.data.select('core/editor')?.getCurrentPostId()")
                            phase=actor+' operator editor scope'
                            scope=page.evaluate("""() => ({simple:document.body.classList.contains('weact-simple-editor'),
                                chrome:document.body.classList.contains('weact-client-editor-chrome'),
                                ready:document.body.classList.contains('weact-editor-toolbar-ready'),
                                code:wp.data.select('core/editor').getEditorSettings().codeEditingEnabled})""")
                            self.assertTrue(scope['ready'],'Replacement toolbar ready')
                            if actor=='operator':
                                self.assertTrue(scope['simple'] and scope['chrome'],'Existing CMS operator receives simplified tools')
                                self.assertIs(scope['code'],False,'Operator code editing hidden')
                                for selector in ('.editor-post-publish-panel__toggle','.editor-post-save-draft','.editor-post-preview'):
                                    for control in page.locator(selector).all():
                                        self.assertFalse(control.is_visible(),'Duplicate operator publishing controls hidden')
                            else:
                                self.assertFalse(scope['simple'] or scope['chrome'],'Administrator retains native developer interface')
                            phase=actor+' native welcome guide'
                            # A fresh temporary account gets core Gutenberg's welcome overlay.
                            # Dismiss that native guide using its actual close control; never
                            # force-click through an overlay or disable normal editor dialogs.
                            guide=page.locator('.components-guide,.edit-post-welcome-guide').first
                            if guide.count() and guide.is_visible():
                                close=guide.locator('.components-modal__header button')
                                self.assertEqual(close.count(),1,'Native welcome guide has one close control')
                                close.click()
                                expect(guide).not_to_be_visible()
                            page.evaluate("title => wp.data.dispatch('core/editor').editPost({title})", data['fixture_tag']+' '+actor)

                            def blocks():
                                return page.evaluate("""() => {
                                    const walk=bs=>bs.flatMap(b=>[{id:b.clientId,name:b.name,attrs:b.attributes,valid:b.isValid},...walk(b.innerBlocks||[])]);
                                    return walk(wp.data.select('core/block-editor').getBlocks());
                                }""")

                            def insert(label, name):
                                nonlocal phase
                                phase=actor+' click '+name
                                before = {b['id'] for b in blocks()}
                                toolbar.get_by_role('button', name=label, exact=True).click()
                                phase=actor+' insertion result '+name
                                page.wait_for_function("({before,name})=>wp.data.select('core/block-editor').getBlocks().some(b=>b.name===name&&!before.includes(b.clientId))", arg={'before':list(before),'name':name})
                                added = [b for b in blocks() if b['id'] not in before and b['name'] == name]
                                self.assertEqual(len(added), 1, 'Toolbar inserts one native block')
                                return added[0]['id']

                            paragraph = insert('본문', 'core/paragraph')
                            heading = insert('소제목', 'core/heading')
                            image = insert('사진', 'core/image')
                            gallery = insert('갤러리', 'core/gallery')
                            table = insert('표', 'core/table')
                            # The custom toolbar delegates to core blocks. Use Gutenberg's native
                            # state for fixture text/media attributes, never inject stored HTML.
                            phase=actor+' native media GET'
                            media = page.evaluate("""async id=>wp.apiFetch({path:'/wp/v2/media/'+id+'?context=edit'})""", post['attachment_id'])
                            phase=actor+' native fixture attributes'
                            page.evaluate("""({paragraph,heading,image,gallery,media,postId,text})=>{
                                const d=wp.data.dispatch('core/block-editor');
                                d.updateBlockAttributes(paragraph,{content:text.repeat(180)});
                                d.updateBlockAttributes(heading,{content:'도구막대 검증 소제목',level:2});
                                d.updateBlockAttributes(image,{id:media.id,url:media.source_url,alt:'임시 도구막대 이미지'});
                                d.replaceInnerBlocks(gallery,[wp.blocks.createBlock('core/image',{id:media.id,url:media.source_url,alt:'임시 갤러리 이미지'})],false);
                            }""", dict(paragraph=paragraph,heading=heading,image=image,gallery=gallery,media=media,postId=post['id'],text='임시 도구막대 본문 검증. '))
                            phase=actor+' link tool'
                            toolbar.get_by_role('button', name='링크', exact=True).click()
                            dialog = page.get_by_role('dialog', name='링크 추가')
                            dialog.get_by_label('주소 (http 또는 https)', exact=True).fill(base+'/?view=about')
                            dialog.get_by_label('표시할 글자', exact=True).fill('임시 링크 검증')
                            dialog.get_by_role('button', name='추가', exact=True).click()
                            expect(dialog).not_to_be_visible()
                            self.assertTrue(any('임시 링크 검증' in b['attrs'].get('content','') and '<a ' in b['attrs'].get('content','') for b in blocks()))
                            table_block = next(b for b in blocks() if b['id'] == table)
                            self.assertEqual(len(table_block['attrs']['body']),3)
                            self.assertEqual([len(row['cells']) for row in table_block['attrs']['body']], [2,2,2])
                            self.assertTrue(all(b['valid'] is not False for b in blocks()), 'Native blocks remain valid')

                            for width in (375,1440):
                                phase = actor+' geometry '+str(width)
                                page.set_viewport_size({'width':width,'height':900})
                                for label in ('본문','소제목','사진','갤러리','표','링크','임시 저장','미리보기'):
                                    phase=actor+' geometry '+str(width)+' '+label
                                    button=toolbar.get_by_role('button',name=label,exact=True)
                                    expect(button).to_be_visible()
                                    box=button.bounding_box()
                                    diagnostics['controlBox']={key:round(value,1) for key,value in box.items()} if box else None
                                    self.assertTrue(box and box['x']>=-1 and box['x']+box['width']<=width+1 and box['y']>=0 and box['y']+box['height']<=900,
                                                    'Toolbar control within viewport')
                                phase=actor+' editor scroll '+str(width)
                                scroll = False
                                for frame in page.frames:
                                    if not owned_frame_url(frame.url,base):
                                        continue
                                    scroll = frame.evaluate("""() => {
                                        const candidates=[...new Set([document.scrollingElement,...document.querySelectorAll('*')])].filter(Boolean);
                                        return candidates.filter(e=>{
                                            const s=getComputedStyle(e);
                                            const canvas=e.querySelector('.block-editor-block-list__layout,.block-editor-writing-flow,iframe[name="editor-canvas"]');
                                            return (canvas||e===document.scrollingElement)&&
                                                (/auto|scroll/.test(s.overflowY)||e===document.scrollingElement)&&e.scrollHeight>e.clientHeight+100;
                                        }).map(e=>{e.scrollTop=e.scrollHeight;return e.scrollTop;}).some(y=>y>100);
                                    }""") or scroll
                                self.assertTrue(scroll, 'Long editor body really scrolled')
                                phase=actor+' sticky toolbar '+str(width)
                                expect(toolbar).to_be_visible()
                                box=toolbar.bounding_box()
                                self.assertTrue(box and box['y']>=0 and box['y']+box['height']<900, 'Toolbar remains visible after scroll')
                                phase=actor+' keyboard focus '+str(width)
                                first=toolbar.get_by_role('button',name='본문',exact=True)
                                first.focus(); page.keyboard.press('ArrowRight')
                                expect(toolbar.get_by_role('button',name='소제목',exact=True)).to_be_focused()
                                page.keyboard.press('Home'); expect(first).to_be_focused()
                                self.assertTrue(first.evaluate("e=>e.matches(':focus-visible')"), 'Keyboard toolbar focus visible')
                                self.assertTrue(first.evaluate("e=>{const s=getComputedStyle(e);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2&&s.outlineColor!=='transparent'&&s.outlineColor!=='rgba(0, 0, 0, 0)';}"), 'Keyboard focus outline visible')

                            phase=actor+' save and reload'
                            toolbar.get_by_role('button',name='임시 저장',exact=True).click()
                            page.wait_for_function("()=>!wp.data.select('core/editor').isSavingPost()&&wp.data.select('core/editor').didPostSaveRequestSucceed()&&!wp.data.select('core/editor').isEditedPostDirty()")
                            saved=page.evaluate("""async id=>{const p=await wp.apiFetch({path:'/wp/v2/weact-stories/'+id+'?context=edit'});
                                return {status:p.status,raw:p.content.raw};}""",post['id'])
                            self.assertEqual(saved['status'],'draft')
                            for block in ('paragraph','heading','image','gallery','table'):
                                self.assertIn('wp:'+block,saved['raw'])
                            # context=edit correctly injects runtime media nonce URLs.
                            # The PHP verify operation checks nonce-free persisted DB content.
                            page.reload(wait_until='domcontentloaded'); expect(toolbar).to_be_visible(timeout=45000)
                            page.wait_for_function("!!window.wp?.data.select('core/editor')?.getCurrentPostId()")
                            self.assertTrue(all(b['valid'] is not False for b in blocks()))
                            canvas = page.frame_locator('iframe[name="editor-canvas"]') if page.locator('iframe[name="editor-canvas"]').count() else page
                            editor_images = canvas.locator('.wp-block-image img')
                            self.assertGreaterEqual(editor_images.count(),2)
                            for index in range(editor_images.count()):
                                self.assertTrue(editor_images.nth(index).evaluate("async i=>{try{await i.decode();return i.naturalWidth>0;}catch{return false;}}"), 'Reloaded native editor image decodes')
                            phase=actor+' preview'
                            with context.expect_page() as popup:
                                toolbar.get_by_role('button',name='미리보기',exact=True).click()
                            preview=popup.value
                            preview.wait_for_url(lambda url: urllib.parse.urlsplit(url).netloc==parsed.netloc,timeout=45000)
                            preview.wait_for_load_state('domcontentloaded')
                            result=context.request.get(preview.url)
                            self.assertEqual(result.status,200,'Authorized toolbar preview succeeds')
                            self.assertIn('no-store',result.headers.get('cache-control',''),'Private preview bypasses shared cache')
                            expect(preview.locator('.cms-body')).to_contain_text('도구막대 검증 소제목')
                            expect(preview.locator('.cms-body table')).to_be_visible()
                            preview.locator('.cms-body img').first.wait_for(state='visible')
                            self.assertTrue(preview.evaluate("async()=>{const imgs=[...document.querySelectorAll('.cms-body img')];return imgs.length>=2&&(await Promise.all(imgs.map(async i=>{try{await i.decode();return i.naturalWidth>0;}catch{return false;}}))).every(Boolean);}"))
                            # Never serialize preview.location: it carries the scoped nonce.
                            preview.close()
                        except Exception as error:
                            if 'page' in locals() and not page.is_closed():
                                diagnose(page)
                            diagnostics['errorClass']=classify(error)
                            diagnostics['pageErrors']={name:page_errors.count(name) for name in ('TypeError','ReferenceError','SyntaxError','other')}
                            raise
                        finally:
                            context.close()
                finally:
                    browser.close()
            phase='persisted storage verification'
            fixture('verify')
        except Exception:
            failure='Editor toolbar native QA failed during '+phase+'; safe_state='+json.dumps(diagnostics,sort_keys=True)
        finally:
            try:
                clean=fixture('cleanup')
                print('EDITOR_TOOLBAR_CLEANUP='+json.dumps(clean['residual'],sort_keys=True))
            except Exception:
                failure='Editor toolbar owned cleanup failed; preserve fixtures for inspection'
        if failure:
            self.fail(failure)


if __name__ == '__main__':
    unittest.main()
