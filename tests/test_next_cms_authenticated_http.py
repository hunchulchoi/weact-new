"""CP77: isolated real-session BFF proof; stage resources and owned fixtures only."""
import json
import os
from pathlib import Path
import subprocess
import unittest
import urllib.parse
import uuid
from tests.next_cms_http_helpers import HttpClient, encode_cookie, private_headers, safe_json, target
from tests import test_next_cms_photo_save_stage as photo

ROOT = Path(__file__).resolve().parents[1]
ENABLED = (os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
           and os.environ.get('WEACT_NEXT_CMS_HTTP_TEST_ALLOW') == '1')


class AuthenticatedHttpProtocol(unittest.TestCase):
    def test_proof_filename_is_checkpoint_allowlisted(self):
        from unittest.mock import patch
        runner = AuthenticatedHttpStage(methodName='runTest')
        with patch.dict(os.environ, {'WEACT_NEXT_CMS_HTTP_CHECKPOINT': 'cp78'}):
            self.assertEqual(runner.proof_path().name, 'next-cms-cp78-http-proof.json')
        with patch.dict(os.environ, {'WEACT_NEXT_CMS_HTTP_CHECKPOINT': '../private'}):
            with self.assertRaisesRegex(AssertionError, '^Owned HTTP checkpoint rejected$'):
                runner.proof_path()

    def test_target_requires_exact_loopback_and_v4_run(self):
        run = str(uuid.uuid4())
        self.assertEqual(target('http://127.0.0.1:18082', run), ('http://127.0.0.1:18082', run))
        for base in ['https://weact-new.devfor.link', 'http://127.0.0.1:18081',
                     'http://127.0.0.1:18082/', 'http://localhost:18082', 'http://user@127.0.0.1:18082']:
            with self.assertRaisesRegex(AssertionError, '^Owned HTTP target rejected$'):
                target(base, run)
        for value in ['', str(uuid.uuid1()), run.upper(), run + '\n']:
            with self.assertRaisesRegex(AssertionError, '^Owned HTTP target rejected$'):
                target('http://127.0.0.1:18082', value)

    def test_cookie_and_json_fail_without_private_diagnostics(self):
        cookie = encode_cookie('wordpress_logged_in_' + 'a' * 32, 'actor|1800000000|token|hmac')
        self.assertTrue(cookie.endswith('actor%7C1800000000%7Ctoken%7Chmac'))
        for name, value in [('other', 'secret'), ('wordpress_logged_in_' + 'a' * 32, 'secret\r\n')]:
            with self.assertRaisesRegex(AssertionError, '^Owned HTTP cookie rejected$'):
                encode_cookie(name, value)
        self.assertEqual(safe_json(b'{"ok":true}'), {'ok': True})
        for raw in [b'<html>password=secret</html>', b'[]', b'{"x":1,"x":2}', b'{"x":NaN}', b'\xff']:
            with self.assertRaisesRegex(AssertionError, '^Owned HTTP JSON rejected$'):
                safe_json(raw)

    def test_private_headers_require_all_contract_fields(self):
        headers = {'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff'}
        private_headers(headers)
        for key in headers:
            with self.assertRaisesRegex(AssertionError, '^Owned HTTP privacy contract failed$'):
                private_headers({k: v for k, v in headers.items() if k != key})


