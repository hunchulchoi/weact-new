"""Opt-in native lifecycle proof; private subprocess/HTTP data stays in memory."""
import hashlib
import html
import struct
import zlib
import json
import os
import pathlib
import subprocess
import concurrent.futures
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_NEXT_CMS_LIFECYCLE_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_LIFECYCLE_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_LIFECYCLE_WP_URL', 'http://localhost:18080')
ENABLED = bool(BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1' and os.environ.get('WEACT_NEXT_CMS_LIFECYCLE_TEST_ALLOW') == '1')


def synthetic_png():
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    pixels = b''.join(b'\0' + bytes((20, 100, 80)) * 4 for _ in range(4))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 4, 4, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b'')


def fixture_output(raw, run):
    try:
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1 or str(uuid.UUID(run, version=4)) != run:
            raise ValueError()
        data = json.loads(lines[0])
        if not isinstance(data, dict) or data.get('run') != run:
            raise ValueError()
        return data
    except Exception:
        raise AssertionError('Owned lifecycle fixture protocol failed') from None


class LifecycleProtocol(unittest.TestCase):
    def test_exact_fixture_marker_and_run(self):
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output(MARKER + json.dumps({'run': run, 'count': 0}), run)['count'], 0)

    def test_invalid_or_duplicate_fixture_output_refused(self):
        run = str(uuid.uuid4())
        for raw in ('', MARKER + '{}', MARKER + json.dumps({'run': str(uuid.uuid4())}),
                    (MARKER + json.dumps({'run': run}) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Owned lifecycle fixture protocol failed$'):
                fixture_output(raw, run)



class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@unittest.skipUnless(ENABLED, 'Dedicated lifecycle fixtures require root serialized opt-in')
class NextCmsLifecycleStage(unittest.TestCase):
    def fixture_command(self, mode, payload=None, action=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_LIFECYCLE_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_LIFECYCLE_MODE=' + mode, '-e', 'WEACT_NEXT_CMS_LIFECYCLE_RUN=' + self.run,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-lifecycle.php";']
        if payload is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_LIFECYCLE_INPUT=' + json.dumps(payload, ensure_ascii=False)]
        if action is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_LIFECYCLE_ACTION=' + action]
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned lifecycle fixture transport failed: ' + mode) from None
        self.assertEqual(result.returncode, 0, 'Owned lifecycle fixture operation failed: ' + mode)
        return fixture_output(result.stdout, self.run)

    def request(self, path, payload=None, *, cookie=None, anonymous=False, origin=None, base=None, nonce=None):
        headers = {'Accept': 'application/json'}
        if not anonymous:
            headers['Cookie'] = cookie or self.cookie
        if nonce:
            headers['X-WP-Nonce'] = nonce
        if payload is not None:
            headers.update({'Content-Type': 'application/json', 'Origin': origin or BASE})
        req = urllib.request.Request((base or BASE) + path, headers=headers,
            data=None if payload is None else json.dumps(payload, ensure_ascii=False).encode())
        try:
            response = urllib.request.build_opener(NoRedirect()).open(req, timeout=75)
        except urllib.error.HTTPError as error:
            response = error
        except Exception:
            raise AssertionError('Owned lifecycle HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(raw), 13 * 1024 * 1024)
            try:
                body = json.loads(raw)
                if not isinstance(body, dict):
                    raise ValueError()
            except Exception:
                raise AssertionError('Owned lifecycle HTTP JSON required') from None
            return response.status, response.headers, body

    def private(self, headers):
        self.assertTrue({'private', 'no-store'} <= {x.strip().lower() for x in headers.get('Cache-Control', '').split(',')})
        self.assertIn('cookie', ','.join(headers.get_all('Vary', [])).lower())
        self.assertEqual(headers.get('X-Content-Type-Options'), 'nosniff')

    def create_input(self, title, **changes):
        return {'resource': 'stories.rescue', 'title': self.fixture['titlePrefix'] + title, 'category': 'rescue', 'mutationId': str(uuid.uuid4()), **changes}

    def inspect(self):
        return self.fixture_command('inspect')

    def raw_request(self, base, path, *, data=None, mime=None, anonymous=False, method=None):
        headers = {} if anonymous else {'Cookie': self.cookie}
        if data is not None:
            headers.update({'Content-Type': mime or 'application/json', 'Origin': BASE})
        req = urllib.request.Request(base + path, data=data, headers=headers, method=method)
        try:
            response = urllib.request.build_opener(NoRedirect()).open(req, timeout=75)
        except urllib.error.HTTPError as error:
            response = error
        except Exception:
            raise AssertionError('Owned lifecycle HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(raw), 13 * 1024 * 1024)
            return response.status, response.headers, raw

    def detail(self):
        status, _, doc = self.request('/api/cms/detail?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id}))
        self.assertEqual(status, 200)
        return doc

    def save_input(self, doc, intent, **changes):
        return {key: doc[key] for key in ('resource', 'id', 'title', 'category', 'version', 'html')} | {'intent': intent, 'mutationId': str(uuid.uuid4()), **changes}

    def save(self, doc, intent, **changes):
        payload = self.save_input(doc, intent, **changes)
        status, headers, saved = self.request('/api/cms/save', payload)
        self.assertEqual(status, 200, 'Authorized lifecycle save: ' + intent)
        self.private(headers)
        self.assertEqual(saved['id'], doc['id'])
        self.assertNotEqual(saved['version'], doc['version'])
        after = self.inspect()
        self.assertEqual(self.request('/api/cms/save', payload)[0], 200)
        self.assertEqual(self.inspect()['snapshotHash'], after['snapshotHash'], 'Lifecycle replay adds no rows/revisions')
        return saved, after

    def assert_public(self, expected, *, search=False):
        status, _, raw = self.raw_request(WP_BASE, '/?content=' + self.public_id, anonymous=True)
        self.assertEqual(status, 200 if expected else 404, 'Canonical content publication fence')
        status, _, listing = self.raw_request(WP_BASE, '/?view=stories&tab=rescue', anonymous=True)
        self.assertEqual(status, 200)
        self.assertEqual(self.public_id.encode() in listing, expected, 'Public list must reflect current native status')
        proof = self.fixture_command('public-check')
        self.assertEqual((proof['public'], proof['listed']), (expected, expected))
        for method in ('GET', 'HEAD'):
            status, headers, photo = self.raw_request(WP_BASE, self.public_media, anonymous=True, method=method)
            self.assertEqual(status, 200 if expected else 404, 'Public derivative publication fence')
            if expected:
                self.assertIn('no-store', headers.get('Cache-Control', '').lower())
                self.assertEqual(headers.get('X-Content-Type-Options'), 'nosniff')
            if expected and method == 'GET':
                self.assertEqual(hashlib.sha256(photo).hexdigest(), self.identity['sha'])
        status, _, photo = self.raw_request(BASE, '/api/cms/media?' + urllib.parse.urlencode(self.identity))
        self.assertEqual(status, 200, 'Authorized private editor image remains readable')
        self.assertEqual(hashlib.sha256(photo).hexdigest(), self.identity['sha'])
        if search:
            status, _, result = self.request('/wp-json/weact/v1/search?' + urllib.parse.urlencode({'q': self.fixture['titlePrefix'].strip(), 'page': '1', 'mode': 'results'}), base=WP_BASE, anonymous=True)
            self.assertEqual(status, 200)
            matches = [item for item in result['items'] if urllib.parse.parse_qs(urllib.parse.urlsplit(item['url']).query).get('content') == [self.public_id]]
            self.assertEqual(len(matches), int(expected), 'Fresh search result publication fence')

    def races(self, doc, intent):
        before = self.inspect()
        for mode, expected in [('late-policy-race', 403), ('late-token-race', 401), ('late-grant-race', 403)]:
            result = self.fixture_command(mode, self.save_input(doc, intent))
            self.assertEqual((result['status'], result['hits']), (expected, 1), 'Late lifecycle race: ' + intent + '/' + mode)
            self.assertGreater(result['createdNativeRows'], 0)
            self.assertTrue(result['crossConnection'] and result['canonicalMatch'] and result['rolledBackCachesEvicted'] and result['unchanged'])
            self.assertEqual(self.inspect()['snapshotHash'], before['snapshotHash'])

    def denied(self, doc, intent):
        before = self.inspect()
        for mode in ('deny-publish', 'expire-lifecycle', 'remove-lifecycle', 'deny-action'):
            try:
                self.fixture_command(mode, action=intent)
                self.assertEqual(self.request('/api/cms/save', self.save_input(doc, intent))[0], 403, 'Lifecycle separate grant gate: ' + mode)
            finally:
                self.fixture_command('restore')
            self.assertEqual(self.inspect()['snapshotHash'], before['snapshotHash'])

    def test_publish_edit_withdraw_publication_and_owned_cleanup(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.assertIn(WP_BASE, ('http://localhost:18080', 'http://127.0.0.1:18080'))
        self.run = str(uuid.uuid4())
        proof = {}
        try:
            self.fixture = self.fixture_command('setup')
            self.assertFalse(self.fixture['nativeEditCap'] or self.fixture['nativeUploadCap'])
            self.cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['cookieValue'], safe='')
            status, _, doc = self.request('/api/cms/create', self.create_input('공개 활동 글'))
            self.assertEqual(status, 200)
            self.doc_id = doc['id']
            initial = self.inspect()
            self.assertEqual(initial['postCount'], 1)
            self.public_id = initial['documents'][0]['publicId']
            self.assertEqual(doc['status'], 'draft')
            self.assertTrue(doc['lifecycle']['publish'])
            png = synthetic_png()
            query = {'resource': 'stories.rescue', 'id': doc['id'], 'version': doc['version'], 'mutationId': str(uuid.uuid4())}
            status, _, raw = self.raw_request(BASE, '/api/cms/media-upload?' + urllib.parse.urlencode(query), data=png, mime='image/png')
            self.assertEqual(status, 200)
            uploaded = json.loads(raw)
            self.identity = uploaded['asset']['image']
            identity = self.identity
            src = '/api/cms/media?' + urllib.parse.urlencode(identity)
            figure = '<figure data-weact-photo="1" data-attachment="' + str(identity['attachment']) + '" data-uuid="' + identity['uuid'] + '" data-version="1" data-sha="' + identity['sha'] + '"><img src="' + html.escape(src, quote=True) + '" alt="공개 전환 검증 사진"/><figcaption>소유한 임시 검증 사진</figcaption></figure>'
            doc, prepared = self.save(doc, 'draft', html='<p>공개 여부가 바뀌어도 보존할 본문입니다.</p>' + figure)
            self.assertEqual((prepared['objects'], prepared['attachments']), (5, 1))
            inventory_hash = prepared['inventoryHash']
            self.public_media = '/wp-json/weact/v1/cms-media/' + doc['id'][3:] + '/' + str(identity['attachment']) + '/' + identity['uuid'] + '/v1/' + identity['sha'] + '/detail_960.webp'
            self.assert_public(False)
            control_cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['controlCookieValue'], safe='')
            before_control = self.inspect()['snapshotHash']
            self.assertEqual(self.request('/api/cms/save', self.save_input(doc, 'publish'), cookie=control_cookie)[0], 403, 'Other fixture actor cannot claim the owner lifecycle grant')
            self.assertEqual(self.inspect()['snapshotHash'], before_control)
            self.denied(doc, 'publish')
            self.races(doc, 'publish')
            publish = self.save_input(doc, 'publish')
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                replies = list(pool.map(lambda _: self.request('/api/cms/save', publish), range(2)))
            self.assertEqual([r[0] for r in replies], [200, 200], 'Concurrent transition replay creates one committed transition')
            self.assertEqual(replies[0][2]['version'], replies[1][2]['version'])
            doc = replies[0][2]
            self.assertEqual(doc['status'], 'publish')
            published = self.inspect()
            self.assertEqual(published['documents'][0]['counter'], 3)
            published_dates = (published['documents'][0]['date'], published['documents'][0]['dateGmt'])
            self.assertEqual(self.request('/api/cms/save', publish)[2]['version'], doc['version'])
            self.assertEqual(self.inspect()['snapshotHash'], published['snapshotHash'])
            self.assertEqual(self.request('/api/cms/save', self.save_input(doc, 'draft'))[0], 422)
            self.fixture_command('index-own')
            self.assert_public(True, search=True)
            try:
                self.fixture_command('deny-editPublished')
                self.assertEqual(self.request('/api/cms/save', self.save_input(doc, 'save'))[0], 403)
            finally:
                self.fixture_command('restore')
            doc, edited = self.save(doc, 'save', html=doc['html'].replace('보존할 본문', '수정하고 보존할 본문'))
            self.assertEqual(doc['status'], 'publish')
            self.assertEqual((edited['documents'][0]['date'], edited['documents'][0]['dateGmt']), published_dates)
            self.denied(doc, 'unpublish')
            self.races(doc, 'unpublish')
            stale = self.save_input(doc, 'save')
            doc, withdrawn = self.save(doc, 'unpublish')
            self.assertEqual(doc['status'], 'draft')
            self.assertEqual((withdrawn['documents'][0]['date'], withdrawn['documents'][0]['dateGmt']), published_dates)
            self.assertEqual(self.request('/api/cms/save', stale)[0], 409)
            self.assert_public(False, search=True)
            self.browser_lifecycle()
            final = self.inspect()
            self.assertEqual((final['postCount'], final['attachments'], final['objects']), (1, 1, 5))
            self.assertEqual(final['inventoryHash'], inventory_hash, 'Lifecycle transitions retain exact original and derivatives')
            self.assertEqual(final['documents'][0]['status'], 'draft')
            self.assertEqual(final['documents'][0]['counter'], 11)
            proof = {'canonicalSaves': 10, 'publishedTransitions': 3, 'withdrawTransitions': 3, 'browserViewports': 2,
                     'lateCrossConnectionRollbacks': 6, 'publicPageListPhotoSearchFences': True,
                     'otherActorDenied': True, 'browserCompositionGateAndDirtyDeniedSavePreserved': True,
                     'originalLifecycleAndRevisionMetadataVerified': True, 'uploads': 1, 'newS3Objects': 5}
        finally:
            result = self.fixture_command('cleanup')
            self.assertEqual(result['residual'], dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0))
            print('WEACT_NEXT_CMS_LIFECYCLE_CLEANUP=' + json.dumps(result['residual'], sort_keys=True))
        print('WEACT_NEXT_CMS_LIFECYCLE_PROOF=' + json.dumps(proof | {'residual': result['residual']}, sort_keys=True))

    def browser_lifecycle(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page()
                        self.assertEqual(page.goto(BASE + '/admin').status, 200)
                        self.browser_open(page)
                        editor = page.locator('.ProseMirror')
                        editor.locator('p').first.fill('공개 편집기 ' + str(width))
                        requests = []
                        page.on('request', lambda request: requests.append(True) if '/api/cms/save' in request.url and request.method == 'POST' else None)
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        page.get_by_role('button', name='게시', exact=True).click()
                        self.assertEqual(requests, [], 'Cancelled publication makes no request')
                        self.assertIn('공개 편집기 ' + str(width), editor.inner_text())
                        if width == 375:
                            editor.dispatch_event('compositionstart', {'data': '검증'})
                            page.wait_for_function("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='게시'&&b.disabled)")
                            editor.dispatch_event('compositionend', {'data': '검증'})
                            before_failure = self.inspect()['snapshotHash']
                            try:
                                self.fixture_command('deny-publish')
                                page.once('dialog', lambda dialog: dialog.accept())
                                with page.expect_response(lambda response: '/api/cms/save' in response.url and response.request.method == 'POST') as failed:
                                    page.get_by_role('button', name='게시', exact=True).click()
                                self.assertEqual(failed.value.status, 403)
                                page.get_by_role('alert').wait_for()
                                self.assertIn('공개 편집기 ' + str(width), editor.inner_text(), 'Denied publication preserves dirty input')
                                self.assertEqual(self.inspect()['snapshotHash'], before_failure)
                            finally:
                                self.fixture_command('restore')
                        page.once('dialog', lambda dialog: dialog.accept())
                        self.browser_action(page, '게시', '게시했습니다.')
                        self.assertEqual(self.detail()['status'], 'publish')
                        self.assert_public(True)
                        editor.locator('p').first.fill('공개 중 편집 ' + str(width))
                        self.browser_action(page, '저장', '저장했습니다.')
                        self.assertEqual(self.detail()['status'], 'publish')
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        before_requests = len(requests)
                        page.get_by_role('button', name='초안으로 전환', exact=True).click()
                        self.assertEqual(len(requests), before_requests)
                        page.once('dialog', lambda dialog: dialog.accept())
                        self.browser_action(page, '초안으로 전환', '초안으로 전환했습니다.')
                        self.assertEqual(self.detail()['status'], 'draft')
                        self.assert_public(False)
                        page.reload()
                        self.browser_open(page)
                        self.assertIn('공개 중 편집 ' + str(width), editor.inner_text())
                        self.assertEqual(editor.locator('figure[data-weact-photo="1"]').count(), 1)
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                    finally:
                        context.close()
            finally:
                browser.close()

    def browser_open(self, page):
        title = self.detail()['title']
        with page.expect_response(lambda response: '/api/cms/items?' in response.url and urllib.parse.parse_qs(urllib.parse.urlsplit(response.url).query).get('q') == [title]):
            page.get_by_role('textbox', name='제목 검색', exact=True).fill(title)
        row = page.get_by_role('row').filter(has=page.get_by_text(title, exact=True))
        self.assertEqual(row.count(), 1)
        row.get_by_role('button', name='수정', exact=True).click()
        page.locator('.ProseMirror').wait_for()

    def browser_action(self, page, button, notice):
        with page.expect_response(lambda response: '/api/cms/save' in response.url and response.request.method == 'POST') as event:
            page.get_by_role('button', name=button, exact=True).click()
        self.assertEqual(event.value.status, 200, 'Browser lifecycle operation: ' + button)
        page.get_by_text(notice, exact=True).wait_for()


if __name__ == '__main__':
    unittest.main()
