"""Native CMS operator edit/preview/publish lifecycle on owned stage fixtures.

Root serializes this runner after CMS/media fixture setup is ready. Fixture
credentials stay in memory: no raw process output, traces, HAR, screenshots,
video, authentication headers, or signed preview links are logged.
"""
import base64
import json
import os
import pathlib
import re
import subprocess
import unittest
import urllib.parse
import uuid

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CmsBrowserTests(unittest.TestCase):
    def test_operator_native_blocks_preview_publication_and_hide(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('CMS browser writes require explicit stage opt-in')
        fixture_script = ROOT / 'tests/php/cms-stage-fixture.php'
        self.assertTrue(fixture_script.is_file(), 'Root CMS stage fixture is required')
        runtime = ROOT / '.env.runtime'
        self.assertTrue(runtime.is_file(), 'CMS browser runtime is required')
        settings = dict(line.split('=', 1) for line in runtime.read_text().splitlines()
                        if '=' in line and not line.lstrip().startswith('#'))
        base = 'http://localhost:' + settings['WEBPORT']
        run = str(uuid.uuid4())
        command = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                   'run', '--rm', '-T', '--no-deps', '--user', '33:33', '-e', 'WEACT_STAGE_TEST_ALLOW=1',
                   '-e', 'WEACT_TEST_RUN_ID=' + run]

        def fixture(mode):
            try:
                result = subprocess.run(command + ['-e', 'WEACT_TEST_MODE=' + mode,
                    'wpcli', 'eval-file', '/workspace/tests/php/cms-stage-fixture.php'],
                    cwd=ROOT, capture_output=True, text=True, timeout=180)
            except Exception:
                raise AssertionError('CMS fixture operation failed') from None
            if result.returncode != 0:
                message = next((m.group(1) for m in re.finditer(r'(?:Uncaught (?:RuntimeException|Error|Exception):|Error:) ([A-Za-z0-9 _().:-]{1,160})', result.stdout + result.stderr)), 'details withheld')
                raise AssertionError('CMS fixture ' + mode + ' failed: ' + message)
            return result.stdout

        phase = 'fixture setup'
        try:
            setup = fixture('setup')
            marker = next((line.removeprefix('WEACT_CMS_FIXTURE_JSON=')
                           for line in setup.splitlines() if line.startswith('WEACT_CMS_FIXTURE_JSON=')), None)
            if marker is None:
                raise AssertionError('CMS fixture identity missing')
            try:
                data = json.loads(marker)
                user = data['user']
                story_id = int(data['story_id'])
                attachment_id = int(data['attachment_id'])
                public_id = str(uuid.UUID(data['public_id']))
                preview = urllib.parse.urljoin(base, data['preview_url'])
            except Exception:
                raise AssertionError('CMS fixture identity invalid') from None
            if urllib.parse.urlparse(preview).hostname != 'localhost':
                raise AssertionError('CMS preview must remain on the local application origin')
            title = '합성 CMS 편집 ' + run
            paragraph = 'CMS 변경 본문 ' + run
            public_url = base + '/?content=' + public_id
            edit_url = base + '/wp-admin/post.php?post=' + str(story_id) + '&action=edit'
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(channel='chrome', headless=True)
                operator = browser.new_context(viewport={'width': 1440, 'height': 1000})
                anonymous = browser.new_context(viewport={'width': 1440, 'height': 1000})
                for context in (operator, anonymous):
                    context.route('**/*', lambda route: route.continue_()
                                  if urllib.parse.urlparse(route.request.url).hostname == 'localhost'
                                  else route.abort())
                try:
                    try:
                        operator.request.get(base + '/wp-login.php')
                        operator.request.post(base + '/wp-login.php', form={
                            'log': user['username'], 'pwd': user['password'],
                            'wp-submit': 'Log In', 'redirect_to': edit_url, 'testcookie': '1'})
                    except Exception:
                        raise AssertionError('CMS operator login failed') from None
                    page = operator.new_page()
                    page.set_default_timeout(20000)
                    page.on('dialog', lambda dialog: dialog.accept() if dialog.type == 'beforeunload' else dialog.dismiss())
                    phase = 'editor load'
                    page.goto(edit_url, wait_until='domcontentloaded')
                    self.assertNotIn('wp-login.php', page.url, 'CMS operator session unavailable')
                    page.wait_for_function('() => window.wpApiSettings && window.wpApiSettings.nonce')
                    nonce = page.evaluate('window.wpApiSettings.nonce')
                    headers = {'X-WP-Nonce': nonce, 'Content-Type': 'application/json'}
                    preview_response = operator.request.get(base + '/wp-json/weact/v1/manage/cms/' + str(story_id) + '/preview', headers=headers)
                    self.assertEqual(preview_response.status, 200, 'Operator CMS preview link unavailable')
                    preview = preview_response.json().get('url')
                    if not isinstance(preview, str) or urllib.parse.urlparse(preview).hostname != 'localhost':
                        raise AssertionError('CMS preview must be issued for the local authenticated session')
                    phase = 'media read'
                    media = operator.request.get(base + '/wp-json/wp/v2/media/' + str(attachment_id), headers=headers)
                    self.assertEqual(media.status, 200, 'Owned CMS attachment unavailable')
                    image_url = media.json()['source_url']
                    phase = 'native media upload'
                    upload = operator.request.post(base + '/wp-json/wp/v2/media', headers={'X-WP-Nonce': nonce},
                        multipart={'post': str(story_id), 'title': data['fixture_tag'] + ' upload',
                                   'file': {'name': data['fixture_tag'] + '-upload.png', 'mimeType': 'image/png',
                                            'buffer': base64.b64decode(data['test_image_base64'])}})
                    self.assertEqual(upload.status, 201, 'Native editor media upload failed')
                    attachment_id = upload.json()['id']
                    image_url = upload.json()['source_url']
                    self.assertIn('/cms-media/', image_url, 'Native upload did not use stage object delivery')
                    self.assertIn(anonymous.request.get(image_url).status, (403, 404), 'Unpublished native upload leaked')
                    self.assertEqual(operator.request.get(image_url).status, 200, 'Editor image preview unavailable')
                    self.assertEqual(urllib.parse.urlparse(image_url).hostname, 'localhost', 'CMS image must use application delivery')
                    image = ('<!-- wp:image {"id":' + str(attachment_id) + ',"sizeSlug":"large"} -->'
                             '<figure class="wp-block-image size-large"><img src="' + image_url + '" '
                             'alt="합성 CMS 사진" class="wp-image-' + str(attachment_id) + '"/></figure><!-- /wp:image -->')
                    content = ('<!-- wp:paragraph --><p>' + paragraph + '</p><!-- /wp:paragraph -->'
                        '<!-- wp:table {"hasFixedLayout":false} --><figure class="wp-block-table"><table><thead><tr><th>항목</th><th>설명</th></tr></thead>'
                        '<tbody><tr><td>CMS 표</td><td>' + run + '</td></tr></tbody></table></figure><!-- /wp:table -->'
                        + image + '<!-- wp:gallery {"linkTo":"none"} -->'
                        '<figure class="wp-block-gallery has-nested-images columns-default is-cropped">'
                        + image + '</figure><!-- /wp:gallery -->')
                    endpoint = base + '/wp-json/wp/v2/weact-stories/' + str(story_id)
                    phase = 'draft save'
                    saved = operator.request.post(endpoint, headers=headers,
                        data=json.dumps({'title': title, 'content': content, 'status': 'draft', 'meta': {'_weact_board_tab': 'press', '_weact_content_kind': 'story'}}))
                    self.assertEqual(saved.status, 200, 'Native CMS draft save failed')
                    self.assertEqual(saved.json()['title']['raw'], title)
                    self.assertIn('wp:table', saved.json()['content']['raw'])
                    self.assertIn('wp:gallery', saved.json()['content']['raw'])
                    self.assertEqual(saved.json()['meta']['_weact_board_tab'], 'press')
                    self.assertEqual(anonymous.request.get(public_url).status, 404, 'Draft CMS content leaked')
                    self.assertIn(anonymous.request.get(preview).status, (403, 404), 'Signed CMS preview allowed anonymous viewer')

                    # The native Gutenberg editor must load the saved blocks for
                    # an operator; REST mutations go through WordPress save hooks.
                    phase = 'editor reload'
                    page.reload(wait_until='domcontentloaded')
                    page.wait_for_function('() => window.wpApiSettings && window.wpApiSettings.nonce')
                    page.wait_for_function("() => document.querySelector('iframe[name=editor-canvas]') || document.querySelector('.editor-post-title__input')")
                    canvas_frame = page.locator('iframe[name="editor-canvas"]')
                    canvas = page.frame_locator('iframe[name="editor-canvas"]') if canvas_frame.count() else page
                    title_field = canvas.locator('.editor-post-title__input').first
                    expect(title_field).to_be_visible()
                    self.assertEqual(title_field.evaluate("el => 'value' in el ? el.value : el.textContent"), title)
                    expect(canvas.locator('.wp-block-table table').first).to_contain_text('CMS 표')
                    self.assertGreaterEqual(canvas.locator('.wp-block-image img').count(), 1)
                    page.wait_for_function("() => wp.data.select('core/editor').getEditedPostContent().includes('wp:gallery')")
                    phase = 'block validity'
                    invalid = page.evaluate('''() => { const walk = blocks => blocks.flatMap(b => [...(b.isValid === false ? [b.name] : []), ...walk(b.innerBlocks || [])]); return walk(wp.data.select('core/block-editor').getBlocks()); }''' )
                    self.assertEqual(invalid, [], 'Saved Gutenberg blocks must remain editable')
                    phase = 'editor image decode'
                    editor_images = canvas.locator('.wp-block-image img')
                    for index in range(editor_images.count()):
                        source = editor_images.nth(index).get_attribute('src')
                        check = operator.request.get(source)
                        self.assertEqual(check.status, 200, 'Editor raw content image endpoint failed; nonce=' + str('_wpnonce=' in source) + '; owner=' + source.split('/cms-media/')[-1].split('/')[0])
                    for index in range(editor_images.count()):
                        image = editor_images.nth(index)
                        image.scroll_into_view_if_needed()
                        self.assertTrue(image.evaluate('async image => { await image.decode(); return image.naturalWidth > 0 }'), 'CMS editor image failed to decode')
                    phase = 'preview rendering'
                    preview_page = operator.new_page()
                    preview_response = preview_page.goto(preview, wait_until='networkidle')
                    self.assertEqual(preview_response.status, 200, 'Authorized CMS preview unavailable')
                    self.assertIn('no-store', preview_response.headers.get('cache-control', ''), 'CMS preview must bypass shared cache')
                    expect(preview_page.locator('.content-body')).to_contain_text(paragraph)
                    expect(preview_page.locator('.content-body table')).to_contain_text('CMS 표')
                    self.assertGreaterEqual(preview_page.locator('.content-body .wp-block-gallery img').count(), 1)
                    preview_page.close()

                    phase = 'publish'
                    published = operator.request.post(endpoint, headers=headers, data=json.dumps({'status': 'publish'}))
                    self.assertEqual(published.status, 200, 'Operator CMS publication forbidden')
                    phase = 'public rendering'
                    public_page = anonymous.new_page()
                    published_response = public_page.goto(public_url, wait_until='networkidle')
                    self.assertEqual(published_response.status, 200, 'Published CMS story unavailable at its preserved UUID')
                    expect(public_page.locator('.content-body')).to_contain_text(paragraph)
                    expect(public_page.locator('.content-body table')).to_contain_text('CMS 표')
                    self.assertGreaterEqual(public_page.locator('.content-body .wp-block-gallery img').count(), 1)
                    images = public_page.locator('.content-body img')
                    self.assertGreater(images.count(), 0)
                    for index in range(images.count()):
                        image = images.nth(index)
                        image.scroll_into_view_if_needed()
                        self.assertTrue(image.evaluate('async image => { await image.decode(); return image.naturalWidth > 0 }'), 'CMS editor image failed to decode')
                    # A published page's preview must include the operator's
                    # unsaved autosave, while guests still see the saved version.
                    autosave_text = '미공개 수정 ' + run
                    new_upload = operator.request.post(base + '/wp-json/wp/v2/media', headers={'X-WP-Nonce': nonce},
                        multipart={'post': str(story_id), 'title': data['fixture_tag'] + ' autosave upload',
                                   'file': {'name': data['fixture_tag'] + '-autosave.png', 'mimeType': 'image/png',
                                            'buffer': base64.b64decode(data['test_image_base64'])}})
                    self.assertEqual(new_upload.status, 201)
                    new_media = new_upload.json()
                    self.assertIn(anonymous.request.get(new_media['source_url']).status, (403, 404), 'Uninserted upload under a public parent leaked')
                    new_image = ('<!-- wp:image {"id":' + str(new_media['id']) + ',"sizeSlug":"large"} -->'
                        '<figure class="wp-block-image size-large"><img src="' + new_media['source_url'] + '" '
                        'alt="미공개 수정 사진" class="wp-image-' + str(new_media['id']) + '"/></figure><!-- /wp:image -->')
                    autosave_content = content.replace(paragraph, autosave_text) + new_image
                    phase = 'published autosave'
                    autosave = operator.request.post(endpoint + '/autosaves', headers=headers,
                        data=json.dumps({'title': title, 'content': autosave_content, 'excerpt': '미공개 요약'}))
                    self.assertIn(autosave.status, (200, 201), 'Native autosave failed')
                    fresh_preview = operator.request.get(base + '/wp-json/weact/v1/manage/cms/' + str(story_id) + '/preview', headers=headers).json()['url']
                    phase = 'preview rendering'
                    preview_page = operator.new_page()
                    autosave_response = preview_page.goto(fresh_preview, wait_until='networkidle')
                    self.assertEqual(autosave_response.status, 200)
                    expect(preview_page.locator('.content-body')).to_contain_text(autosave_text)
                    preview_images = preview_page.locator('.content-body img')
                    for index in range(preview_images.count()):
                        image = preview_images.nth(index)
                        image.scroll_into_view_if_needed()
                        self.assertTrue(image.evaluate('async image => { await image.decode(); return image.naturalWidth > 0 }'), 'CMS editor image failed to decode')
                    self.assertNotIn(autosave_text, anonymous.request.get(public_url).text(), 'Autosave leaked to guests')
                    preview_page.close()
                    public_image_url = images.first.get_attribute('src')
                    phase = 'hide'
                    hidden = operator.request.post(endpoint, headers=headers, data=json.dumps({'status': 'draft'}))
                    self.assertEqual(hidden.status, 200, 'Operator CMS hide failed')
                    self.assertEqual(anonymous.request.get(public_url).status, 404, 'Hidden CMS story remained public')
                    self.assertEqual(anonymous.request.get(public_image_url).status, 404, 'Hidden story image remained public')
                    public_page.close()
                finally:
                    operator.close()
                    anonymous.close()
                    browser.close()
        except AssertionError:
            raise
        except Exception:
            raise AssertionError('CMS browser lifecycle failed during ' + phase) from None
        finally:
            fixture('cleanup')


if __name__ == '__main__':
    unittest.main(verbosity=2)
