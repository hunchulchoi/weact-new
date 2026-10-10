"""Opt-in CP61 photo-save proof. Only exact actor-owned fixture rows/new S3 keys are removed.

Private cookies, HTML and subprocess stderr stay in memory; failures emit no URLs,
request bodies, credentials, screenshots or HAR. Root must serialize execution.
"""
import base64
import hashlib
import html
from html.parser import HTMLParser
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
MARKER = 'WEACT_NEXT_CMS_PHOTO_SAVE_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_PHOTO_SAVE_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_PHOTO_SAVE_WP_URL', 'http://localhost:18080')
ENABLED = (BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
           and os.environ.get('WEACT_NEXT_CMS_PHOTO_SAVE_TEST_ALLOW') == '1')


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


def photo_html(identity, alt, caption):
    query = urllib.parse.urlencode({key: identity[key] for key in ('resource', 'id', 'attachment', 'uuid', 'version', 'sha', 'variant')})
    escape = lambda value: html.escape(str(value), quote=True)
    return ('<figure data-weact-photo="1" data-attachment="' + escape(identity['attachment'])
            + '" data-uuid="' + escape(identity['uuid']) + '" data-version="' + escape(identity['version'])
            + '" data-sha="' + escape(identity['sha']) + '"><img src="' + escape('/api/cms/media?' + query)
            + '" alt="' + escape(alt) + '"/><figcaption>' + html.escape(caption) + '</figcaption></figure>')


def photo_body(photos):
    return '<p>사진 앞 본문</p>' + '<p>사진 사이 본문</p>'.join(photo_html(row['identity'], row['alt'], row['caption']) for row in photos) + '<p>사진 뒤 본문</p>'


class PhotoParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.photos, self.current, self.caption = [], None, False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'figure' and attrs.get('data-weact-photo') == '1':
            self.current = {'id': int(attrs['data-attachment']), 'alt': '', 'caption': ''}
        elif tag == 'img' and self.current is not None:
            self.current['alt'] = attrs.get('alt', '')
        elif tag == 'figcaption' and self.current is not None:
            self.caption = True

    def handle_data(self, data):
        if self.caption and self.current is not None:
            self.current['caption'] += data

    def handle_endtag(self, tag):
        if tag == 'figcaption':
            self.caption = False
        if tag == 'figure' and self.current is not None:
            self.photos.append(self.current)
            self.current = None


def body_photos(value):
    parser = PhotoParser()
    parser.feed(value)
    parser.close()
    return parser.photos


class PhotoSaveFixtureProtocol(unittest.TestCase):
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

    def test_wire_photo_preserves_plain_literal_text_and_identity(self):
        identity = {'resource': 'stories.rescue', 'id': 'wp:12', 'attachment': 34,
                    'uuid': str(uuid.uuid4()), 'version': 1, 'sha': 'a' * 64, 'variant': 'detail_960'}
        alt, caption = '따옴표 "\' <text> 🐶', '구조 소식 &amp; “동행” 🐶 <text>'
        self.assertEqual(body_photos(photo_body([dict(identity=identity, alt=alt, caption=caption)])), [dict(id=34, alt=alt, caption=caption)])


