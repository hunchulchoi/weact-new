"""Scoped client CMS browser checks; actual stage writes need a dedicated opt-in.

Fixture credentials and signed preview URLs stay in memory. No screenshots,
traces, HAR, videos, response bodies or raw fixture output are persisted.
"""
import json
import os
import pathlib
import subprocess
import unittest
import urllib.parse
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_CLIENT_CMS_FIXTURE_JSON='


def _parse_fixture_output(output, expected_run):
    try:
        canonical = str(uuid.UUID(expected_run))
        if canonical != expected_run:
            raise ValueError()
        markers = [line[len(MARKER):] for line in output.splitlines() if line.startswith(MARKER)]
        if len(markers) != 1:
            raise ValueError()
        data = json.loads(markers[0])
        tag = 'client-cms-' + canonical.replace('-', '')
        if data['run_id'] != canonical or data['fixture_tag'] != tag:
            raise ValueError()
        names = set(data['users'])
        if names not in ({'editor', 'viewer'}, {'editor', 'viewer', 'developer'}):
            raise ValueError()
        user_ids = []
        for name, user in data['users'].items():
            if type(user['id']) is not int or user['id'] < 1 or user['username'] != tag + '-' + name:
                raise ValueError()
            if not isinstance(user['password'], str) or not 8 <= len(user['password']) <= 256:
                raise ValueError()
            user_ids.append(user['id'])
        if len(set(user_ids)) != len(user_ids):
            raise ValueError()
        if set(data['posts']) != {'about', 'rescue', 'other', 'press', 'unknown'}:
            raise ValueError()
        post_ids = []
        public_ids = []
        for post in data['posts'].values():
            if type(post['id']) is not int or post['id'] < 1:
                raise ValueError()
            if str(uuid.UUID(post['public_id'])) != post['public_id']:
                raise ValueError()
            post_ids.append(post['id']);public_ids.append(post['public_id'])
        if len(set(post_ids)) != len(post_ids) or len(set(public_ids)) != len(public_ids):
            raise ValueError()
        return data
    except Exception:
        raise AssertionError('Client CMS fixture identity invalid') from None


