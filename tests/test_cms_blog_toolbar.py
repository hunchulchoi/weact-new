"""Offline actual React toolbar DOM, native canvas scrolling and block actions."""
import json
import pathlib
import subprocess
import unittest

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'wp-content/plugins/weact-core/assets'
IMAGE = 'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a'


class CmsBlogToolbarTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scripts = {}
        for name in ('react', 'react-dom'):
            r = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'cat', IMAGE,
                                '/usr/src/wordpress/wp-includes/js/dist/vendor/' + name + '.min.js'],
                               capture_output=True, text=True, timeout=30)
            if r.returncode:
                raise AssertionError('Pinned native React fixture unavailable')
            cls.scripts[name] = r.stdout
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(channel='chrome', headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.playwright.stop()

    def open_editor(self, width=1440, client=True, edit=True, published=True, fail_save=False):
        context = self.browser.new_context(viewport={'width': width, 'height': 900})
        self.addCleanup(context.close)
        config = {'enabled': True, 'label': '구조 소식', 'resource': 'stories.rescue',
                  'back_url': 'http://cms-editor.test/wp-admin/admin.php?page=weact-workspace',
                  'public_url': 'http://cms-editor.test/?view=stories&tab=rescue',
                  'operations': {'view': True, 'edit': edit, 'create': False, 'delete': False}}
        script = """
            window.fixture={inserted:[],saved:0,savedStatuses:[],previews:0,post_status:window.fixtureOptions.published?'publish':'draft',failSave:window.fixtureOptions.fail_save};
            const h=React.createElement;
            const Button=({children,variant,...props})=>h('button',{...props,className:variant==='primary'?'is-primary':''},children);
            const editor={isSavingPost:()=>false,isEditedPostDirty:()=>false,getCurrentPostId:()=>7,
                isEditedPostSaveable:()=>true,getEditedPostAttribute:()=>fixture.post_status,didPostSaveRequestSucceed:()=>!fixture.failSave};
            const actions={insertBlocks:b=>fixture.inserted.push(b),savePost:async()=>{fixture.saved++;fixture.savedStatuses.push(fixture.post_status)},editPost:v=>{if(v.status)fixture.post_status=v.status},
                lockPostSaving:()=>{},lockPostAutosaving:()=>{},autosave:async()=>{}};
            window.wp={element:{createElement:h,createRoot:ReactDOM.createRoot,useState:React.useState,useRef:React.useRef,useEffect:React.useEffect},
                components:{Button,Modal:({children,title,aria,onRequestClose})=>h('div',{role:'dialog','aria-label':title,'aria-describedby':aria?.describedby},title,children,h('button',{onClick:onRequestClose},'닫기')),
                    TextControl:({label,value,onChange})=>h('label',null,label,h('input',{value,onChange:e=>onChange(e.target.value)}))},
                data:{useSelect:fn=>fn(()=>editor),select:()=>editor,dispatch:()=>actions},
                blocks:{createBlock:(name,attributes)=>({name,attributes})},apiFetch:async()=>({url:'http://cms-editor.test/?content=preview'})};
            window.open=()=>{fixture.previews++;return {opener:null,location:{},close:()=>{}}};
        """
        classes = 'weact-blog-editor' + (' weact-simple-editor' if client else '')
        html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>'
        html += 'body{margin:0}.native-header{height:50px}.interface-interface-skeleton__content{height:700px;overflow:auto;position:relative}.native-editor-canvas{height:1800px;padding:20px}button{font:inherit;padding:8px;border:1px solid #bbb;background:white;cursor:pointer}*{box-sizing:border-box}'
        html += (ASSETS / 'cms-simple-editor.css').read_text() + '</style></head><body class="' + classes + '">'
        html += '<header class="native-header"><button id="native-publish">Native Publish</button></header><main class="interface-interface-skeleton__content"><section class="native-editor-canvas" contenteditable="true">기존 본문</section></main>'
        html += '<script src="/react.js"></script><script src="/react-dom.js"></script><script>window.WEACTCmsEditor=' + json.dumps(config) + ';window.fixtureOptions=' + json.dumps({'published': published, 'fail_save': fail_save}) + ';' + script + '</script><script src="/toolbar.js"></script></body></html>'

        def route(req):
            path = req.request.url.rsplit('/', 1)[-1]
            if path == 'toolbar.js':
                req.fulfill(content_type='application/javascript', body=(ASSETS / 'cms-simple-editor.js').read_text())
            elif path in ('react.js', 'react-dom.js'):
                req.fulfill(content_type='application/javascript', body=self.scripts[path[:-3]])
            else:
                req.fulfill(content_type='text/html', body=html)
        context.route('**/*', route)
        page = context.new_page();page.goto('http://cms-editor.test/wp-admin/post.php', wait_until='load')
        expect(page.get_by_role('toolbar', name='글 편집 도구')).to_be_visible()
        expect(page.locator('body')).to_have_class(__import__('re').compile('weact-editor-toolbar-ready'))
        return page

    def test_toolbar_stays_above_native_canvas_and_wraps_on_mobile(self):
        for width in (375, 1440):
            with self.subTest(width=width):
                page = self.open_editor(width)
                box = page.locator('.weact-editor-workspace').bounding_box()
                page.locator('.weact-editor-workspace').screenshot(path=str(ROOT / 'artifacts' / ('cms-blog-toolbar-' + str(width) + '.png')))
                self.assertLess(box['height'], 260, 'Toolbar must leave room for writing on mobile')
                page.locator('.interface-interface-skeleton__content').evaluate('(e)=>{e.scrollTop=600}')
                after = page.locator('.weact-editor-workspace').bounding_box()
                self.assertAlmostEqual(box['y'], after['y'], delta=1, msg='Toolbar must remain above scrolling native blocks')
                self.assertTrue(page.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'Toolbar overflows viewport')
                expect(page.locator('.native-editor-canvas')).to_contain_text('기존 본문')

    def test_tools_insert_native_blocks_keyboard_save_preview_and_developer_preservation(self):
        page = self.open_editor(client=False)
        for label in ('본문', '소제목', '사진', '갤러리', '표', '목록'):
            page.get_by_role('button', name=label, exact=True).click()
        names = page.evaluate('fixture.inserted.map(b=>b.name)')
        self.assertEqual(names, ['core/paragraph', 'core/heading', 'core/image', 'core/gallery', 'core/table', 'core/list'])
        self.assertEqual(page.evaluate('fixture.inserted[4].attributes.body.length'), 3)
        page.get_by_role('button', name='변경 저장', exact=True).click()
        page.wait_for_function('fixture.saved===1')
        page.get_by_role('button', name='미리보기', exact=True).click();page.wait_for_function('fixture.previews===1')
        first = page.get_by_role('button', name='본문', exact=True);first.focus()
        self.assertEqual(page.get_by_role('toolbar').locator('button[tabindex="0"]').count(), 1, 'Toolbar exposes one keyboard entry point')
        page.keyboard.press('ArrowRight');expect(page.get_by_role('button', name='소제목', exact=True)).to_be_focused()
        page.keyboard.press('End');expect(page.get_by_role('button', name='미리보기', exact=True)).to_be_focused()
        page.keyboard.press('Tab');self.assertFalse(page.get_by_role('button', name='미리보기', exact=True).evaluate('(e)=>e===document.activeElement'))
        expect(page.locator('#native-publish')).to_be_visible()
        self.assertFalse(page.locator('body').evaluate("e=>e.classList.contains('weact-simple-editor')"))

    def test_view_only_toolbar_does_not_expose_write_controls(self):
        page = self.open_editor(edit=False)
        for label in ('본문', '사진', '표', '링크', '변경 저장', '게시'):
            expect(page.get_by_role('button', name=label, exact=True)).to_have_count(0)
        expect(page.get_by_role('button', name='미리보기', exact=True)).to_be_visible()

    def test_publish_failure_is_announced_inside_retained_modal(self):
        page = self.open_editor(published=False, fail_save=True)
        page.get_by_role('button', name='게시', exact=True).click()
        dialog = page.get_by_role('dialog', name='글 게시', exact=True)
        dialog.get_by_role('button', name='게시하기', exact=True).click()
        expect(dialog.get_by_role('alert')).to_contain_text('입력한 내용은 유지됩니다')
        expect(dialog).to_have_attribute('aria-describedby', 'weact-editor-publish-error')
        expect(dialog.locator('#weact-editor-publish-error')).to_be_visible()
        expect(dialog).to_be_visible()
        expect(page.locator('.native-editor-canvas')).to_contain_text('기존 본문')
        self.assertEqual(page.evaluate('fixture.saved'), 1)

    def test_invalid_link_error_is_announced_inside_modal_and_keeps_inputs(self):
        page = self.open_editor()
        page.get_by_role('button', name='링크', exact=True).click()
        dialog = page.get_by_role('dialog', name='링크 추가', exact=True)
        dialog.get_by_label('주소 (http 또는 https)', exact=True).fill('javascript:alert(1)')
        dialog.get_by_label('표시할 글자', exact=True).fill('참조 자료')
        dialog.get_by_role('button', name='추가', exact=True).click()
        expect(dialog.get_by_role('alert')).to_contain_text('올바른 주소')
        expect(dialog).to_have_attribute('aria-describedby', 'weact-editor-link-error')
        expect(dialog.locator('#weact-editor-link-error')).to_be_visible()
        expect(dialog.get_by_label('주소 (http 또는 https)', exact=True)).to_have_value('javascript:alert(1)')
        expect(dialog.get_by_label('표시할 글자', exact=True)).to_have_value('참조 자료')
        self.assertEqual(page.evaluate('fixture.inserted.length'), 0)

    def test_failed_publication_then_temporary_save_keeps_draft_and_content(self):
        page = self.open_editor(published=False, fail_save=True)
        canvas = page.locator('.native-editor-canvas')
        canvas.fill('원래 제목과 본문 편집은 그대로 유지합니다.')
        page.get_by_role('button', name='게시', exact=True).click()
        dialog = page.get_by_role('dialog', name='글 게시', exact=True)
        dialog.get_by_role('button', name='게시하기', exact=True).click()
        expect(dialog.get_by_role('alert')).to_be_visible()
        self.assertEqual(page.evaluate('fixture.post_status'), 'draft', 'Publish failure restores original draft state')
        dialog.get_by_role('button', name='닫기', exact=True).click()
        expect(dialog).to_have_count(0)
        expect(page.get_by_role('button', name='임시 저장', exact=True)).to_be_visible()
        page.evaluate('fixture.failSave=false')
        page.get_by_role('button', name='임시 저장', exact=True).click()
        page.wait_for_function('fixture.saved===2')
        self.assertEqual(page.evaluate('fixture.savedStatuses'), ['publish', 'draft'], 'Temporary save must not retry publication')
        expect(canvas).to_contain_text('원래 제목과 본문 편집은 그대로 유지합니다.')

    def test_successful_publication_closes_modal_and_change_save_remains_published(self):
        page = self.open_editor(published=False)
        page.get_by_role('button', name='게시', exact=True).click()
        dialog = page.get_by_role('dialog', name='글 게시', exact=True)
        dialog.get_by_role('button', name='게시하기', exact=True).click()
        expect(dialog).to_have_count(0)
        expect(page.get_by_role('button', name='변경 저장', exact=True)).to_be_visible()
        page.get_by_role('button', name='변경 저장', exact=True).click()
        page.wait_for_function('fixture.saved===2')
        self.assertEqual(page.evaluate('fixture.savedStatuses'), ['publish', 'publish'])


if __name__ == '__main__':
    unittest.main()
