"""Opt-in native creation proof; private subprocess/HTTP data stays in memory."""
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
MARKER = 'WEACT_NEXT_CMS_CREATE_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_CREATE_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_CREATE_WP_URL', 'http://localhost:18080')
ENABLED = bool(BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1' and os.environ.get('WEACT_NEXT_CMS_CREATE_TEST_ALLOW') == '1')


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
        raise AssertionError('Owned create fixture protocol failed') from None


class CreateProtocol(unittest.TestCase):
    def test_exact_fixture_marker_and_run(self):
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output(MARKER + json.dumps({'run': run, 'count': 0}), run)['count'], 0)

    def test_invalid_or_duplicate_fixture_output_refused(self):
        run = str(uuid.uuid4())
        for raw in ('', MARKER + '{}', MARKER + json.dumps({'run': str(uuid.uuid4())}),
                    (MARKER + json.dumps({'run': run}) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Owned create fixture protocol failed$'):
                fixture_output(raw, run)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@unittest.skipUnless(ENABLED, 'Dedicated creation fixtures require root serialized opt-in')
class NextCmsCreateStage(unittest.TestCase):
    def fixture_command(self, mode, payload=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_CREATE_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_CREATE_MODE=' + mode, '-e', 'WEACT_NEXT_CMS_CREATE_RUN=' + self.run,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-create.php";']
        if payload is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_CREATE_INPUT=' + json.dumps(payload, ensure_ascii=False)]
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned creation fixture transport failed: ' + mode) from None
        self.assertEqual(result.returncode, 0, 'Owned creation fixture operation failed: ' + mode)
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
            raise AssertionError('Owned creation HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(raw), 13 * 1024 * 1024)
            try:
                body = json.loads(raw)
                if not isinstance(body, dict):
                    raise ValueError()
            except Exception:
                raise AssertionError('Owned creation HTTP JSON required') from None
            return response.status, response.headers, body

    def private(self, headers):
        self.assertTrue({'private', 'no-store'} <= {x.strip().lower() for x in headers.get('Cache-Control', '').split(',')})
        self.assertIn('cookie', ','.join(headers.get_all('Vary', [])).lower())
        self.assertEqual(headers.get('X-Content-Type-Options'), 'nosniff')

    def create_input(self, title, **changes):
        return {'resource': 'stories.rescue', 'title': self.fixture['titlePrefix'] + title, 'category': 'rescue', 'mutationId': str(uuid.uuid4()), **changes}

    def inspect(self):
        return self.fixture_command('inspect')

    def test_atomic_creation_replay_browser_and_owned_cleanup(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.assertIn(WP_BASE, ('http://localhost:18080', 'http://127.0.0.1:18080'))
        self.run = str(uuid.uuid4())
        proof = {}
        try:
            self.fixture = self.fixture_command('setup')
            self.assertFalse(self.fixture['nativeEditCap'] or self.fixture['nativeUploadCap'])
            prefix = self.fixture['cookieName'] + '='
            self.cookie = prefix + urllib.parse.quote(self.fixture['cookieValue'], safe='')
            control_cookie = prefix + urllib.parse.quote(self.fixture['controlCookieValue'], safe='')
            original = self.inspect()
            self.assertEqual((original['postCount'], original['receiptCount'], original['revisionCount']), (0, 0, 0))
            good = self.create_input('API & "quotes" \'동행\' 🐶')
            invalid = [good | {'id': 'wp:1'}, good | {'run': self.run}, good | {'status': 'publish'},
                       good | {'title': ''}, good | {'title': None}, good | {'mutationId': good['mutationId'].upper()},
                       good | {'resource': 'stories.unknown'}, good | {'category': 'press'}, good | {'category': None},
                       good | {'title': 'x' * 301}, good | {'title': '<script>alert(1)</script>'}, good | {'title': '[gallery]'}]
            for payload in invalid:
                self.assertEqual(self.request('/api/cms/create', payload)[0], 400, 'Invalid creation must refuse')
                self.assertEqual(self.inspect()['snapshotHash'], original['snapshotHash'])
            self.assertEqual(self.request('/api/cms/create', good, anonymous=True)[0], 401)
            self.assertEqual(self.request('/api/cms/create', good, origin='https://invalid.example')[0], 403)
            self.assertEqual(self.request('/api/cms/create', good, cookie=control_cookie)[0], 403, 'Account without server grant must refuse')
            for mode, status in [('deny-create', 403), ('deny-edit', 403), ('deny-view', 403), ('expire-grant', 403), ('forge-grant', 403), ('revoke-token', 401), ('disable', 401)]:
                try:
                    self.fixture_command(mode)
                    self.assertEqual(self.request('/api/cms/create', good)[0], status, 'Creation gate: ' + mode)
                finally:
                    self.fixture_command('restore')
                self.assertEqual(self.inspect()['snapshotHash'], original['snapshotHash'])
            for mode, status in [('late-policy-race', 403), ('late-token-race', 401)]:
                race = self.fixture_command(mode, self.create_input(mode))
                self.assertEqual(race['status'], status, 'Late creation revocation: ' + mode)
                self.assertEqual(race['hits'], 1)
                self.assertGreater(race['createdNativeRows'], 0)
                self.assertTrue(race['crossConnection'] and race['rolledBackCachesEvicted'] and race['unchanged'])
                self.assertEqual(self.inspect()['snapshotHash'], original['snapshotHash'])
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                replies = list(pool.map(lambda _: self.request('/api/cms/create', good), range(2)))
            self.assertEqual([reply[0] for reply in replies], [200, 200], 'Concurrent exact replay must succeed')
            for reply in replies:
                self.private(reply[1])
            doc = replies[0][2]
            self.assertEqual(doc['id'], replies[1][2]['id'])
            self.assertEqual(doc['version'], replies[1][2]['version'])
            self.assertEqual((doc['resource'], doc['category'], doc['html']), ('stories.rescue', 'rescue', '<p></p>'))
            self.assertTrue(doc['compatibility']['editable'] and doc['operations']['edit'])
            after = self.inspect()
            self.assertEqual((after['postCount'], after['receiptCount'], after['revisionCount']), (1, 1, 1))
            self.assertEqual(after['documents'][0]['counter'], 1)
            self.assertEqual(self.request('/api/cms/create', good)[2]['id'], doc['id'])
            self.assertEqual(self.inspect()['snapshotHash'], after['snapshotHash'], 'Replay adds no native rows, receipts or revisions')
            updated_title = self.fixture['titlePrefix'] + 'Updated & "quotes" 🐶'
            edit = {key: doc[key] for key in ('resource', 'id', 'version', 'category')} | {
                'title': updated_title, 'html': '<p>기존 초안 편집</p>', 'intent': 'draft', 'mutationId': str(uuid.uuid4())}
            status, headers, updated = self.request('/api/cms/save', edit)
            self.assertEqual(status, 200, 'Existing created draft plain title save must succeed')
            self.private(headers)
            self.assertEqual((updated['id'], updated['title'], updated['html']), (doc['id'], updated_title, edit['html']))
            self.assertNotEqual(updated['version'], doc['version'])
            after = self.inspect()
            self.assertEqual((after['postCount'], after['receiptCount'], after['revisionCount']), (1, 1, 3))
            self.assertEqual(after['documents'][0]['counter'], 2)
            status, _, current_replay = self.request('/api/cms/create', good)
            self.assertEqual(status, 200)
            self.assertEqual((current_replay['id'], current_replay['version'], current_replay['title'], current_replay['html']),
                             (updated['id'], updated['version'], updated_title, edit['html']))
            self.assertEqual(self.inspect()['snapshotHash'], after['snapshotHash'], 'Creation replay after editing must return current draft without native writes')
            source_status, _, source_session = self.request('/wp-admin/admin-post.php?action=weact_cms_session', base=WP_BASE)
            self.assertEqual(source_status, 200)
            source_status, _, source_doc = self.request('/wp-json/weact/v1/next-cms/create', good, base=WP_BASE, nonce=source_session['restNonce'])
            self.assertEqual(source_status, 200, 'Native source route exact replay must succeed')
            self.assertEqual(source_doc['id'], doc['id'])
            self.assertEqual((source_doc['title'], source_doc['html']), (updated_title, edit['html']))
            self.assertEqual(self.request('/wp-json/weact/v1/next-cms/create', good, base=WP_BASE, anonymous=True)[0], 401)
            self.assertEqual(self.inspect()['snapshotHash'], after['snapshotHash'])
            self.assertEqual(self.request('/api/cms/create', good | {'title': good['title'] + ' changed'})[0], 409)
            self.assertEqual(self.inspect()['snapshotHash'], after['snapshotHash'])
            self.browser_creation()
            final = self.inspect()
            self.assertEqual((final['postCount'], final['receiptCount']), (3, 3))
            self.assertEqual(sorted(d['counter'] for d in final['documents']), [2, 2, 2])
            self.assertEqual(final['revisionCount'], 9)
            proof = {'createdDrafts': 3, 'parallelRequests': 2, 'uniqueParallelDrafts': 1,
                     'browserViewports': 2, 'browserBodySaves': 2, 'canonicalSaves': 3, 'nativeRevisions': 9,
                     'lateCrossConnectionRollbacks': 2,
                     'nativeOriginsReceiptsProjectionVerified': True, 'uploads': 0, 's3Writes': 0}
        finally:
            result = self.fixture_command('cleanup')
            self.assertEqual(result['residual'], dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0))
            print('WEACT_NEXT_CMS_CREATE_CLEANUP=' + json.dumps(result['residual'], sort_keys=True))
        print('WEACT_NEXT_CMS_CREATE_PROOF=' + json.dumps(proof | {'residual': result['residual']}, sort_keys=True))

    def browser_creation(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page()
                        errors = []
                        page.on('pageerror', lambda _: errors.append(True))
                        self.assertEqual(page.goto(BASE + '/admin').status, 200)
                        page.get_by_role('button', name='새 글 작성', exact=True).click()
                        form = page.get_by_role('form', name='새 글 초안 만들기', exact=True)
                        title = self.fixture['titlePrefix'] + 'browser ' + str(width)
                        form.get_by_role('textbox', name='새 글 제목', exact=True).fill(title)
                        with page.expect_response(lambda response: '/api/cms/create' in response.url and response.request.method == 'POST') as event:
                            form.get_by_role('button', name='초안 만들기', exact=True).click()
                        self.assertEqual(event.value.status, 200, 'Browser creation must succeed')
                        created = event.value.json()
                        self.assertEqual(created['html'], '<p></p>')
                        editor = page.locator('.ProseMirror')
                        editor.wait_for()
                        literal = '신규 초안 ' + str(width) + ' &amp; <text> 🐶'
                        editor.locator('p').first.fill(literal)
                        page.get_by_role('toolbar', name='서식 도구', exact=True).get_by_role('button', name='표', exact=True).click()
                        table = editor.locator('table[data-weact-table="1"]')
                        table.wait_for()
                        self.assertEqual(table.locator('td,th').count(), 9)
                        table.locator('p').first.fill('새 초안 표 ' + str(width))
                        with page.expect_response(lambda response: '/api/cms/save' in response.url and response.request.method == 'POST') as saved_event:
                            page.get_by_role('button', name='임시 저장', exact=True).click()
                        self.assertEqual(saved_event.value.status, 200)
                        saved = saved_event.value.json()
                        self.assertNotEqual(saved['version'], created['version'])
                        self.assertEqual(saved['id'], created['id'])
                        page.get_by_text('임시 저장했습니다.', exact=True).wait_for()
                        page.reload()
                        with page.expect_response(lambda response: '/api/cms/items?' in response.url and urllib.parse.parse_qs(urllib.parse.urlsplit(response.url).query).get('q') == [title]):
                            page.get_by_role('textbox', name='제목 검색', exact=True).fill(title)
                        row = page.get_by_role('row').filter(has=page.get_by_text(title, exact=True))
                        self.assertEqual(row.count(), 1)
                        row.get_by_role('button', name='수정', exact=True).click()
                        editor.wait_for()
                        self.assertIn(literal, editor.inner_text())
                        self.assertEqual(editor.locator('table[data-weact-table="1"] td,table[data-weact-table="1"] th').count(), 9)
                        self.assertIn('새 초안 표 ' + str(width), editor.inner_text())
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                        self.assertEqual(errors, [], 'Creation workflow browser must have no uncaught errors')
                    finally:
                        context.close()
            finally:
                browser.close()


if __name__ == '__main__':
    unittest.main()