class ClientCmsFixtureProtocolTests(unittest.TestCase):
    def sample(self):
        run = str(uuid.uuid4())
        tag = 'client-cms-' + run.replace('-', '')
        data = {'run_id': run, 'fixture_tag': tag,
                'users': {name: {'id': index, 'username': tag + '-' + name,
                                 'password': 'fixture-secret-only'}
                          for index, name in enumerate(('editor', 'viewer'), 1)},
                'posts': {name: {'id': index, 'public_id': str(uuid.uuid4())}
                          for index, name in enumerate(('about', 'rescue', 'other', 'press', 'unknown'), 11)}}
        return run, data

    def test_owned_fixture_identity_parses_without_logging_credentials(self):
        run, data = self.sample()
        self.assertEqual(_parse_fixture_output(MARKER + json.dumps(data), run), data)
        data['users']['developer'] = {'id': 3, 'username': data['fixture_tag'] + '-developer',
                                     'password': 'temporary-developer-secret'}
        self.assertEqual(_parse_fixture_output(MARKER + json.dumps(data), run), data)

    def test_malformed_or_foreign_identity_errors_never_echo_secret(self):
        run, data = self.sample()
        cases = []
        wrong = json.loads(json.dumps(data));wrong['run_id'] = str(uuid.uuid4());cases.append(wrong)
        wrong = json.loads(json.dumps(data));wrong['users']['editor']['username'] = 'real-admin';cases.append(wrong)
        wrong = json.loads(json.dumps(data));wrong['posts']['about']['id'] = True;cases.append(wrong)
        wrong = json.loads(json.dumps(data));wrong['users']['viewer']['id'] = wrong['users']['editor']['id'];cases.append(wrong)
        wrong = json.loads(json.dumps(data));wrong['posts']['press']['public_id'] = 'fixture-secret-only';cases.append(wrong)
        for case in cases:
            with self.subTest(case=cases.index(case)):
                with self.assertRaisesRegex(AssertionError, '^Client CMS fixture identity invalid$') as raised:
                    _parse_fixture_output(MARKER + json.dumps(case), run)
                self.assertNotIn('fixture-secret-only', str(raised.exception))

    def test_duplicate_or_missing_fixture_marker_is_rejected(self):
        run, data = self.sample()
        for output in ('fixture-secret-only', (MARKER + json.dumps(data) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Client CMS fixture identity invalid$'):
                _parse_fixture_output(output, run)


class ClientCmsBrowserTests(unittest.TestCase):
    def test_client_menu_scope_editor_preview_publication_and_revocation(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1' or os.getenv('WEACT_CLIENT_CMS_TEST_ALLOW') != '1':
            self.skipTest('Client CMS browser writes need root serialized dedicated opt-in')
        from playwright.sync_api import expect, sync_playwright
        runtime = ROOT / '.env.runtime'
        self.assertTrue(runtime.is_file(), 'Client CMS test runtime unavailable')
        ports = [line.split('=', 1)[1] for line in runtime.read_text().splitlines()
                 if line.startswith('WEBPORT=')]
        self.assertEqual(len(ports), 1, 'Client CMS loopback port unavailable')
        self.assertTrue(ports[0].isdigit() and 1 <= int(ports[0]) <= 65535,
                        'Client CMS loopback port invalid')
        base = 'http://localhost:' + ports[0]
        run = str(uuid.uuid4())
        command = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                   'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                   '-v', str(ROOT) + ':/workspace:ro', '-e', 'WEACT_STAGE_TEST_ALLOW=1',
                   '-e', 'WEACT_CLIENT_CMS_TEST_ALLOW=1', '-e', 'WEACT_TEST_RUN_ID=' + run]

        def fixture(mode, post_id=None):
            extra = [] if post_id is None else ['-e', 'WEACT_TEST_POST_ID=' + str(post_id)]
            try:
                result = subprocess.run(command + ['-e', 'WEACT_TEST_MODE=' + mode] + extra
                    + ['wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/client-cms.php";'],
                    cwd=ROOT, capture_output=True, text=True, timeout=180)
            except Exception:
                raise AssertionError('Client CMS fixture operation failed') from None
            if result.returncode != 0:
                raise AssertionError('Client CMS fixture ' + mode + ' failed')
            return result.stdout

        phase = 'fixture setup'
        try:
            data = _parse_fixture_output(fixture('setup'), run)
            tag, posts = data['fixture_tag'], data['posts']
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(channel='chrome', headless=True)
                contexts = []
                try:
                    editor = browser.new_context(viewport={'width': 1440, 'height': 1000})
                    viewer = browser.new_context(viewport={'width': 375, 'height': 900})
                    anonymous = browser.new_context()
                    contexts.extend((editor, viewer, anonymous))
                    for context in contexts:
                        context.route('**/*', lambda route: route.continue_()
                            if urllib.parse.urlparse(route.request.url).hostname == 'localhost' else route.abort())

                    def login(context, name):
                        user = data['users'][name]
                        landing = '/wp-admin/plugins.php' if name == 'developer' else '/wp-admin/'
                        context.request.get(base + '/wp-login.php')
                        context.request.post(base + '/wp-login.php', form={
                            'log': user['username'], 'pwd': user['password'],
                            'wp-submit': 'Log In', 'redirect_to': base + landing, 'testcookie': '1'})
                        page = context.new_page();page.set_default_timeout(20000)
                        page.on('dialog', lambda dialog: dialog.accept() if dialog.type == 'beforeunload' else dialog.dismiss())
                        page.goto(base + landing, wait_until='domcontentloaded')
                        self.assertNotIn('wp-login.php', page.url, 'Client CMS session unavailable')
                        return page

                    phase = 'client menu policy'
                    phase = 'editor login'
                    page = login(editor, 'editor')
                    phase = 'viewer login'
                    view_page = login(viewer, 'viewer')
                    for name, workspace in (('editor', page), ('viewer', view_page)):
                        phase = name + ' workspace visible'
                        expect(workspace.locator('#weact-workspace')).to_be_visible()
                        phase = name + ' workspace loaded'
                        expect(workspace.locator('#weact-workspace')).not_to_have_attribute('aria-busy', 'true')
                    phase = 'viewer workspace nonce'
                    viewer_nonce = view_page.locator('#weact-workspace').get_attribute('data-nonce')
                    self.assertTrue(viewer_nonce, 'Client CMS viewer nonce unavailable')
                    for resource in ('about', 'stories.rescue', 'adopt'):
                        phase = 'editor allowed menu ' + resource
                        expect(page.locator('#cw-resource-nav button[data-weact-resource="' + resource + '"]')).to_be_visible()
                    for resource in ('stories.press', 'stories.report', 'donate'):
                        phase = 'editor forbidden menu ' + resource
                        self.assertEqual(page.locator('[data-weact-resource="' + resource + '"]').count(), 0)
                    for resource in ('about', 'stories.press'):
                        phase = 'viewer allowed menu ' + resource
                        expect(view_page.locator('#cw-resource-nav button[data-weact-resource="' + resource + '"]')).to_be_visible()
                    phase = 'native maintenance menus hidden'
                    self.assertEqual(view_page.locator('[data-weact-resource="stories.rescue"]').count(), 0)
                    for workspace in (page, view_page):
                        self.assertEqual(workspace.locator('#menu-plugins, #menu-appearance').count(), 0)
                        self.assertEqual(workspace.locator('#adminmenu a[href="users.php"]').count(), 0)

                    phase = 'owned scoped grid to Gutenberg'
                    page.locator('#cw-resource-nav button[data-weact-resource="stories.rescue"]').click()
                    page.locator('#cw-q').fill(tag)
                    page.locator('#cw-filter').evaluate('(form) => form.requestSubmit()')
                    row = page.locator('#cw-table tbody tr[data-id="' + str(posts['rescue']['id']) + '"]')
                    expect(row).to_contain_text(tag + ' rescue')
                    row.get_by_role('link', name='수정', exact=True).click()
                    page.wait_for_url('**/post.php?**')
                    self.assertEqual(urllib.parse.parse_qs(urllib.parse.urlsplit(page.url).query)['post'], [str(posts['rescue']['id'])])
                    page.wait_for_function('() => window.wpApiSettings && window.wpApiSettings.nonce')
                    nonce = page.evaluate('window.wpApiSettings.nonce')
                    headers = {'X-WP-Nonce': nonce, 'Content-Type': 'application/json'}

                    def endpoint(name):
                        kind = 'weact-pages' if name in ('about', 'unknown') else 'weact-stories'
                        return base + '/wp-json/wp/v2/' + kind + '/' + str(posts[name]['id'])

                    phase = 'allowed resource and other-author edit'
                    for name in ('about', 'rescue', 'other'):
                        self.assertEqual(editor.request.get(endpoint(name) + '?context=edit', headers=headers).status, 200)
                    self.assertEqual(editor.request.post(endpoint('about'), headers=headers,
                        data=json.dumps({'title': tag + ' 안내 수정', 'content':
                            '<!-- wp:paragraph --><p>합성 안내 수정</p><!-- /wp:paragraph -->'})).status, 200)
                    phase = 'explicit scoped new story creation'
                    created = editor.request.post(base + '/wp-json/wp/v2/weact-stories', headers=headers,
                        data=json.dumps({'title': tag + ' created', 'status': 'draft',
                            'content': '<!-- wp:paragraph --><p>합성 신규 소식</p><!-- /wp:paragraph -->',
                            'meta': {'_weact_board_tab': 'rescue', '_weact_content_kind': 'story'}}))
                    self.assertEqual(created.status, 201, 'Explicit scoped client draft creation rejected')
                    fixture('claim-post', created.json()['id'])
                    for target in ('press', 'notice'):
                        blocked_create = editor.request.post(base + '/wp-json/wp/v2/weact-stories', headers=headers,
                            data=json.dumps({'title': tag + ' forbidden create ' + target, 'status': 'draft',
                                'meta': {'_weact_board_tab': target,
                                         '_weact_content_kind': 'notice' if target == 'notice' else 'story'}}))
                        if blocked_create.status == 201:
                            fixture('claim-post', blocked_create.json()['id'])
                        self.assertIn(blocked_create.status, (403, 404))
                    phase = 'forbidden resource direct REST and media'
                    for name in ('press', 'unknown'):
                        self.assertIn(editor.request.get(base + '/wp-admin/post.php?post='
                            + str(posts[name]['id']) + '&action=edit').status, (403, 404))
                        self.assertIn(editor.request.get(endpoint(name) + '?context=edit', headers=headers).status, (403, 404))
                        blocked = editor.request.post(endpoint(name), headers=headers,
                            data=json.dumps({'title': tag + ' forbidden'}))
                        self.assertIn(blocked.status, (403, 404))
                    self.assertIn(editor.request.post(endpoint('about'), headers=headers,
                        data=json.dumps({'meta': {'_weact_menu_resource': 'stories.press'}})).status, (400, 403))
                    self.assertIn(editor.request.post(endpoint('rescue'), headers=headers,
                        data=json.dumps({'meta': {'_weact_board_tab': 'press'}})).status, (400, 403))
                    self.assertIn(editor.request.delete(endpoint('rescue'), headers=headers).status, (403, 404))
                    self.assertIn(editor.request.post(base + '/wp-json/wp/v2/users/' + str(data['users']['editor']['id']),
                        headers=headers, data=json.dumps({'roles': ['administrator']})).status, (400, 403))
                    self.assertIn(editor.request.get(base + '/wp-json/weact/v1/manage/cms/' + str(posts['press']['id'])
                        + '/preview', headers=headers).status, (403, 404))
                    self.assertIn(editor.request.post(base + '/wp-json/weact/v1/manage/animals', headers=headers,
                        data=json.dumps({'animal': {'name': tag + ' forbidden animal'}})).status, (403, 404))
                    fixture('verify')

                    phase = 'allowed native photo upload'
                    image_bytes = (ROOT / 'fixtures/images/synthetic-001.png').read_bytes()
                    upload = editor.request.post(base + '/wp-json/wp/v2/media', headers={'X-WP-Nonce': nonce},
                        multipart={'post': str(posts['rescue']['id']), 'title': tag + ' photo',
                                   'file': {'name': tag + '.png', 'mimeType': 'image/png', 'buffer': image_bytes}})
                    self.assertEqual(upload.status, 201, 'Client owned native photo upload rejected')
                    image_id, image_url = upload.json()['id'], upload.json()['source_url']
                    self.assertIn(anonymous.request.get(image_url).status, (403, 404))
                    self.assertEqual(editor.request.get(image_url).status, 200)
                    self.assertIn(editor.request.post(base + '/wp-json/wp/v2/media', headers={'X-WP-Nonce': nonce},
                        multipart={'post': str(posts['press']['id']), 'title': tag + ' forbidden photo',
                                   'file': {'name': tag + '-denied.png', 'mimeType': 'image/png', 'buffer': image_bytes}}).status, (403, 404))

                    phase = 'native Gutenberg title paragraph table and image save'
                    title = tag + ' 편집 완료';paragraph = tag + ' 새 본문'
                    phase = 'native Gutenberg stores ready'
                    page.wait_for_function("() => window.wp && wp.blocks && wp.data && wp.data.select('core/editor') && wp.data.select('core/block-editor')")
                    phase = 'native Gutenberg save dispatch'
                    page.evaluate('''async d => {
                        const blocks = wp.blocks.createBlock;
                        const image = () => blocks('core/image', {id:d.image_id,url:d.image_url,alt:'합성 클라이언트 사진',sizeSlug:'large',linkDestination:'none'});
                        wp.data.dispatch('core/block-editor').resetBlocks([
                            blocks('core/paragraph', {content:d.paragraph}),
                            blocks('core/table', {hasFixedLayout:false,body:[{cells:[{content:'항목',tag:'td'},{content:'내용',tag:'td'}]}]}),
                            image(),blocks('core/gallery',{linkTo:'none'},[image()])]);
                        wp.data.dispatch('core/editor').editPost({title:d.title,status:'draft'});
                        await wp.data.dispatch('core/editor').savePost();
                    }''', {'title': title, 'paragraph': paragraph, 'image_id': image_id, 'image_url': image_url})
                    phase = 'native Gutenberg saved REST readback'
                    saved = editor.request.get(endpoint('rescue') + '?context=edit', headers=headers)
                    self.assertEqual(saved.status, 200)
                    phase = 'native Gutenberg saved title readback'
                    self.assertEqual(saved.json()['title']['raw'], title)
                    for block in ('wp:paragraph', 'wp:table', 'wp:image', 'wp:gallery'):
                        phase = 'native Gutenberg saved block ' + block
                        self.assertIn(block, saved.json()['content']['raw'])
                    phase = 'native Gutenberg saved nonce removal'
                    self.assertIn('Client CMS owned storage assertions passed: 6', fixture('verify-storage'))
                    phase = 'native Gutenberg saved blocks reload'
                    page.reload(wait_until='domcontentloaded')
                    page.wait_for_function("() => wp.data.select('core/editor').getEditedPostContent().includes('wp:table')")
                    invalid = page.evaluate("() => {const walk=bs=>bs.flatMap(b=>[...(b.isValid===false?[b.name]:[]),...walk(b.innerBlocks||[])]);return walk(wp.data.select('core/block-editor').getBlocks());}")
                    phase = 'native Gutenberg saved blocks validity'
                    self.assertEqual(invalid, [], 'Client saved blocks became invalid')

                    phase = 'authorized preview and guest draft fence'
                    public_url = base + '/?content=' + posts['rescue']['public_id']
                    self.assertEqual(anonymous.request.get(public_url).status, 404)
                    preview_response = editor.request.get(base + '/wp-json/weact/v1/manage/cms/' + str(posts['rescue']['id']) + '/preview', headers=headers)
                    self.assertEqual(preview_response.status, 200)
                    preview = preview_response.json()['url']
                    self.assertEqual(urllib.parse.urlsplit(preview).hostname, 'localhost')
                    self.assertIn(anonymous.request.get(preview).status, (403, 404))
                    preview_page = editor.new_page();preview_page.goto(preview, wait_until='domcontentloaded')
                    expect(preview_page.locator('main')).to_contain_text(paragraph)
                    expect(preview_page.locator('main table')).to_be_visible()
                    for img in preview_page.locator('main .wp-block-image img').all():
                        self.assertTrue(img.evaluate('async i => {await i.decode();return i.naturalWidth>0}'))
                    preview_page.close()

                    phase = 'publish to exact public URL'
                    self.assertEqual(editor.request.post(endpoint('rescue'), headers=headers,
                        data=json.dumps({'status': 'publish'})).status, 200)
                    public_page = anonymous.new_page();response = public_page.goto(public_url, wait_until='domcontentloaded')
                    self.assertEqual(response.status, 200)
                    expect(public_page.locator('main')).to_contain_text(title)
                    expect(public_page.locator('main')).to_contain_text(paragraph)
                    expect(public_page.locator('main table')).to_be_visible()
                    self.assertGreaterEqual(public_page.locator('main .wp-block-image img').count(), 2)
                    for img in public_page.locator('main .wp-block-image img').all():
                        self.assertNotIn('_wpnonce', img.get_attribute('src'))
                        self.assertTrue(img.evaluate('async i => {await i.decode();return i.naturalWidth>0}'))
                    public_page.close()

                    phase = 'read-only client and self-escalation fences'
                    view_headers = {'X-WP-Nonce': viewer_nonce, 'Content-Type': 'application/json'}
                    for name in ('about', 'press', 'rescue'):
                        self.assertIn(viewer.request.post(endpoint(name), headers=view_headers,
                            data=json.dumps({'title': tag + ' viewer forbidden'})).status, (403, 404))
                    readonly_preview = viewer.request.get(base + '/wp-json/weact/v1/manage/cms/'
                        + str(posts['press']['id']) + '/preview', headers=view_headers)
                    self.assertEqual(readonly_preview.status, 200)
                    readonly_url = readonly_preview.json()['url']
                    self.assertEqual(urllib.parse.urlsplit(readonly_url).hostname, 'localhost')
                    self.assertIn(anonymous.request.get(readonly_url).status, (403, 404))
                    readonly_page = viewer.new_page()
                    readonly_page.goto(readonly_url, wait_until='domcontentloaded')
                    expect(readonly_page.locator('main')).to_contain_text(tag + ' press')
                    readonly_page.close()
                    self.assertIn(viewer.request.get(base + '/wp-json/weact/v1/manage/cms/' + str(posts['rescue']['id'])
                        + '/preview', headers=view_headers).status, (403, 404))
                    self.assertIn(viewer.request.get(base + '/wp-json/weact/v1/manage/animals', headers=view_headers).status, (403, 404))
                    fixture('verify')

                    phase = 'permission revocation invalidates open editor and image'
                    fixture('revoke')
                    self.assertIn(editor.request.post(endpoint('rescue'), headers=headers,
                        data=json.dumps({'title': tag + ' revoked forbidden'})).status, (403, 404))
                    self.assertIn(editor.request.post(endpoint('rescue') + '/autosaves', headers=headers,
                        data=json.dumps({'content': '<!-- wp:paragraph --><p>revoked</p><!-- /wp:paragraph -->'})).status, (403, 404))
                    self.assertIn(editor.request.get(base + '/wp-json/weact/v1/manage/cms/' + str(posts['rescue']['id'])
                        + '/preview', headers=headers).status, (403, 404))
                    self.assertIn(editor.request.get(image_url).status, (403, 404))
                    fixture('verify')
                    fixture('grant')
                    self.assertEqual(editor.request.post(endpoint('rescue'), headers=headers,
                        data=json.dumps({'status': 'draft'})).status, 200)
                    self.assertEqual(anonymous.request.get(public_url).status, 404)

                    phase = 'developer full WordPress admin regression'
                    self.assertIn('developer', data['users'], 'Temporary developer fixture unavailable')
                    developer = browser.new_context();contexts.append(developer)
                    developer.route('**/*', lambda route: route.continue_()
                        if urllib.parse.urlparse(route.request.url).hostname == 'localhost' else route.abort())
                    developer_page = login(developer, 'developer')
                    self.assertGreater(developer_page.locator('#menu-plugins').count(), 0)
                    self.assertGreater(developer_page.locator('#menu-users').count(), 0)
                    self.assertGreater(developer_page.locator('#menu-appearance').count(), 0)
                    developer_page.goto(base + '/wp-admin/post.php?post=' + str(posts['press']['id']) + '&action=edit', wait_until='domcontentloaded')
                    developer_page.wait_for_function('() => window.wpApiSettings && window.wpApiSettings.nonce')
                    phase = 'complete'
                finally:
                    for context in contexts:
                        context.close()
                    browser.close()
        except Exception:
            raise AssertionError('Client CMS browser phase failed: ' + phase) from None
        finally:
            try:
                cleaned = fixture('cleanup')
                if 'data' in locals():
                    self.assertIn('Client CMS owned fixture cleanup complete', cleaned)
            except Exception:
                raise AssertionError('Client CMS cleanup failed after phase: ' + phase) from None


if __name__ == '__main__':
    unittest.main(verbosity=2)
