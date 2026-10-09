"""Opt-in CP60 upload proof. Only exact actor-owned fixture rows/new S3 keys are removed.

Private cookies, HTML and subprocess stderr stay in memory; failures emit no URLs,
request bodies, credentials, screenshots or HAR. Root must serialize execution.
"""
import base64
import hashlib
import http.client
import json
import os
import pathlib
import re
import struct
import subprocess
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_NEXT_CMS_UPLOAD_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_UPLOAD_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_UPLOAD_WP_URL', 'http://localhost:18080')
ENABLED = (BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
           and os.environ.get('WEACT_NEXT_CMS_UPLOAD_TEST_ALLOW') == '1')


def synthetic_png(color=(20, 100, 80)):
    """Public synthetic 4x4 RGB fixture; no external file/upload data is reused."""
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    pixels = b''.join(b'\0' + bytes(color) * 4 for _ in range(4))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 4, 4, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b''))


def fixture_output(output, run):
    try:
        rows = [line[len(MARKER):] for line in output.splitlines() if line.startswith(MARKER)]
        if len(rows) != 1 or str(uuid.UUID(run, version=4)) != run:
            raise ValueError()
        result = json.loads(rows[0])
        if not isinstance(result, dict) or result.get('run') != run:
            raise ValueError()
        return result
    except Exception:
        raise AssertionError('Owned upload fixture protocol failed') from None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class UploadFixtureProtocol(unittest.TestCase):
    def test_synthetic_png_exact_dimensions_and_protocol(self):
        raw = synthetic_png()
        self.assertEqual(raw[:8], b'\x89PNG\r\n\x1a\n')
        self.assertEqual(struct.unpack('>II', raw[16:24]), (4, 4))
        self.assertNotEqual(raw, synthetic_png((21, 100, 80)))
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output(MARKER + json.dumps({'run': run}), run), {'run': run})
        for raw_output in ('', MARKER + '{}', MARKER + '{}\n' + MARKER + '{}'):
            with self.assertRaisesRegex(AssertionError, '^Owned upload fixture protocol failed$'):
                fixture_output(raw_output, run)


