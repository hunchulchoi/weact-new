"""Opt-in native trash proof; private subprocess/HTTP data stays in memory."""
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
MARKER = 'WEACT_NEXT_CMS_TRASH_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_TRASH_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_TRASH_WP_URL', 'http://localhost:18080')
ENABLED = bool(BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1' and os.environ.get('WEACT_NEXT_CMS_TRASH_TEST_ALLOW') == '1')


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
        raise AssertionError('Owned trash fixture protocol failed') from None


class TrashProtocol(unittest.TestCase):
    def test_exact_fixture_marker_and_run(self):
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output(MARKER + json.dumps({'run': run, 'count': 0}), run)['count'], 0)

    def test_invalid_or_duplicate_fixture_output_refused(self):
        run = str(uuid.uuid4())
        for raw in ('', MARKER + '{}', MARKER + json.dumps({'run': str(uuid.uuid4())}),
                    (MARKER + json.dumps({'run': run}) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Owned trash fixture protocol failed$'):
                fixture_output(raw, run)



class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@unittest.skipUnless(ENABLED, 'Dedicated trash fixtures require root serialized opt-in')
class NextCmsTrashStage(unittest.TestCase):
    def fixture_command(self, mode, payload=None, action=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_TRASH_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_TRASH_MODE=' + mode, '-e', 'WEACT_NEXT_CMS_TRASH_RUN=' + self.run,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-trash.php";']
        if payload is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_TRASH_INPUT=' + json.dumps(payload, ensure_ascii=False)]
        if action is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_TRASH_ACTION=' + action]
        if mode == 'native-guards-disabled':
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=disabled']
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned trash fixture transport failed: ' + mode) from None
        self.assertEqual(result.returncode, 0, 'Owned trash fixture operation failed: ' + mode)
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
            raise AssertionError('Owned trash HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(raw), 13 * 1024 * 1024)
            try:
                body = json.loads(raw)
                if not isinstance(body, dict):
                    raise ValueError()
            except Exception:
                raise AssertionError('Owned trash HTTP JSON required') from None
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
            raise AssertionError('Owned trash HTTP transport failed') from None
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

    def action_input(self, doc, **changes):
        return {'id': doc['id'], 'resource': doc['resource'], 'version': doc['version'], 'mutationId': str(uuid.uuid4())} | changes

    def surfaces(self, *, public=False, trashed=False, search=False):
        status, _, body = self.raw_request(WP_BASE, '/?content=' + self.public_id, anonymous=True)
        self.assertEqual(status, 200 if public else 404)
        status, _, listing = self.raw_request(WP_BASE, '/?view=stories&tab=rescue', anonymous=True)
        self.assertEqual(status, 200)
        self.assertEqual(self.public_id.encode() in listing, public)
        result = self.fixture_command('public-check')
        self.assertEqual((result['public'], result['listed']), (public, public))
        for method in ('GET', 'HEAD'):
            status, _, raw = self.raw_request(WP_BASE, self.public_media, anonymous=True, method=method)
            self.assertEqual(status, 200 if public else 404)
            if public and method == 'GET':
                self.assertEqual(hashlib.sha256(raw).hexdigest(), self.identity['sha'])
            status, headers, raw = self.raw_request(BASE, '/api/cms/media?' + urllib.parse.urlencode(self.identity), method=method)
            self.assertEqual(status, 404 if trashed else 200)
            self.assertIn('no-store', headers.get('Cache-Control', '').lower())
            if not trashed and method == 'GET':
                self.assertEqual(hashlib.sha256(raw).hexdigest(), self.identity['sha'])
        status, _, library = self.request('/api/cms/media-library?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id, 'page': 1, 'perPage': 20}))
        self.assertEqual(status, 404 if trashed else 200)
        if not trashed:
            self.assertEqual([row['id'] for row in library['items']], [self.identity['attachment']])
        if trashed:
            status, _, history = self.request('/api/cms/revisions?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id}))
            if status == 200:
                self.assertFalse(history['canRestore'])
            else:
                self.assertIn(status, (403, 404))
            self.assertEqual(self.request('/api/cms/revision?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id, 'revisionId': self.revision_id}))[0], 403)
        if search:
            status, _, results = self.request('/wp-json/weact/v1/search?' + urllib.parse.urlencode({'q': self.fixture['titlePrefix'].strip(), 'page': 1, 'mode': 'results'}), anonymous=True, base=WP_BASE)
            self.assertEqual(status, 200)
            matches = [row for row in results['items'] if urllib.parse.parse_qs(urllib.parse.urlsplit(row['url']).query).get('content') == [self.public_id]]
            self.assertEqual(len(matches), int(public))

    def deny(self, doc, action):
        before = self.inspect()['snapshotHash']
        for mode in ('deny-delete', 'remove-trash', 'expire-trash', 'wrong-trash', 'deny-trash-action'):
            try:
                self.fixture_command(mode, action=action)
                self.assertEqual(self.request('/api/cms/' + action, self.action_input(doc))[0], 403)
            finally:
                self.fixture_command('restore')
            self.assertEqual(self.inspect()['snapshotHash'], before)

    def races(self, doc, action):
        before = self.inspect()['snapshotHash']
        for mode, expected in [('late-policy-race', 403), ('late-token-race', 401), ('late-grant-race', 403)]:
            result = self.fixture_command(mode, self.action_input(doc) | {'intent': action})
            self.assertEqual((result['status'], result['hits']), (expected, 1))
            self.assertGreater(result['createdNativeRows'], 0)
            self.assertTrue(result['crossConnection'] and result['canonicalMatch'] and result['rolledBackCachesEvicted'] and result['unchanged'])
            self.assertEqual(self.inspect()['snapshotHash'], before)

    def transition(self, doc, action, *, parallel=False):
        before = self.inspect()['documents'][0]
        payload = self.action_input(doc)
        if parallel:
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                replies = list(pool.map(lambda _: self.request('/api/cms/' + action, payload), range(2)))
            self.assertEqual([row[0] for row in replies], [200, 200])
            self.assertEqual(replies[0][2]['version'], replies[1][2]['version'])
            status, headers, current = replies[0]
        else:
            status, headers, current = self.request('/api/cms/' + action, payload)
        self.assertEqual(status, 200)
        self.private(headers)
        self.assertEqual(current['status'], 'trash' if action == 'trash' else 'draft')
        self.assertEqual(current['id'], doc['id'])
        self.assertNotEqual(current['version'], doc['version'])
        if action == 'trash':
            self.assertEqual(current['html'], '')
            self.assertIsNone(current['featuredPhoto'])
            self.assertTrue(current['trash']['untrash'])
        else:
            self.assertTrue(current['trash']['trash'])
        inspected = self.inspect()
        native = inspected['documents'][0]
        self.assertEqual((native['bodyHash'], native['title'], native['date'], native['dateGmt']),
                         (before['bodyHash'], before['title'], before['date'], before['dateGmt']))
        self.assertEqual(native['counter'], before['counter'] + 1)
        self.assertEqual(self.request('/api/cms/' + action, payload)[0], 200)
        self.assertEqual(self.inspect()['snapshotHash'], inspected['snapshotHash'])
        self.assertEqual(self.request('/api/cms/' + action, self.action_input(current))[0], 422)
        return current, payload

    def test_trash_undo_public_fences_and_owned_cleanup(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.run = str(uuid.uuid4())
        proof = {}
        try:
            self.fixture = self.fixture_command('setup')
            self.assertFalse(self.fixture['nativeEditCap'] or self.fixture['nativeUploadCap'])
            self.cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['cookieValue'], safe='')
            status, _, doc = self.request('/api/cms/create', self.create_input('휴지통 검증 글'))
            self.assertEqual(status, 200)
            self.doc_id = doc['id']
            initial = self.inspect()
            self.public_id = initial['documents'][0]['publicId']
            status, _, history = self.request('/api/cms/revisions?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id}))
            self.assertEqual(status, 200)
            self.revision_id = history['items'][0]['id']
            self.assertTrue(history['canRestore'])
            self.assertEqual(self.request('/api/cms/revision?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id, 'revisionId': self.revision_id}))[0], 200)
            query = {'resource': 'stories.rescue', 'id': doc['id'], 'version': doc['version'], 'mutationId': str(uuid.uuid4())}
            status, _, raw = self.raw_request(BASE, '/api/cms/media-upload?' + urllib.parse.urlencode(query), data=synthetic_png(), mime='image/png')
            self.assertEqual(status, 200)
            self.identity = json.loads(raw)['asset']['image']
            identity = self.identity
            src = '/api/cms/media?' + urllib.parse.urlencode(identity)
            body = '<p>휴지통 전후 보존할 본문</p><figure data-weact-photo="1" data-attachment="' + str(identity['attachment']) + '" data-uuid="' + identity['uuid'] + '" data-version="1" data-sha="' + identity['sha'] + '"><img src="' + html.escape(src, quote=True) + '" alt="정리 검증 사진"/><figcaption>소유한 검증 사진</figcaption></figure>'
            doc, prepared = self.save(doc, 'draft', html=body)
            for mode in ('native-guards', 'native-guards-disabled'):
                guards = self.fixture_command(mode)
                self.assertTrue(guards['updateBlocked'] and guards['trashBlocked'] and guards['untrashBlocked'] and guards['unchanged'])
            inventory_hash = prepared['inventoryHash']
            self.public_media = '/wp-json/weact/v1/cms-media/' + self.doc_id[3:] + '/' + str(identity['attachment']) + '/' + identity['uuid'] + '/v1/' + identity['sha'] + '/detail_960.webp'
            control_cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['controlCookieValue'], safe='')
            self.assertEqual(self.request('/api/cms/trash', self.action_input(doc), anonymous=True)[0], 401)
            self.assertEqual(self.request('/api/cms/trash', self.action_input(doc), cookie=control_cookie)[0], 403)
            self.assertEqual(self.request('/api/cms/untrash', self.action_input(doc))[0], 422)
            for bad in ({}, self.action_input(doc) | {'status': 'trash'}, self.action_input(doc) | {'mutationId': 'invalid'}):
                self.assertEqual(self.request('/api/cms/trash', bad)[0], 400)
            self.deny(doc, 'trash')
            self.races(doc, 'trash')
            previous = doc
            doc, old_trash = self.transition(doc, 'trash', parallel=True)
            for mode in ('native-guards', 'native-guards-disabled'):
                guards = self.fixture_command(mode)
                self.assertTrue(guards['updateBlocked'] and guards['trashBlocked'] and guards['untrashBlocked'] and guards['deleteBlocked'] and guards['unchanged'])
            self.assertEqual(self.request('/api/cms/untrash', old_trash | {'version': doc['version']})[0], 409)
            self.surfaces(trashed=True)
            self.deny(doc, 'untrash')
            self.races(doc, 'untrash')
            doc, _ = self.transition(doc, 'untrash')
            self.assertEqual(self.request('/api/cms/trash', old_trash)[0], 409)
            self.assertEqual(self.request('/api/cms/trash', self.action_input(previous))[0], 409)
            self.surfaces()
            doc, _ = self.save(doc, 'publish')
            self.fixture_command('index-own')
            self.surfaces(public=True, search=True)
            try:
                self.fixture_command('deny-publish')
                doc, _ = self.transition(doc, 'trash')
            finally:
                self.fixture_command('restore')
            self.surfaces(trashed=True, search=True)
            doc, _ = self.transition(doc, 'untrash')
            self.surfaces(search=True)
            doc, _ = self.save(doc, 'publish')
            self.fixture_command('index-own')
            self.surfaces(public=True, search=True)
            doc, _ = self.save(doc, 'unpublish')
            self.browser_trash()
            final = self.inspect()
            self.assertEqual((final['postCount'], final['attachments'], final['objects']), (1, 1, 5))
            self.assertEqual((final['documents'][0]['counter'], final['revisionCount']), (13, 25))
            self.assertEqual(final['inventoryHash'], inventory_hash)
            proof = {'canonicalSaves': 12, 'trashTransitions': 4, 'untrashTransitions': 4, 'browserViewports': 2,
                     'lateCrossConnectionRollbacks': 6, 'uploads': 1, 'newS3Objects': 5, 'nativeRevisions': 25,
                     'publicPrivateLibraryHistorySearchFences': True, 'publishedUndoReturnsDraftAndPreservesDates': True,
                     'concurrentReplayNoExtraWrites': True, 'noNativeAutoPurgeMetadata': True}
        finally:
            result = self.fixture_command('cleanup')
            self.assertEqual(result['residual'], dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0))
            print('WEACT_NEXT_CMS_TRASH_CLEANUP=' + json.dumps(result['residual'], sort_keys=True))
        print('WEACT_NEXT_CMS_TRASH_PROOF=' + json.dumps(proof | {'residual': result['residual']}, sort_keys=True))

    def browser_trash(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    before = self.inspect()['documents'][0]
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page()
                        self.assertEqual(page.goto(BASE + '/admin').status, 200)
                        self.browser_open(page)
                        editor = page.locator('.ProseMirror')
                        editor.locator('p').first.fill('저장하지 않은 휴지통 전 입력 ' + str(width))
                        panel = page.get_by_role('region', name='글 보관', exact=True)
                        requests = []
                        page.on('request', lambda request: requests.append(True) if '/api/cms/trash' in request.url and request.method == 'POST' else None)
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        panel.get_by_role('button', name='휴지통으로 이동', exact=True).click()
                        self.assertEqual(requests, [])
                        self.assertIn('저장하지 않은 휴지통 전 입력 ' + str(width), editor.inner_text())
                        if width == 375:
                            editor.dispatch_event('compositionstart', {'data': '검증'})
                            page.wait_for_function("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='휴지통으로 이동'&&b.disabled)")
                            editor.dispatch_event('compositionend', {'data': '검증'})
                            before_failure = self.inspect()['snapshotHash']
                            try:
                                self.fixture_command('deny-delete')
                                page.once('dialog', lambda dialog: dialog.accept())
                                with page.expect_response(lambda response: '/api/cms/trash' in response.url and response.request.method == 'POST') as failed:
                                    panel.get_by_role('button', name='휴지통으로 이동', exact=True).click()
                                self.assertEqual(failed.value.status, 403)
                                panel.get_by_role('alert').wait_for()
                                self.assertIn('저장하지 않은 휴지통 전 입력 ' + str(width), editor.inner_text())
                                self.assertEqual(self.inspect()['snapshotHash'], before_failure)
                            finally:
                                self.fixture_command('restore')
                        busy_checks = []
                        def delayed(route):
                            page.wait_for_function("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='휴지통 이동 중…'&&b.disabled)")
                            busy_checks.append(page.locator('[data-revision-editor-lock][inert]').count() == 1)
                            response = route.fetch()
                            route.fulfill(response=response)
                        page.route('**/api/cms/trash', delayed)
                        page.once('dialog', lambda dialog: dialog.accept())
                        with page.expect_response(lambda response: '/api/cms/trash' in response.url and response.request.method == 'POST') as saved:
                            panel.get_by_role('button', name='휴지통으로 이동', exact=True).click()
                        self.assertEqual(saved.value.status, 200)
                        page.unroute('**/api/cms/trash', delayed)
                        self.assertEqual(busy_checks, [True])
                        page.get_by_text('휴지통으로 이동했습니다.', exact=True).wait_for()
                        trash = page.get_by_role('region', name='휴지통 글', exact=True)
                        trash.wait_for()
                        self.assertEqual(page.locator('.ProseMirror').count(), 0)
                        self.assertEqual(page.get_by_role('button', name='수정 이력', exact=True).count(), 0)
                        self.assertEqual(page.get_by_role('button', name='사진 목록', exact=True).count(), 0)
                        self.assertEqual(self.inspect()['documents'][0]['bodyHash'], before['bodyHash'])
                        self.surfaces(trashed=True)
                        page.reload()
                        self.browser_open(page, trashed=True)
                        trash.wait_for()
                        undo_requests = []
                        page.on('request', lambda request: undo_requests.append(True) if '/api/cms/untrash' in request.url and request.method == 'POST' else None)
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        trash.get_by_role('button', name='되돌리기', exact=True).click()
                        self.assertEqual(undo_requests, [])
                        page.once('dialog', lambda dialog: dialog.accept())
                        with page.expect_response(lambda response: '/api/cms/untrash' in response.url and response.request.method == 'POST') as undone:
                            trash.get_by_role('button', name='되돌리기', exact=True).click()
                        self.assertEqual(undone.value.status, 200)
                        page.get_by_text('초안으로 되돌렸습니다.', exact=True).wait_for()
                        editor.wait_for()
                        self.assertEqual(editor.locator('figure[data-weact-photo="1"]').count(), 1)
                        page.wait_for_function("Array.from(document.querySelectorAll('.ProseMirror img')).length===1&&Array.from(document.querySelectorAll('.ProseMirror img')).every(i=>i.complete&&i.naturalWidth>0)")
                        current = self.inspect()['documents'][0]
                        self.assertEqual((current['bodyHash'], current['date'], current['dateGmt']), (before['bodyHash'], before['date'], before['dateGmt']))
                        self.assertEqual(current['status'], 'draft')
                        self.surfaces()
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                        page.reload()
                        self.browser_open(page)
                        self.assertEqual(editor.locator('figure[data-weact-photo="1"]').count(), 1)
                    finally:
                        context.close()
            finally:
                browser.close()

    def browser_open(self, page, *, trashed=False):
        title = self.detail()['title']
        if trashed:
            page.get_by_role('combobox', name='상태', exact=True).select_option('trash')
        with page.expect_response(lambda response: '/api/cms/items?' in response.url and urllib.parse.parse_qs(urllib.parse.urlsplit(response.url).query).get('q') == [title]):
            page.get_by_role('textbox', name='제목 검색', exact=True).fill(title)
        row = page.get_by_role('row').filter(has=page.get_by_text(title, exact=True))
        self.assertEqual(row.count(), 1)
        row.get_by_role('button', name='보기' if trashed else '수정', exact=True).click()
        if trashed:
            page.get_by_role('region', name='휴지통 글', exact=True).wait_for()
        else:
            page.locator('.ProseMirror').wait_for()


if __name__ == '__main__':
    unittest.main()