@unittest.skipUnless(ENABLED, 'Dedicated upload fixtures require root serialized opt-in')
class NextCmsPhotoSaveStage(unittest.TestCase):
    def fixture_command(self, mode, *, expected=None, save_input=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_MODE=' + mode,
                '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_RUN=' + self.run_id,
                '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_PNG=' + base64.b64encode(self.png).decode('ascii'),
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-photo-save.php";']
        if expected is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_EXPECT=' + json.dumps(expected, ensure_ascii=False)]
        if save_input is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_INPUT=' + json.dumps(save_input, ensure_ascii=False)]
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

    def detail(self):
        status, _, raw = self.request(BASE, '/api/cms/detail?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': 'wp:' + str(self.fixture['post'])}))
        self.assertEqual(status, 200, 'Owned photo draft detail required')
        return self.parsed(raw)

    def save_input(self, doc, body, **changes):
        return {key: doc[key] for key in ('resource', 'id', 'version', 'title', 'category')} | {
            'html': body, 'intent': 'draft', 'mutationId': str(uuid.uuid4()), **changes}

    def save_request(self, payload):
        return self.request(BASE, '/api/cms/save', data=json.dumps(payload, ensure_ascii=False).encode(), mime='application/json')

    def checked_inspection(self, counter, rows):
        expected = {'counter': counter, 'photos': [{'id': row['identity']['attachment'], 'alt': row['alt'], 'caption': row['caption']} for row in rows]}
        return self.fixture_command('inspect', expected=expected)

    def checked_save(self, doc, rows, counter):
        payload = self.save_input(doc, photo_body(rows))
        status, headers, raw = self.save_request(payload)
        self.assertEqual(status, 200, 'Authorized owned photo save failed')
        self.assert_private(headers)
        saved = self.parsed(raw)
        self.assertNotEqual(saved['version'], doc['version'])
        self.assertEqual(body_photos(saved['html']), [{'id': row['identity']['attachment'], 'alt': row['alt'], 'caption': row['caption']} for row in rows], 'Saved editor wire photos must preserve order/plain text')
        self.assertEqual(saved['html'].count('사진 앞 본문'), 1, 'Leading prose must survive canonicalization')
        self.assertEqual(saved['html'].count('사진 뒤 본문'), 1, 'Trailing prose must survive canonicalization')
        self.assertEqual(saved['html'].count('사진 사이 본문'), max(0, len(rows) - 1), 'Interleaved prose must survive canonicalization')
        self.assertTrue(saved['compatibility']['editable'] and saved['operations']['edit'], 'Server marked own photos must remain editable')
        inspected = self.checked_inspection(counter, rows)
        self.assertTrue(inspected['projectionMatches'])
        self.assertNotEqual(inspected['bodyHash'], hashlib.sha256(payload['html'].encode()).hexdigest(), 'Native canonical block snapshot must not be wire HTML')
        status, _, replay = self.save_request(payload)
        self.assertEqual(status, 200, 'Exact photo save replay failed')
        self.assertEqual(self.parsed(replay)['version'], saved['version'])
        self.assertEqual(self.checked_inspection(counter, rows), inspected, 'Photo save replay must not add receipts/revisions')
        reopened = self.detail()
        self.assertEqual(reopened['version'], saved['version'])
        self.assertEqual(body_photos(reopened['html']), body_photos(saved['html']))
        return reopened, inspected

    def test_photo_save_native_snapshots_order_privacy_and_cleanup(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.assertIn(WP_BASE, ('http://localhost:18080', 'http://127.0.0.1:18080'))
        self.run_id = str(uuid.uuid4())
        self.png = synthetic_png()
        self.mutation_id = str(uuid.uuid4())
        self.fixture, self.proof = None, {}
        try:
            self.fixture = self.fixture_command('create')
            self.assertFalse(self.fixture['nativeEditCap'])
            self.assertFalse(self.fixture['nativeUploadCap'])
            self.cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['cookieValue'], safe='')
            status, _, raw = self.request(WP_BASE, '/wp-admin/admin-post.php?action=weact_cms_session')
            self.assertEqual(status, 200)
            self.nonce = self.parsed(raw)['restNonce']
            doc = self.detail()
            self.assertTrue(doc['operations']['edit'] and doc['compatibility']['editable'])
            rows, uploads = [], []
            for index in range(2):
                self.mutation_id = str(uuid.uuid4())
                status, headers, raw = self.request(BASE, self.upload_path(), data=synthetic_png((20 + index, 100, 80)))
                self.assertEqual(status, 200, 'New owned PNG upload required')
                self.assert_private(headers)
                uploaded = self.parsed(raw)
                self.validate_result(uploaded)
                uploads.append(uploaded)
                rows.append({'identity': uploaded['asset']['image'], 'alt': f'구조 동물 {index + 1} "\' <text> 🐶',
                             'caption': f'구조 소식 {index + 1} &amp; “동행” "\' 🐶 <text>'})
            before = self.checked_inspection(0, [])
            self.assertEqual(before['objects'], 10)
            # Invalid pending/foreign/malformed references must fail before any native body/revision write.
            foreign = self.fixture_command('foreign')['identity']
            wrong = {**rows[0], 'identity': {**rows[0]['identity'], 'sha': 'e' * 64}}
            invalid = [photo_body([dict(identity=foreign, alt='외부 사진', caption='사용하지 않을 사진')]),
                       photo_body([wrong]), photo_body(rows).replace('data-weact-photo="1"', 'data-weact-photo="2"'),
                       photo_body(rows).replace('<figure ', '<figure style="color:red" ', 1),
                       photo_body([{**rows[0], 'caption': '[gallery]'}])]
            for body in invalid:
                self.assertEqual(self.save_request(self.save_input(doc, body))[0], 422, 'Unsafe photo identity/markup must refuse')
                self.assertEqual(self.checked_inspection(0, []), before, 'Rejected photo input must preserve native/pending state')
            for mode in ('expire', 'fence'):
                try:
                    self.assertTrue(self.fixture_command(mode)['changed'])
                    self.assertEqual(self.save_request(self.save_input(doc, photo_body(rows)))[0], 422, 'Expired/fenced pending photo must refuse')
                finally:
                    self.assertTrue(self.fixture_command('restore')['restored'])
                self.assertEqual(self.checked_inspection(0, []), before)
            for mode, expected in [('late-policy-race', 403), ('late-token-race', 401)]:
                evidence = self.fixture_command(mode, save_input=self.save_input(doc, photo_body(rows)))
                self.assertEqual(evidence['hits'], 1, 'Revocation must happen after native owner write')
                self.assertTrue(evidence['crossConnection'])
                safe = {key: evidence[key] for key in ('hits', 'revoked', 'canonicalMatch', 'status', 'unchanged', 'rolledBackRevisionsEvicted', 'createdRevisions')}
                self.assertEqual(evidence['status'], expected, 'Late race classification ' + json.dumps(safe, sort_keys=True))
                self.assertTrue(evidence['unchanged'], 'Late revocation must roll back body/revisions/projection/pending promotion')
                self.assertGreater(evidence['createdRevisions'], 0)
                self.assertTrue(evidence['rolledBackRevisionsEvicted'])
                self.assertEqual(self.checked_inspection(0, []), before)
            first_version = doc['version']
            doc, saved = self.checked_save(doc, rows, 1)
            self.assertTrue(all(state == 'saved' for state in saved['pendingStates'].values()))
            self.assertEqual(saved['inventoryHash'], before['inventoryHash'])
            for row in rows:
                self.binary_check(row['identity'])
                self.assertEqual(self.request(BASE, self.binary_path(row['identity']), authenticated=False)[0], 401, 'Saved private CMS photo must require an online session')
                q = row['identity']
                old = f"/wp-json/weact/v1/cms-media/{self.fixture['post']}/{q['attachment']}/{q['uuid']}/v1/{q['sha']}/detail_960.webp"
                self.assertEqual(self.request(WP_BASE, old, authenticated=False)[0], 404, 'Saving to a draft must not expose the native derivative publicly')
            # Promoted saved references remain viewable without an edit grant.
            try:
                self.assertTrue(self.fixture_command('revoke-edit')['changed'])
                for row in rows:
                    self.binary_check(row['identity'])
            finally:
                self.assertTrue(self.fixture_command('restore')['restored'])
            self.assertEqual(self.checked_inspection(1, rows), saved)
            self.assertEqual(self.save_request(self.save_input(doc, photo_body([wrong]), version=first_version))[0], 409, 'Stale version must reject before malformed photo lookup')
            # Old upload receipts cannot recover an attachment after canonical owner version changes.
            self.assertEqual(self.request(BASE, self.upload_path(mutationId=uploads[0]['mutationId']), data=synthetic_png((20, 100, 80)))[0], 409)
            reversed_rows = list(reversed(rows))
            doc, reordered = self.checked_save(doc, reversed_rows, 2)
            self.assertEqual(reordered['inventoryHash'], before['inventoryHash'])
            kept = reversed_rows[:1]
            doc, removed = self.checked_save(doc, kept, 3)
            self.assertEqual(removed['inventoryHash'], before['inventoryHash'], 'Reorder/remove must retain exact S3 objects')
            self.assertEqual(self.request(BASE, self.binary_path(reversed_rows[1]['identity']))[0], 404, 'Removed saved reference must lose owner access')
            self.binary_check(kept[0]['identity'])
            status, _, raw = self.request(BASE, '/api/cms/items?resource=stories.rescue&page=1&perPage=50')
            self.assertEqual(status, 200)
            real = next((item for item in self.parsed(raw)['items'] if item['sourceId'] != self.fixture['post']), None)
            self.assertIsNotNone(real)
            self.assertFalse(real['operations']['edit'])
            self.assertEqual(self.save_request(self.save_input(real, '<p>절대 저장하지 않을 원문</p>'))[0], 403)
            self.browser_check(counter=3, expected_rows=kept)
            final = self.fixture_command('inspect')
            self.assertEqual(final['objects'], 20, 'Exactly four new owned uploads are expected')
            self.assertEqual(len(final['attachments']), 4)
            self.assertEqual(final['counter'], 7, 'Three API saves, two browser saves and two owned conflict writers may commit')
            self.proof = {'uploads': 4, 'newObjects': 20, 'viewports': 2, 'canonicalSaves': 7, 'browserConflictFailures': 2,
                          'lateCrossConnectionRaces': 2, 'nativeProjectionMatches': True,
                          'originalBodyPreserved': final['originalBodyHash'] == before['bodyHash']}
        finally:
            cleaned = self.fixture_command('cleanup')
            self.assertEqual(cleaned.get('residual'), dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0))
            print('WEACT_NEXT_CMS_PHOTO_SAVE_CLEANUP=' + json.dumps(cleaned['residual'], sort_keys=True))
            self.fixture = None
        print('WEACT_NEXT_CMS_PHOTO_SAVE_PROOF=' + json.dumps({**self.proof, 'residual': cleaned['residual']}, sort_keys=True))

    def browser_check(self, counter, expected_rows):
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
                        self.browser_open(page)
                        region = page.get_by_role('region', name='임시 사진 업로드', exact=True)
                        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/media-upload') as upload:
                            region.locator('input[type=file][aria-label="사진 파일 선택"]').set_input_files({'name': 'photo-save-' + str(width) + '.png', 'mimeType': 'image/png', 'buffer': synthetic_png((width % 255, 100, 80))})
                        self.assertEqual(upload.value.status, 200)
                        result = upload.value.json()
                        region.get_by_text('업로드 완료', exact=True).wait_for()
                        page.wait_for_function('(img)=>img.complete && img.naturalWidth>0', arg=region.locator('img').element_handle())
                        page.locator('.ProseMirror p').last.click()
                        page.keyboard.press('Control+End')
                        # Exact photo-node editor labels are coordinated with the UI owner before execution.
                        region.get_by_role('button', name='본문에 넣기', exact=True).click()
                        node = page.locator('.ProseMirror figure[data-weact-photo="1"]').filter(has=page.locator('img')).last
                        node.wait_for()
                        caption = '브라우저 ' + str(width) + ' &amp; “동행” 🐶 <text>'
                        alt = '브라우저 사진 ' + str(width) + ' "\' <text>'
                        self.browser_edit_photo(page, node, alt, caption)
                        # No save during composition; a failed stale save keeps text/photo identity and dirty buffer.
                        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/save') as save:
                            page.get_by_role('button', name='임시 저장', exact=True).click()
                        self.assertEqual(save.value.status, 200)
                        page.get_by_text('임시 저장했습니다.', exact=True).wait_for()
                        new_row = {'identity': result['asset']['image'], 'alt': alt, 'caption': caption}
                        expected_rows = [*expected_rows, new_row]
                        counter += 1
                        inspection = self.checked_inspection(counter, expected_rows)
                        page.reload()
                        self.browser_open(page)
                        self.assertEqual(self.browser_photos(page), [{'id': row['identity']['attachment'], 'alt': row['alt'], 'caption': row['caption']} for row in expected_rows])
                        # Actual owned writer changes the version while the browser keeps its loaded draft.
                        current = self.detail()
                        counter += 1
                        current, conflict_baseline = self.checked_save(current, expected_rows, counter)
                        node = page.locator('.ProseMirror figure[data-weact-photo="1"]').last
                        node.click()
                        panel = page.locator('aside[aria-label="사진 편집"]')
                        caption_input = panel.get_by_role('textbox', name='사진 설명', exact=True)
                        dirty_caption = '충돌 후 보존할 ' + str(width) + ' 캡션 🐶'
                        caption_input.dispatch_event('compositionstart', {'data': '동'})
                        caption_input.fill(dirty_caption)
                        self.assertFalse(page.get_by_role('button', name='임시 저장', exact=True).is_enabled(), 'Composition must disable save')
                        self.assertFalse(panel.get_by_role('button', name='사진 삭제', exact=True).is_enabled(), 'Composition must disable structural edits')
                        caption_input.dispatch_event('compositionend', {'data': '동행'})
                        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/save') as conflict:
                            page.get_by_role('button', name='임시 저장', exact=True).click()
                        self.assertEqual(conflict.value.status, 409, 'Stale browser photo save must conflict')
                        page.get_by_text('다른 곳에서 수정된 글입니다. 입력은 그대로 유지됩니다. 최신 글을 확인한 뒤 다시 저장해 주세요.', exact=True).wait_for()
                        self.assertEqual(caption_input.input_value(), dirty_caption, 'Failed save must preserve photo text/identity')
                        expected_dirty = [{'id': row['identity']['attachment'], 'alt': row['alt'], 'caption': row['caption']} for row in expected_rows]
                        expected_dirty[-1]['caption'] = dirty_caption
                        self.assertEqual(self.browser_photos(page), expected_dirty)
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        page.get_by_role('button', name='목록으로', exact=True).click()
                        self.assertEqual(caption_input.input_value(), dirty_caption, 'Cancelled dirty navigation must preserve buffer')
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'), 'Photo editor must fit viewport')
                        self.assertEqual(len(errors), 0)
                        self.assertEqual(self.checked_inspection(counter, expected_rows), conflict_baseline, 'Failed browser save must preserve canonical body/pending/revisions/projection')
                    finally:
                        context.close()
            finally:
                browser.close()

    def browser_open(self, page):
        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/items' and dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(response.url).query)).get('q') == self.fixture['title']) as filtered:
            page.get_by_role('textbox', name='제목 검색', exact=True).fill(self.fixture['title'])
        self.assertEqual(filtered.value.status, 200)
        row = page.get_by_role('row').filter(has=page.get_by_text(self.fixture['title'], exact=True))
        row.wait_for()
        self.assertEqual(row.count(), 1)
        row.get_by_role('button', name='수정', exact=True).click()
        page.locator('.ProseMirror').wait_for()

    def browser_edit_photo(self, page, node, alt, caption):
        node.click()
        panel = page.locator('aside[aria-label="사진 편집"]')
        panel.get_by_role('textbox', name='사진 대체 텍스트', exact=True).fill(alt)
        panel.get_by_role('textbox', name='사진 설명', exact=True).fill(caption)

    def browser_photos(self, page):
        return page.locator('.ProseMirror figure[data-weact-photo="1"]').evaluate_all("nodes=>nodes.map(node=>({id:Number(node.dataset.attachment),alt:node.querySelector('img').getAttribute('alt')||'',caption:node.querySelector('figcaption').textContent||''}))")


if __name__ == '__main__':
    unittest.main()