@unittest.skipUnless(ENABLED, 'Dedicated upload fixtures require root serialized opt-in')
class NextCmsUploadStage(unittest.TestCase):
    def fixture_command(self, mode):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_UPLOAD_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_UPLOAD_MODE=' + mode,
                '-e', 'WEACT_NEXT_CMS_UPLOAD_RUN=' + self.run_id,
                '-e', 'WEACT_NEXT_CMS_UPLOAD_PNG=' + base64.b64encode(self.png).decode('ascii'),
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-upload.php";']
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned upload fixture process failed: ' + mode) from None
        self.assertEqual(result.returncode, 0, 'Owned upload fixture operation failed: ' + mode)
        return fixture_output(result.stdout, self.run_id)

    def request(self, base, path, *, data=None, mime='image/png', origin=None,
                authenticated=True, nonce=None, method=None):
        headers = {'Accept': '*/*'}
        if authenticated:
            headers['Cookie'] = self.cookie
        if nonce:
            headers['X-WP-Nonce'] = nonce
        if data is not None:
            headers.update({'Content-Type': mime, 'Origin': origin or BASE})
        request = urllib.request.Request(base + path, data=data, headers=headers,
                                         method=method or ('POST' if data is not None else 'GET'))
        try:
            response = urllib.request.build_opener(NoRedirect()).open(request, timeout=75)
        except urllib.error.HTTPError as error:
            response = error
        except Exception:
            raise AssertionError('Owned upload HTTP transport failed') from None
        with response:
            body = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(body), 13 * 1024 * 1024, 'Bounded response required')
            return response.status, response.headers, body

    def parsed(self, raw):
        try:
            value = json.loads(raw)
            if not isinstance(value, dict):
                raise ValueError()
            return value
        except Exception:
            raise AssertionError('Owned upload JSON response invalid') from None

    def declared_oversize(self, path):
        """Only the advertised-length gate is native-tested; no oversized body is sent."""
        origin = urllib.parse.urlsplit(BASE)
        connection = http.client.HTTPConnection(origin.hostname, origin.port, timeout=30)
        try:
            connection.putrequest('POST', path)
            for name, value in {'Cookie': self.cookie, 'Origin': BASE, 'Content-Type': 'image/png',
                                'Content-Length': str(20 * 1024 * 1024 + 1)}.items():
                connection.putheader(name, value)
            connection.endheaders()
            response = connection.getresponse()
            self.assertEqual(response.status, 400, 'Advertised oversized Content-Length must be rejected before reading body')
            self.assertLessEqual(len(response.read(4097)), 4096)
        except AssertionError:
            raise
        except Exception:
            raise AssertionError('Declared-size boundary HTTP transport failed') from None
        finally:
            connection.close()

    def upload_path(self, native=False, **changes):
        query = {'resource': 'stories.rescue',
                 'id': str(self.fixture['post']) if native else 'wp:' + str(self.fixture['post']),
                 'version': self.fixture['version'], 'mutationId': self.mutation_id, **changes}
        prefix = '/wp-json/weact/v1/next-cms/media-upload?' if native else '/api/cms/media-upload?'
        return prefix + urllib.parse.urlencode(query)

    def binary_path(self, identity, native=False, **changes):
        query = {**identity, **changes}
        if native:
            query['id'] = query['id'][3:]
        return ('/wp-json/weact/v1/next-cms/media?' if native else '/api/cms/media?') + urllib.parse.urlencode(query)

    def assert_private(self, headers):
        self.assertTrue({'private', 'no-store'} <= {part.strip().lower() for part in headers.get('Cache-Control', '').split(',')}, 'Private no-store response required')
        self.assertIn('cookie', ','.join(headers.get_all('Vary', [])).lower())
        self.assertEqual(headers.get('X-Content-Type-Options'), 'nosniff')

    def validate_result(self, result):
        self.assertEqual(set(result), {'resource', 'id', 'mutationId', 'expiresAt', 'pending', 'asset'})
        self.assertEqual(result['resource'], 'stories.rescue')
        self.assertEqual(result['id'], 'wp:' + str(self.fixture['post']))
        self.assertEqual(result['mutationId'], self.mutation_id)
        self.assertIs(result['pending'], True)
        self.assertTrue(type(result['expiresAt']) is int and time.time() * 1000 < result['expiresAt'] <= time.time() * 1000 + 30 * 60000)
        asset = result['asset']
        self.assertEqual(set(asset), {'id', 'alt', 'caption', 'width', 'height', 'thumbnail', 'image'})
        self.assertTrue(type(asset['id']) is int and asset['id'] > 0)
        self.assertTrue(type(asset['width']) is int and 0 < asset['width'] <= 960)
        self.assertTrue(type(asset['height']) is int and asset['height'] > 0)
        self.assertTrue(isinstance(asset['alt'], str) and isinstance(asset['caption'], str))
        for name, variant in [('thumbnail', 'card_320'), ('image', 'detail_960')]:
            identity = asset[name]
            self.assertEqual(set(identity), {'resource', 'id', 'attachment', 'uuid', 'version', 'sha', 'variant'})
            self.assertEqual(identity['resource'], result['resource'])
            self.assertEqual(identity['id'], result['id'])
            self.assertEqual(identity['attachment'], asset['id'])
            self.assertTrue(bool(re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}', identity['uuid'])))
            self.assertEqual(identity['version'], 1)
            self.assertTrue(bool(re.fullmatch(r'[a-f0-9]{64}', identity['sha'])))
            self.assertEqual(identity['variant'], variant)

    def binary_check(self, identity, native=False):
        base = WP_BASE if native else BASE
        path = self.binary_path(identity, native)
        kwargs = {'nonce': self.nonce} if native else {}
        status, headers, body = self.request(base, path, **kwargs)
        self.assertEqual(status, 200, 'Own pending derivative GET failed')
        self.assert_private(headers)
        self.assertEqual(headers.get_content_type(), 'image/webp')
        self.assertEqual(hashlib.sha256(body).hexdigest(), identity['sha'])
        self.assertTrue(body[:4] == b'RIFF' and body[8:12] == b'WEBP')
        self.assertEqual(int(headers.get('Content-Length', '-1')), len(body))
        status, head, empty = self.request(base, path, method='HEAD', **kwargs)
        self.assertEqual(status, 200, 'Own pending derivative HEAD failed')
        self.assert_private(head)
        self.assertEqual(empty, b'')
        self.assertEqual(head.get('Content-Length'), headers.get('Content-Length'))

    def test_pending_upload_replay_privacy_and_exact_cleanup(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.assertIn(WP_BASE, ('http://localhost:18080', 'http://127.0.0.1:18080'))
        self.run_id = str(uuid.uuid4())
        self.png = synthetic_png()
        self.mutation_id = str(uuid.uuid4())
        self.fixture = None
        self.proof = {}
        try:
            self.fixture = self.fixture_command('create')
            self.assertTrue(all(type(self.fixture.get(key)) is int and self.fixture[key] > 0 for key in ('post', 'user')))
            self.assertFalse(self.fixture['nativeEditCap'], 'Personal edit scope must not grant native CMS edit cap')
            self.assertFalse(self.fixture['nativeUploadCap'], 'Personal edit scope must not grant upload_files')
            self.assertTrue(bool(re.fullmatch(r'wordpress_logged_in_[a-f0-9]{32}', self.fixture['cookieName'])))
            self.assertTrue(isinstance(self.fixture['cookieValue'], str) and 20 < len(self.fixture['cookieValue']) <= 4096)
            self.cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['cookieValue'], safe='')
            status, _, raw = self.request(WP_BASE, '/wp-admin/admin-post.php?action=weact_cms_session')
            self.assertEqual(status, 200, 'Native session bootstrap failed')
            self.nonce = self.parsed(raw)['restNonce']
            self.assertTrue(bool(re.fullmatch(r'[A-Za-z0-9]{10}', self.nonce)))
            status, _, raw = self.request(BASE, '/api/cms/detail?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': 'wp:' + str(self.fixture['post'])}))
            self.assertEqual(status, 200, 'Own upload draft detail required')
            detail = self.parsed(raw)
            self.assertTrue(detail['operations']['edit'], 'Own basic prose must have editor edit permission')
            self.assertTrue(detail['compatibility']['editable'], 'Own basic prose must remain editable')
            before = self.fixture_command('inspect')
            self.assertEqual(before['count'], 0)
            self.assertEqual(before['objects'], 0)
            path = self.upload_path()
            status, headers, raw = self.request(BASE, path, data=self.png)
            self.assertEqual(status, 200, 'Own pending raw PNG upload failed')
            self.assert_private(headers)
            uploaded = self.parsed(raw)
            self.validate_result(uploaded)
            inspection = self.fixture_command('inspect')
            self.assertTrue(inspection['ownerUnchanged'])
            self.assertEqual(inspection['count'], 1)
            self.assertEqual(inspection['objects'], 5)
            self.assertEqual(inspection['receipts'], 1)
            for native in (False, True):
                base = WP_BASE if native else BASE
                status, headers, raw = self.request(base, self.upload_path(native), data=self.png, nonce=self.nonce if native else None)
                self.assertEqual(status, 200, 'Exact pending upload replay failed')
                self.assert_private(headers)
                self.assertEqual(self.parsed(raw), uploaded, 'Replay must return the same asset/expiry')
            counter = self.fixture_command('replay-counter')
            self.assertEqual(counter['status'], 200)
            self.assertEqual(counter['puts'], 0, 'Exact replay must perform no S3 PUT')
            self.assertTrue(counter['sameAttachment'])
            self.assertEqual(self.fixture_command('inspect'), inspection, 'Replay must preserve object inventory and native state')
            for native in (False, True):
                for identity in (uploaded['asset']['thumbnail'], uploaded['asset']['image']):
                    self.binary_check(identity, native)
            identity = uploaded['asset']['image']
            binary = self.binary_path(identity)
            for method in ('GET', 'HEAD'):
                self.assertEqual(self.request(BASE, binary, authenticated=False, method=method)[0], 401)
            self.assertEqual(self.request(BASE, self.binary_path(identity, resource='stories.press'))[0], 403)
            q = identity
            for owner in (0, self.fixture['post']):
                old = f"/wp-json/weact/v1/cms-media/{owner}/{q['attachment']}/{q['uuid']}/v{q['version']}/{q['sha']}/{q['variant']}.webp"
                self.assertEqual(self.request(WP_BASE, old, authenticated=False)[0], 404, 'Pending legacy native URL must not become public')
            private = self.fixture_command('original-private')
            self.assertTrue(private['private'], 'New original must not be anonymously readable')
            cases = [({}, self.png, 'image/png', 'https://example.invalid', 403),
                     ({'resource': 'stories.press'}, self.png, 'image/png', None, 403),
                     ({'version': 'sha256:' + '0' * 64}, self.png, 'image/png', None, 409),
                     ({}, synthetic_png((21, 100, 80)), 'image/png', None, 409),
                     ({}, self.png, 'image/jpeg', None, 409),
                     ({'mutationId': str(uuid.uuid4())}, b'x' * 11, 'image/png', None, 400),
                     ({'mutationId': str(uuid.uuid4())}, b'<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml', None, 400),
                     ({'mutationId': str(uuid.uuid4())}, b'<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/png', None, 422)]
            for changes, payload, mime, origin, expected in cases:
                self.assertEqual(self.request(BASE, self.upload_path(**changes), data=payload, mime=mime, origin=origin)[0], expected, 'Invalid or stale upload must refuse')
            self.declared_oversize(self.upload_path(mutationId=str(uuid.uuid4())))
            for suffix in ('&unknown=1', '&mutationId=' + self.mutation_id):
                self.assertEqual(self.request(BASE, path + suffix, data=self.png)[0], 400, 'Ambiguous upload query must refuse')
            self.assertEqual(self.request(WP_BASE, self.upload_path(True, mutationId=str(uuid.uuid4())), data=b'<svg xmlns="http://www.w3.org/2000/svg"/>', mime='image/svg+xml', nonce=self.nonce)[0], 422, 'Native unsupported MIME must refuse')
            self.assertEqual(self.request(BASE, path, data=self.png, authenticated=False)[0], 401)
            # Customer rows are read only; valid upload inputs must be fenced before writes.
            status, _, raw = self.request(BASE, '/api/cms/items?resource=stories.rescue&page=1&perPage=50')
            self.assertEqual(status, 200)
            candidates = [item for item in self.parsed(raw)['items'] if item['sourceId'] != self.fixture['post']]
            self.assertTrue(candidates, 'Real customer read-only target required')
            real = candidates[0]
            self.assertFalse(real['operations']['edit'], 'Real customer must remain fixture-fenced')
            self.assertEqual(self.request(BASE, self.upload_path(id=real['id'], version=real['version'], mutationId=str(uuid.uuid4())), data=self.png)[0], 403, 'Real customer upload must refuse')
            self.assertEqual(self.fixture_command('inspect'), inspection, 'Rejected uploads must not change owner/object state')
            for mode, expected in [('upload-failure', 503), ('revoke-during-upload', 403)]:
                evidence = self.fixture_command(mode)
                self.assertEqual(evidence['status'], expected, 'Precommit upload fault must fail closed: ' + mode)
                self.assertGreaterEqual(evidence['puts'], 2 if mode == 'upload-failure' else 1, 'Real new object PUT must execute before fault')
                self.assertEqual(evidence['objects'], 0, 'Precommit upload rollback must remove new UUID objects')
                self.assertEqual(evidence['crossConnection'], mode == 'revoke-during-upload', 'Policy race must use an independent committed connection')
                self.assertTrue(evidence['ownerUnchanged'] and evidence['attachmentsUnchanged'])
                self.assertEqual(self.fixture_command('inspect'), inspection, 'Precommit failure must preserve owner/receipts/attachments')
            for mode, expected in [('expire', 404), ('fence', 404), ('revoke-edit', 404), ('disable', 401), ('revoke-token', 401)]:
                try:
                    self.assertTrue(self.fixture_command(mode)['changed'])
                    status, _, body = self.request(BASE, binary)
                    self.assertEqual(status, expected, 'Pending access fence failed: ' + mode)
                    self.assertFalse(body[:4] == b'RIFF', 'Revoked derivative bytes escaped')
                    if mode == 'revoke-edit':
                        self.assertEqual(self.request(BASE, self.upload_path(mutationId=str(uuid.uuid4())), data=self.png)[0], 403)
                finally:
                    self.assertTrue(self.fixture_command('restore')['restored'])
                self.assertEqual(self.fixture_command('inspect'), inspection, 'Owned fence restore must preserve source/object state')
            self.binary_check(identity)
            self.browser_check()
            final_inspection = self.fixture_command('inspect')
            self.assertTrue(final_inspection['ownerUnchanged'])
            self.assertEqual(final_inspection['count'], 3, 'Only API fixture and two browser uploads may persist')
            self.assertEqual(final_inspection['objects'], 15)
            self.assertEqual(final_inspection['receipts'], 3)
            self.proof = {'uploads': 3, 'newObjects': 15, 'viewports': 2, 'replayPuts': 0, 'pendingFences': 5, 'precommitFaults': 2,
                          'declaredOversizeRejected': True, 'oversizedBodyTransferred': False,
                          'originalSha256': hashlib.sha256(self.png).hexdigest(), 'ownerUnchanged': True}
        finally:
            cleaned = self.fixture_command('cleanup')
            self.assertEqual(cleaned.get('residual'), dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0), 'Exact owned cleanup residual required')
            print('WEACT_NEXT_CMS_UPLOAD_CLEANUP=' + json.dumps(cleaned['residual'], sort_keys=True))
            self.fixture = None
        print('WEACT_NEXT_CMS_UPLOAD_PROOF=' + json.dumps({**self.proof, 'residual': cleaned['residual']}, sort_keys=True))

    def browser_check(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page()
                        errors, owner_saves = [], []
                        page.on('pageerror', lambda _: errors.append(True))
                        page.on('request', lambda request: owner_saves.append(True) if request.method == 'POST' and urllib.parse.urlsplit(request.url).path == '/api/cms/save' else None)
                        self.assertEqual(page.goto(BASE + '/admin').status, 200)
                        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/items' and dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(response.url).query)).get('q') == self.fixture['title']) as filtered:
                            page.get_by_role('textbox', name='제목 검색', exact=True).fill(self.fixture['title'])
                        self.assertEqual(filtered.value.status, 200, 'Own fixture title filter failed')
                        row = page.get_by_role('row').filter(has=page.get_by_text(self.fixture['title'], exact=True))
                        row.wait_for()
                        self.assertEqual(row.count(), 1, 'Exact owned fixture row required')
                        row.get_by_role('button', name='수정', exact=True).click()
                        page.locator('.ProseMirror').wait_for()
                        region = page.get_by_role('region', name='임시 사진 업로드', exact=True)
                        region.wait_for()
                        self.assertTrue(region.get_by_role('button', name='사진 선택', exact=True).is_enabled())
                        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/media-upload') as upload:
                            region.locator('input[type=file][aria-label="사진 파일 선택"]').set_input_files({'name': 'fixture-' + str(width) + '.png', 'mimeType': 'image/png', 'buffer': self.png})
                        self.assertEqual(upload.value.status, 200, 'Actual browser upload failed')
                        result = upload.value.json()
                        # Mutation identity is browser-generated, independent of the API fixture.
                        old_mutation = self.mutation_id
                        try:
                            self.mutation_id = result['mutationId']
                            self.validate_result(result)
                        finally:
                            self.mutation_id = old_mutation
                        region.get_by_text('업로드 완료', exact=True).wait_for()
                        image = region.locator('img')
                        image.scroll_into_view_if_needed()
                        self.assertEqual(image.count(), 1, 'One selected fixture image required')
                        page.wait_for_function('(img)=>img.complete && img.naturalWidth>0', arg=image.element_handle())
                        src = image.get_attribute('src')
                        self.assertTrue(isinstance(src, str) and src.startswith('/api/cms/media?'), 'Pending preview must use the authenticated proxy')
                        query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(src).query))
                        self.assertEqual(set(query), {'resource', 'id', 'attachment', 'uuid', 'version', 'sha', 'variant'})
                        self.assertEqual(query['attachment'], str(result['asset']['id']))
                        self.assertEqual(query['variant'], 'card_320')
                        self.assertTrue(all(part not in src for part in ('_wpnonce', 'restNonce', 'cms/derivatives', 'X-Amz', 'minio', 'http://', 'https://')), 'Pending preview must not expose storage or credentials')
                        self.assertEqual(owner_saves, [], 'Uploading a pending image must not save the owner body')
                        self.assertEqual(len(errors), 0, 'Browser runtime failure')
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'), 'Upload UI must fit viewport')
                        self.assertTrue(self.fixture_command('inspect')['ownerUnchanged'], 'Browser upload must preserve canonical owner body/version/history')
                    finally:
                        context.close()
            finally:
                browser.close()


if __name__ == '__main__':
    unittest.main()