@unittest.skipUnless(ENABLED, 'Root serialized owned HTTP opt-in required')
class AuthenticatedHttpStage(unittest.TestCase):
    def proof_path(self):
        checkpoint = os.environ.get('WEACT_NEXT_CMS_HTTP_CHECKPOINT', 'cp77')
        if checkpoint not in ['cp77', 'cp78']:
            raise AssertionError('Owned HTTP checkpoint rejected')
        return ROOT / 'artifacts' / ('next-cms-' + checkpoint + '-http-proof.json')

    def fixture(self, run, mode):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_HTTP_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1',
                '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture', '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_MODE=' + mode,
                '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_RUN=' + run,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-photo-save.php";']
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned HTTP fixture process failed: ' + mode) from None
        self.assertEqual(result.returncode, 0, 'Owned HTTP fixture operation failed: ' + mode)
        return photo.fixture_output(result.stdout, run)

    def inspect(self, run):
        return self.fixture(run, 'inspect')

    def detail(self, client, fixture):
        path = '/api/cms/detail?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': 'wp:' + str(fixture['post'])})
        status, headers, raw = client.request(path)
        self.assertEqual(status, 200, 'Authenticated own detail failed')
        private_headers(headers)
        return safe_json(raw)

    def payload(self, doc, html=None):
        return {**{key: doc[key] for key in ['resource', 'id', 'version', 'title', 'category']},
                'html': doc['html'] if html is None else html, 'intent': 'save', 'mutationId': str(uuid.uuid4())}

    def json_request(self, client, path, body, expected=200):
        status, headers, raw = client.request(path, body=body)
        self.assertEqual(status, expected, 'Authenticated BFF response status failed: ' + path.split('?')[0])
        private_headers(headers)
        return safe_json(raw)

    def binary(self, client, identity, expected):
        status, headers, raw = client.request('/api/cms/media?' + urllib.parse.urlencode(identity))
        self.assertEqual(status, expected, 'Authenticated derivative scope failed')
        private_headers(headers)
        if expected == 200:
            import hashlib
            self.assertTrue(raw[:4] == b'RIFF' and raw[8:12] == b'WEBP', 'Managed WebP bytes required')
            self.assertTrue(hashlib.sha256(raw).hexdigest() == identity['sha'], 'Derivative hash mismatch')
        else:
            self.assertFalse(raw[:4] == b'RIFF', 'Revoked derivative bytes escaped')

    def test_two_online_accounts_upload_save_reopen_and_revocation(self):
        base, stack_run = target(os.environ.get('WEACT_NEXT_CMS_HTTP_TEST_URL'), os.environ.get('WEACT_NEXT_CMS_HTTP_RUN'))
        self.assert_owned_stack(stack_run)
        runs = [str(uuid.uuid4()), str(uuid.uuid4())]
        proof_path = self.proof_path()
        proof = {'result': 'FAIL', 'accounts': 2, 'actualBffHttp': True,
                 'passwordLoginFormVerified': False, 'customerWrites': 0,
                 'uploads': 0, 'canonicalWrites': 0, 'cleanup': [], 'fixtureRuns': runs}
        # Only owned UUIDs, counts and verdicts; enough to recover an interrupted run.
        proof_path.write_text(json.dumps(proof, indent=2) + '\n')
        try:
            actors = [self.fixture(run, 'create') for run in runs]
            self.assertTrue(actors[0]['user'] != actors[1]['user'] and actors[0]['post'] != actors[1]['post'], 'Independent actors and owners required')
            clients = [HttpClient(base, encode_cookie(actor['cookieName'], actor['cookieValue'])) for actor in actors]
            for actor in actors:
                self.assertFalse(actor['nativeEditCap'] or actor['nativeUploadCap'], 'Do not grant native edit/upload capabilities')
            anonymous = HttpClient(base)
            self.assertEqual(anonymous.request('/api/cms/workspace')[0], 401)
            docs, uploads, identities = [], [], []
            for actor, client in zip(actors, clients):
                status, headers, raw = client.request('/api/cms/workspace')
                self.assertEqual(status, 200, 'Online WordPress session required')
                private_headers(headers)
                workspace = safe_json(raw)
                self.assertTrue([row['id'] for row in workspace['resources']] == ['stories.rescue'], 'Exact actor resource scope required')
                doc = self.detail(client, actor)
                self.assertTrue(doc['compatibility']['editable'] and doc['operations']['edit'], 'Own draft edit permission required')
                self.assertEqual(client.request('/api/cms/items?resource=stories.press')[0], 403)
                metadata_input = {key: doc[key] for key in ['resource', 'id', 'version']}
                metadata_input['url'] = 'https://example.com/'
                metadata = self.json_request(client, '/api/cms/link-metadata', metadata_input)
                self.assertTrue(metadata['title'] == 'Example Domain' and metadata['source'] == 'example.com' and metadata['provider'] == 'web', 'Authenticated real metadata transport required')
                thumbnail = self.json_request(client, '/api/cms/link-thumbnail', {**metadata_input, 'mutationId': str(uuid.uuid4())})
                self.assertTrue(thumbnail == {'upload': None}, 'No image candidate must not create an upload')
                path = '/api/cms/media-upload?' + urllib.parse.urlencode({'resource': doc['resource'], 'id': doc['id'], 'version': doc['version'], 'mutationId': str(uuid.uuid4())})
                status, headers, raw = client.request(path, data=photo.synthetic_png(), mime='image/png')
                self.assertEqual(status, 200, 'Actual BFF pending upload failed')
                private_headers(headers)
                upload = safe_json(raw)
                self.assertTrue(upload['pending'] and upload['id'] == doc['id'], 'Owner-bound pending response required')
                self.assertTrue(self.detail(client, actor)['version'] == doc['version'], 'Upload must not save the owner')
                docs.append(doc); uploads.append(upload); identities.append(upload['asset']['image'])
                proof['uploads'] += 1
            for index in range(2):
                own, other = clients[index], clients[1-index]
                self.binary(own, identities[index], 200)
                self.binary(other, identities[index], 404)
                cross = self.detail(other, actors[index])
                self.assertFalse(cross['operations']['edit'] or cross['compatibility']['editable'], 'Shared view permission must not grant foreign-owner editing')
                self.json_request(other, '/api/cms/save', self.payload(docs[index]), 403)
                cross_upload = '/api/cms/media-upload?' + urllib.parse.urlencode({'resource': docs[index]['resource'], 'id': docs[index]['id'], 'version': docs[index]['version'], 'mutationId': str(uuid.uuid4())})
                self.assertEqual(other.request(cross_upload, data=photo.synthetic_png(), mime='image/png')[0], 403)
                foreign = {**identities[index], 'id': docs[1-index]['id']}
                self.json_request(other, '/api/cms/save', self.payload(docs[1-index], photo.photo_body([dict(identity=foreign, alt='foreign', caption='')])) , 422)
                self.assertTrue(self.inspect(runs[index])['counter'] == 0, 'Rejected cross-owner writes must not mutate')
            proof['pendingCrossAccountDenied'] = True
            proof['authenticatedMetadataAndNoCandidateThumbnail'] = True
            for index, (client, doc) in enumerate(zip(clients, docs)):
                body = photo.photo_body([dict(identity=identities[index], alt='구조 사진 "\' 🐶', caption='현장 소식 &amp; 동행')])
                payload = self.payload(doc, body)
                saved = self.json_request(client, '/api/cms/save', payload)
                proof['canonicalWrites'] += 1
                self.assertTrue(saved['version'] != doc['version'] and saved['publicId'] == doc['publicId'], 'Save must preserve public identity and increment version')
                replay = self.json_request(client, '/api/cms/save', payload)
                self.assertTrue(replay['version'] == saved['version'], 'Exact save replay must not mutate')
                reopened = self.detail(client, actors[index])
                self.assertTrue(reopened['version'] == saved['version'] and photo.body_photos(reopened['html']) == [dict(id=identities[index]['attachment'], alt='구조 사진 "\' 🐶', caption='현장 소식 &amp; 동행')], 'Reopen must preserve exact photo identity and text')
                inspected = self.inspect(runs[index])
                self.assertTrue(inspected['counter'] == 1 and inspected['objects'] == 5 and inspected['projectionMatches'], 'Native canonical/projection/promotion proof required')
                self.assertTrue(inspected['pendingStates'][str(identities[index]['attachment'])] == 'saved', 'Pending upload must be promoted')
                for reader in clients:
                    self.binary(reader, identities[index], 200)
                self.binary(anonymous, identities[index], 401)
                status, _, raw = client.request('/api/cms/revisions?' + urllib.parse.urlencode({'resource': doc['resource'], 'id': doc['id']}))
                self.assertEqual(status, 200, 'Actual BFF revision list failed')
                self.assertGreaterEqual(len(safe_json(raw)['items']), 2)
                history = safe_json(raw)
                status, _, raw = clients[1-index].request('/api/cms/revisions?' + urllib.parse.urlencode({'resource': doc['resource'], 'id': doc['id']}))
                self.assertEqual(status, 200, 'Granted shared view must allow history metadata')
                self.assertFalse(safe_json(raw)['canRestore'], 'Other actor cannot restore history')
                self.assertEqual(clients[1-index].request('/api/cms/revision?' + urllib.parse.urlencode({'resource': doc['resource'], 'id': doc['id'], 'revisionId': history['items'][0]['id']}))[0], 403)
                docs[index] = reopened
            proof['savedSharedViewAllowed'] = True
            self.browser_check(base, actors, clients, docs, proof)
            stable = [self.inspect(run) for run in runs]
            for mode, expected in [('revoke-edit', 403), ('disable', 401), ('revoke-token', 401)]:
                self.fixture(runs[0], mode)
                try:
                    self.json_request(clients[0], '/api/cms/save', self.payload(docs[0]), expected)
                    path = '/api/cms/media-upload?' + urllib.parse.urlencode({'resource': docs[0]['resource'], 'id': docs[0]['id'], 'version': docs[0]['version'], 'mutationId': str(uuid.uuid4())})
                    self.assertEqual(clients[0].request(path, data=photo.synthetic_png(), mime='image/png')[0], expected)
                    metadata_input = {key: docs[0][key] for key in ['resource', 'id', 'version']}
                    metadata_input['url'] = 'https://example.com/'
                    self.json_request(clients[0], '/api/cms/link-metadata', metadata_input, expected)
                    self.json_request(clients[0], '/api/cms/link-thumbnail', {**metadata_input, 'mutationId': str(uuid.uuid4())}, expected)
                    if mode != 'revoke-edit':
                        self.binary(clients[0], identities[0], 401)
                    self.binary(clients[1], identities[1], 200)
                    self.assertTrue(self.detail(clients[1], actors[1])['version'] == docs[1]['version'], 'One actor revocation must not affect the other actor')
                finally:
                    self.fixture(runs[0], 'restore')
                self.assertTrue([self.inspect(run) for run in runs] == stable, 'Denied requests must preserve both owners and inventories')
            proof['permissionSessionFences'] = 3
            proof['newObjects'] = 10
            proof['result'] = 'PASS'
        finally:
            cleanup_failed = False
            for run in reversed(runs):
                try:
                    cleaned = self.fixture(run, 'cleanup')
                    self.assertTrue(cleaned['residual'] == dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0), 'Exact owned cleanup residual required')
                    proof['cleanup'].append(cleaned['residual'])
                except Exception:
                    cleanup_failed = True
            if cleanup_failed:
                proof['result'] = 'FAIL'; proof['cleanupFailed'] = True
            proof_path.write_text(json.dumps(proof, indent=2) + '\n')
            self.assertFalse(cleanup_failed, 'Owned cleanup incomplete; preserve stack/state for recovery')

    def assert_owned_stack(self, run):
        try:
            for kind in ['next', 'wordpress']:
                name = 'weact-cp77-http-' + run + '-' + kind
                row = json.loads(subprocess.check_output(['docker', 'inspect', name], stderr=subprocess.DEVNULL, timeout=20))[0]
                labels = row['Config']['Labels']
                if labels.get('weact.fixture.owner') != 'weact.next-cms.cp77.http-stack' or labels.get('weact.fixture.run') != run or not row['State']['Running']:
                    raise ValueError()
                env = dict(pair.split('=', 1) for pair in row['Config']['Env'])
                if kind == 'next':
                    if env.get('WEACT_CMS_WRITE_SCOPE') != 'fixture' or env.get('WEACT_CMS_WRITE_ENABLED') != '1' or env.get('WEACT_CMS_PUBLIC_ORIGIN') != 'http://127.0.0.1:18082':
                        raise ValueError()
                elif env.get('WEACT_NEXT_CMS_WRITE_SCOPE') != 'fixture' or env.get('WORDPRESS_DB_HOST', '').split(':')[0] != 'stage.devfor.link':
                    raise ValueError()
        except Exception:
            raise AssertionError('Owned HTTP stack identity rejected') from None

    def browser_check(self, base, actors, clients, docs, proof):
        from playwright.sync_api import sync_playwright
        views = []
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for index, actor in enumerate(actors):
                    for width in [375, 1440]:
                        context = browser.new_context(viewport={'width': width, 'height': 900})
                        try:
                            context.add_cookies([{'name': actor['cookieName'], 'value': urllib.parse.quote(actor['cookieValue'], safe=''), 'url': base, 'httpOnly': True, 'sameSite': 'Lax'}])
                            page = context.new_page(); errors = []
                            page.on('pageerror', lambda _: errors.append(True))
                            self.assertEqual(page.goto(base + '/admin').status, 200)
                            with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/items' and dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(response.url).query)).get('q') == actor['title']):
                                page.get_by_role('textbox', name='제목 검색', exact=True).fill(actor['title'])
                            row = page.get_by_role('row').filter(has=page.get_by_text(actor['title'], exact=True))
                            row.wait_for(); self.assertEqual(row.count(), 1, 'Exact own browser row required')
                            row.get_by_role('button', name='수정', exact=True).click()
                            page.locator('.ProseMirror').wait_for()
                            image = page.locator('.ProseMirror figure[data-weact-photo] img')
                            self.assertEqual(image.count(), 1, 'Saved managed photo must reopen in actual editor')
                            page.wait_for_function('(image)=>image.complete && image.naturalWidth>0', arg=image.element_handle())
                            self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'), 'Actual editor must fit viewport')
                            if width == 1440:
                                page.get_by_role('textbox', name='제목', exact=True).fill(actor['title'] + ' 검수 완료')
                                with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/save') as save:
                                    page.get_by_role('button', name='임시 저장', exact=True).click()
                                self.assertEqual(save.value.status, 200, 'Actual browser save failed')
                                page.get_by_text('임시 저장했습니다.', exact=True).wait_for()
                                proof['canonicalWrites'] += 1
                                docs[index] = self.detail(clients[index], actor)
                                self.assertTrue(docs[index]['title'] == actor['title'] + ' 검수 완료', 'Browser save must persist in native owner')
                            self.assertFalse(errors, 'Actual editor runtime/hydration error')
                            views.append({'actor': index + 1, 'width': width, 'savedImageLoaded': True, 'overflow': False})
                        finally:
                            context.close()
            finally:
                browser.close()
        proof['browserViews'] = views
