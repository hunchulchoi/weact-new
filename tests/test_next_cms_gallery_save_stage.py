"""Opt-in CP62 gallery/featured-save proof. Only exact actor-owned fixture rows/new S3 keys are removed.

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
MARKER = 'WEACT_NEXT_CMS_GALLERY_SAVE_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_GALLERY_SAVE_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_GALLERY_SAVE_WP_URL', 'http://localhost:18080')
ENABLED = (BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
           and os.environ.get('WEACT_NEXT_CMS_GALLERY_SAVE_TEST_ALLOW') == '1')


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


def gallery_body(photos):
    if not 2 <= len(photos) <= 20:
        raise ValueError('Gallery requires 2..20 photos')
    return '<p>갤러리 앞 본문</p><div data-weact-gallery="1">' + ''.join(photo_html(row['identity'], row['alt'], row['caption']) for row in photos) + '</div><p>갤러리 뒤 본문</p>'


def gallery_ids(value):
    class GalleryParser(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.stack, self.groups = [], []
        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag == 'div':
                marked = attrs.get('data-weact-gallery') == '1'
                self.stack.append(marked)
                if marked:
                    self.groups.append([])
            elif tag == 'figure' and self.stack and self.stack[-1] and attrs.get('data-weact-photo') == '1':
                self.groups[-1].append(int(attrs['data-attachment']))
        def handle_endtag(self, tag):
            if tag == 'div' and self.stack:
                self.stack.pop()
    parser = GalleryParser()
    parser.feed(value)
    parser.close()
    return parser.groups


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


class GallerySaveFixtureProtocol(unittest.TestCase):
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
class NextCmsGallerySaveStage(unittest.TestCase):
    def fixture_command(self, mode, *, expected=None, save_input=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_GALLERY_SAVE_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_GALLERY_SAVE_MODE=' + mode,
                '-e', 'WEACT_NEXT_CMS_GALLERY_SAVE_RUN=' + self.run_id,
                '-e', 'WEACT_NEXT_CMS_GALLERY_SAVE_PNG=' + base64.b64encode(self.png).decode('ascii'),
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-gallery-save.php";']
        if expected is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_GALLERY_SAVE_EXPECT=' + json.dumps(expected, ensure_ascii=False)]
        if save_input is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_GALLERY_SAVE_INPUT=' + json.dumps(save_input, ensure_ascii=False)]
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


    def checked_inspection(self, counter, rows, galleries, featured):
        expected = {'counter': counter, 'photos': [{'id': row['identity']['attachment'], 'alt': row['alt'], 'caption': row['caption']} for row in rows],
                    'galleries': galleries, 'featured': featured}
        return self.fixture_command('inspect', expected=expected)

    def featured_assert(self, doc, featured):
        self.assertIn('featuredPhoto', doc, 'Source must explicitly project the authorized representative image')
        asset = doc['featuredPhoto']
        if featured is None:
            self.assertIsNone(asset)
        else:
            self.assertEqual(set(asset), {'id', 'alt', 'caption', 'width', 'height', 'thumbnail', 'image'})
            self.assertEqual(asset['id'], featured['attachment'])
            self.assertEqual(asset['image'], featured)
            self.assertEqual(asset['thumbnail'], {**featured, 'sha': asset['thumbnail']['sha'], 'variant': 'card_320'})
            self.assertTrue(asset['width'] > 0 and asset['height'] > 0)

    def checked_save(self, doc, body, counter, rows, galleries, featured, **changes):
        payload = self.save_input(doc, body, **changes)
        status, headers, raw = self.save_request(payload)
        self.assertEqual(status, 200, 'Authorized own gallery/representative save failed')
        self.assert_private(headers)
        saved = self.parsed(raw)
        self.assertNotEqual(saved['version'], doc['version'])
        expected_photos = [{'id': row['identity']['attachment'], 'alt': row['alt'], 'caption': row['caption']} for row in rows]
        self.assertEqual(body_photos(saved['html']), expected_photos, 'Gallery photo order/plain text must survive')
        self.assertEqual(gallery_ids(saved['html']), galleries, 'Gallery grouping/order must survive')
        self.assertTrue(saved['compatibility']['editable'] and saved['operations']['edit'])
        self.featured_assert(saved, featured)
        inspected = self.checked_inspection(counter, rows, galleries, featured['attachment'] if featured else 0)
        self.assertTrue(inspected['projectionMatches'] and inspected['legacyUnchanged'])
        if rows:
            self.assertNotEqual(inspected['bodyHash'], hashlib.sha256(body.encode()).hexdigest())
        status, _, replay = self.save_request(payload)
        self.assertEqual(status, 200, 'Exact gallery save replay failed')
        self.assertEqual(self.parsed(replay)['version'], saved['version'])
        self.assertEqual(self.checked_inspection(counter, rows, galleries, featured['attachment'] if featured else 0), inspected, 'Replay must not add revision/thumbnail/receipt changes')
        reopened = self.detail()
        self.assertEqual(reopened['version'], saved['version'])
        self.assertEqual(body_photos(reopened['html']), expected_photos)
        self.assertEqual(gallery_ids(reopened['html']), galleries)
        self.featured_assert(reopened, featured)
        return reopened, inspected

    def test_gallery_featured_atomic_storage_privacy_and_cleanup(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.assertIn(WP_BASE, ('http://localhost:18080', 'http://127.0.0.1:18080'))
        self.run_id = str(uuid.uuid4())
        self.png, self.mutation_id = synthetic_png(), str(uuid.uuid4())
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
            self.featured_assert(doc, None)
            # The second owned native legacy gallery cannot be silently flattened by this editor.
            status, _, raw = self.request(BASE, '/api/cms/detail?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': 'wp:' + str(self.fixture['legacy'])}))
            self.assertEqual(status, 200)
            legacy = self.parsed(raw)
            self.assertFalse(legacy['compatibility']['editable'])
            self.assertEqual(self.save_request(self.save_input(legacy, '<p>저장하지 않을 변경</p>'))[0], 422)
            self.mutation_id = str(uuid.uuid4())
            status, headers, raw = self.request(BASE, self.upload_path(), data=synthetic_png((31, 90, 70)))
            self.assertEqual(status, 200)
            self.assert_private(headers)
            uploaded_b = self.parsed(raw)
            self.validate_result(uploaded_b)
            row_b = {'identity': uploaded_b['asset']['image'], 'alt': '갤러리 B "\' <text> </figure> </div> 🐶',
                     'caption': '순서 B &amp; “동행” "\' <text> 🐶'}
            initial = self.checked_inspection(0, [], [], 0)
            self.assertEqual(initial['objects'], 5)
            first_version = doc['version']
            foreign = self.fixture_command('foreign')['identity']
            wrong_b = {**row_b['identity'], 'sha': 'e' * 64}
            for featured_invalid in (foreign, wrong_b):
                self.assertEqual(self.save_request(self.save_input(doc, '<p>대표 사진만 저장할 본문</p>', featuredMedia=featured_invalid))[0], 422)
                self.assertEqual(self.checked_inspection(0, [], [], 0), initial)
            for mode in ('expire', 'fence'):
                try:
                    self.assertTrue(self.fixture_command(mode)['changed'])
                    self.assertEqual(self.save_request(self.save_input(doc, '<p>대표 사진만 저장할 본문</p>', featuredMedia=row_b['identity']))[0], 422)
                finally:
                    self.assertTrue(self.fixture_command('restore')['restored'])
                self.assertEqual(self.checked_inspection(0, [], [], 0), initial)
            featured = row_b['identity']
            doc, featured_only = self.checked_save(doc, '<p>대표 사진을 보존할 본문입니다.</p>', 1, [], [], featured, featuredMedia=featured)
            self.assertEqual(featured_only['pendingStates'][str(featured['attachment'])], 'saved')
            self.binary_check(featured)
            # A is uploaded only after the representative save, with the current owner version.
            self.mutation_id = str(uuid.uuid4())
            status, headers, raw = self.request(BASE, self.upload_path(version=doc['version']), data=synthetic_png((30, 90, 70)))
            self.assertEqual(status, 200)
            self.assert_private(headers)
            uploaded_a = self.parsed(raw)
            self.validate_result(uploaded_a)
            row_a = {'identity': uploaded_a['asset']['image'], 'alt': '갤러리 A "\' <text> </figure> </div> 🐶',
                     'caption': '순서 A &amp; “동행” "\' <text> 🐶'}
            rows = [row_a, row_b]
            before = self.checked_inspection(1, [], [], featured['attachment'])
            self.assertEqual(before['objects'], 10)
            self.assertEqual(before['pendingStates'][str(row_a['identity']['attachment'])], 'pending')
            wrong = {**row_a['identity'], 'sha': 'e' * 64}
            invalid = [self.save_input(doc, gallery_body(rows), featuredMedia=foreign),
                       self.save_input(doc, gallery_body(rows), featuredMedia=wrong),
                       self.save_input(doc, gallery_body([{**rows[0], 'identity': foreign}, rows[1]])),
                       self.save_input(doc, gallery_body([{**rows[0], 'identity': wrong}, rows[1]])),
                       self.save_input(doc, gallery_body(rows).replace('data-weact-gallery="1"', 'data-weact-gallery="2"')),
                       self.save_input(doc, gallery_body(rows).replace('<div ', '<div style="color:red" ', 1)),
                       self.save_input(doc, '<div data-weact-gallery="1">' + photo_html(rows[0]['identity'], rows[0]['alt'], rows[0]['caption']) + '</div>'),
                       self.save_input(doc, '<div data-weact-gallery="1">' + ''.join(photo_html(rows[0]['identity'], rows[0]['alt'], rows[0]['caption']) for _ in range(21)) + '</div>')]
            for payload in invalid:
                self.assertEqual(self.save_request(payload)[0], 422, 'Unsafe gallery/representative input must refuse')
                self.assertEqual(self.checked_inspection(1, [], [], featured['attachment']), before)
            for mode in ('expire', 'fence'):
                try:
                    self.assertTrue(self.fixture_command(mode)['changed'])
                    for body, selected in [('<p>대표 사진만 저장할 본문</p>', row_a['identity']), (gallery_body(rows), None)]:
                        changes = {'featuredMedia': selected} if selected is not None else {}
                        self.assertEqual(self.save_request(self.save_input(doc, body, **changes))[0], 422)
                finally:
                    self.assertTrue(self.fixture_command('restore')['restored'])
                self.assertEqual(self.checked_inspection(1, [], [], featured['attachment']), before)
            for mode, expected in [('late-policy-race', 403), ('late-token-race', 401)]:
                evidence = self.fixture_command(mode, save_input=self.save_input(doc, gallery_body(rows), featuredMedia=row_a['identity']))
                safe = {key: evidence[key] for key in ('hits', 'revoked', 'canonicalMatch', 'thumbnailMatch', 'pendingCacheRestored', 'thumbnailCacheRestored', 'status', 'unchanged', 'rolledBackRevisionsEvicted', 'createdRevisions')}
                self.assertEqual(evidence['status'], expected, 'Late gallery race classification ' + json.dumps(safe, sort_keys=True))
                self.assertEqual(evidence['hits'], 1)
                self.assertTrue(evidence['crossConnection'] and evidence['revoked'] and evidence['canonicalMatch'] and evidence['thumbnailMatch'])
                self.assertTrue(evidence['unchanged'] and evidence['rolledBackRevisionsEvicted'] and evidence['pendingCacheRestored'] and evidence['thumbnailCacheRestored'])
                self.assertGreater(evidence['createdRevisions'], 0)
                self.assertEqual(self.checked_inspection(1, [], [], featured['attachment']), before)
            group = [[row['identity']['attachment'] for row in rows]]
            doc, saved = self.checked_save(doc, gallery_body(rows), 2, rows, group, featured)
            self.assertTrue(all(state == 'saved' for state in saved['pendingStates'].values()))
            self.assertEqual(saved['inventoryHash'], before['inventoryHash'])
            reversed_rows = list(reversed(rows))
            # Absent featuredMedia must preserve current native thumbnail, including on replay.
            doc, reordered = self.checked_save(doc, gallery_body(reversed_rows), 3, reversed_rows, [list(reversed(group[0]))], featured)
            self.assertEqual(reordered['inventoryHash'], before['inventoryHash'])
            # Body removal does not revoke a currently saved representative reference.
            kept = rows[:1]
            doc, body_removed = self.checked_save(doc, photo_body(kept), 4, kept, [], featured)
            self.binary_check(featured)
            self.assertEqual(body_removed['inventoryHash'], before['inventoryHash'])
            try:
                self.assertTrue(self.fixture_command('revoke-edit')['changed'])
                self.binary_check(featured)
            finally:
                self.assertTrue(self.fixture_command('restore')['restored'])
            self.assertEqual(self.checked_inspection(4, kept, [], featured['attachment']), body_removed)
            # Explicit null clears the thumbnail; no body/thumbnail reference remains for removed B.
            doc, cleared = self.checked_save(doc, photo_body(kept), 5, kept, [], None, featuredMedia=None)
            self.assertEqual(self.request(BASE, self.binary_path(featured))[0], 404)
            self.assertEqual(cleared['inventoryHash'], before['inventoryHash'])
            self.assertEqual(self.save_request(self.save_input(doc, gallery_body(rows), version=first_version, featuredMedia=wrong))[0], 409, 'Stale owner must reject before invalid photo lookup')
            self.binary_check(kept[0]['identity'])
            self.assertEqual(self.request(BASE, self.binary_path(kept[0]['identity']), authenticated=False)[0], 401)
            q = kept[0]['identity']
            old = f"/wp-json/weact/v1/cms-media/{self.fixture['post']}/{q['attachment']}/{q['uuid']}/v1/{q['sha']}/detail_960.webp"
            self.assertEqual(self.request(WP_BASE, old, authenticated=False)[0], 404)
            status, _, raw = self.request(BASE, '/api/cms/items?resource=stories.rescue&page=1&perPage=50')
            self.assertEqual(status, 200)
            real = next((item for item in self.parsed(raw)['items'] if item['sourceId'] not in (self.fixture['post'], self.fixture['legacy'])), None)
            self.assertIsNotNone(real)
            self.assertFalse(real['operations']['edit'])
            self.assertEqual(self.save_request(self.save_input(real, '<p>저장하지 않을 고객 본문</p>', featuredMedia={**q, 'id': real['id'], 'resource': real['resource']}))[0], 403)
            self.browser_check(counter=5, existing=kept[0])
            final = self.fixture_command('inspect')
            self.assertEqual(final['objects'], 15)
            self.assertEqual(len(final['attachments']), 3)
            self.assertEqual(final['counter'], 7)
            self.assertTrue(final['legacyUnchanged'])
            self.proof = {'uploads': 3, 'newObjects': 15, 'viewports': 2, 'canonicalSaves': 7, 'lateCrossConnectionRaces': 2,
                          'galleryOrderTextPreserved': True, 'featuredPreserveClearAccess': True,
                          'nativeProjectionMatches': True, 'legacyProtectedUnchanged': True,
                          'originalBodyPreserved': final['originalBodyHash'] == initial['bodyHash']}
        finally:
            cleaned = self.fixture_command('cleanup')
            self.assertEqual(cleaned.get('residual'), dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0))
            print('WEACT_NEXT_CMS_GALLERY_SAVE_CLEANUP=' + json.dumps(cleaned['residual'], sort_keys=True))
            self.fixture = None
        print('WEACT_NEXT_CMS_GALLERY_SAVE_PROOF=' + json.dumps({**self.proof, 'residual': cleaned['residual']}, sort_keys=True))

    def browser_check(self, counter, existing):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            contexts = []
            try:
                def opened(width):
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    contexts.append(context)
                    context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                    page = context.new_page()
                    self.assertEqual(page.goto(BASE + '/admin').status, 200)
                    self.browser_open(page)
                    return page
                # 375: one new upload becomes both a body photo and representative, with no extra native capability.
                page = opened(375)
                errors = []
                page.on('pageerror', lambda _: errors.append(True))
                pending = page.get_by_role('region', name='임시 사진 업로드', exact=True)
                with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/media-upload') as upload:
                    pending.locator('input[type=file][aria-label="사진 파일 선택"]').set_input_files({'name': 'gallery-save-375.png', 'mimeType': 'image/png', 'buffer': synthetic_png((75, 90, 70))})
                self.assertEqual(upload.value.status, 200)
                result = upload.value.json()
                pending.get_by_text('업로드 완료', exact=True).wait_for()
                self.decoded(page, pending.locator('img'))
                self.assertFalse(pending.get_by_role('button', name='선택한 사진을 갤러리로 넣기', exact=True).is_enabled(), 'One pending photo is not a gallery')
                pending.get_by_role('button', name='대표 사진으로 선택', exact=True).click()
                self.decoded(page, page.get_by_role('region', name='대표 사진', exact=True).locator('img'))
                page.locator('.ProseMirror p').last.click()
                page.keyboard.press('Control+End')
                pending.get_by_role('button', name='본문에 넣기', exact=True).click()
                row_c = {'identity': result['asset']['image'], 'alt': '브라우저 C "\' <text> </figure> </div> 🐶',
                         'caption': '브라우저 C &amp; “동행” <text> 🐶'}
                node = page.locator('.ProseMirror figure[data-weact-photo="1"]').last
                self.browser_edit_photo(page, node, row_c['alt'], row_c['caption'])
                rows = [existing, row_c]
                self.browser_save(page)
                counter += 1
                self.checked_inspection(counter, rows, [], row_c['identity']['attachment'])
                self.featured_assert(self.detail(), row_c['identity'])
                page.reload()
                self.browser_open(page)
                self.assertEqual(self.browser_photos(page), self.expected_photos(rows))
                self.decoded(page, page.get_by_role('region', name='대표 사진', exact=True).locator('img'))
                self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                self.assertEqual(errors, [])
                # 1440: actual saved-reference library is the only source for both selected gallery children.
                page = opened(1440)
                errors = []
                page.on('pageerror', lambda _: errors.append(True))
                with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/media-library') as library_response:
                    page.get_by_role('button', name='사진 목록', exact=True).click()
                self.assertEqual(library_response.value.status, 200)
                library_items = library_response.value.json()['items']
                self.assertEqual({item['id'] for item in library_items}, {row['identity']['attachment'] for row in rows})
                selected_rows = [next(row for row in rows if row['identity']['attachment'] == item['id']) for item in library_items]
                library = page.get_by_role('region', name='저장된 사진', exact=True)
                library.locator('li').first.wait_for()
                self.assertEqual(library.locator('li').count(), 2, 'Removed B must not remain in the current saved-reference library')
                # Replace the two standalone atoms using native controls. Saved reference metadata stays authoritative until save.
                for row in reversed(rows):
                    node = page.locator('.ProseMirror figure[data-weact-photo="1"][data-attachment="' + str(row['identity']['attachment']) + '"]')
                    node.click()
                    page.locator('aside[aria-label="사진 편집"]').get_by_role('button', name='사진 삭제', exact=True).click()
                self.assertEqual(page.locator('.ProseMirror figure[data-weact-photo="1"]').count(), 0)
                for row in rows:
                    choice = library.locator('li[data-media-attachment="' + str(row['identity']['attachment']) + '"]')
                    self.decoded(page, choice.locator('img'))
                    choice.get_by_role('checkbox').check()
                page.locator('.ProseMirror p').last.click()
                page.keyboard.press('Control+End')
                library.get_by_role('button', name='선택한 사진을 갤러리로 넣기', exact=True).click()
                group = page.locator('.ProseMirror div[data-weact-gallery="1"]')
                group.wait_for()
                self.assertEqual(group.locator(':scope > figure[data-weact-photo="1"]').count(), 2)
                for row in rows:
                    self.browser_edit_photo(page, group.locator('figure[data-attachment="' + str(row['identity']['attachment']) + '"]'), row['alt'], row['caption'])
                # Moving a gallery child preserves the group; deleting one unwraps the remaining single atom.
                group.locator('figure[data-attachment="' + str(selected_rows[-1]['identity']['attachment']) + '"]').click()
                page.locator('aside[aria-label="사진 편집"]').get_by_role('button', name='사진 위로', exact=True).click()
                self.assertEqual(self.browser_photos(page), self.expected_photos(list(reversed(selected_rows))))
                group.locator('figure[data-attachment="' + str(existing['identity']['attachment']) + '"]').click()
                page.locator('aside[aria-label="사진 편집"]').get_by_role('button', name='사진 삭제', exact=True).click()
                self.assertEqual(page.locator('.ProseMirror div[data-weact-gallery="1"]').count(), 0)
                self.assertEqual(self.browser_photos(page), self.expected_photos([row_c]))
                page.locator('.ProseMirror figure[data-weact-photo="1"]').click()
                page.locator('aside[aria-label="사진 편집"]').get_by_role('button', name='사진 삭제', exact=True).click()
                page.locator('.ProseMirror p').last.click()
                page.keyboard.press('Control+End')
                library.get_by_role('button', name='선택한 사진을 갤러리로 넣기', exact=True).click()
                group.wait_for()
                for row in rows:
                    self.browser_edit_photo(page, group.locator('figure[data-attachment="' + str(row['identity']['attachment']) + '"]'), row['alt'], row['caption'])
                group.locator('figure[data-attachment="' + str(selected_rows[-1]['identity']['attachment']) + '"]').click()
                page.locator('aside[aria-label="사진 편집"]').get_by_role('button', name='사진 위로', exact=True).click()
                featured_region = page.get_by_role('region', name='대표 사진', exact=True)
                featured_region.get_by_role('button', name='대표 사진 해제', exact=True).click()
                featured_region.get_by_text('선택한 대표 사진이 없습니다.', exact=True).wait_for()
                library.locator('li[data-media-attachment="' + str(existing['identity']['attachment']) + '"]').get_by_role('button', name='대표 사진으로 선택', exact=True).click()
                self.decoded(page, featured_region.locator('img'))
                self.browser_save(page)
                counter += 1
                reversed_rows = list(reversed(selected_rows))
                gallery = [[row['identity']['attachment'] for row in reversed_rows]]
                final = self.checked_inspection(counter, reversed_rows, gallery, existing['identity']['attachment'])
                self.featured_assert(self.detail(), existing['identity'])
                page.reload()
                self.browser_open(page)
                self.assertEqual(self.browser_photos(page), self.expected_photos(reversed_rows))
                self.assertEqual(page.locator('.ProseMirror div[data-weact-gallery="1"]').count(), 1)
                self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                self.assertEqual(errors, [])
                # 375 again opens the same saved gallery, proving its actual mobile layout without another upload/save.
                page = opened(375)
                group = page.locator('.ProseMirror div[data-weact-gallery="1"]')
                group.wait_for()
                self.assertEqual(self.browser_photos(page), self.expected_photos(reversed_rows))
                for image in group.locator('img').all():
                    self.decoded(page, image)
                self.decoded(page, page.get_by_role('region', name='대표 사진', exact=True).locator('img'))
                self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'), 'Saved gallery must fit mobile viewport')
                self.assertEqual(self.checked_inspection(counter, reversed_rows, gallery, existing['identity']['attachment']), final)
            finally:
                for context in contexts:
                    context.close()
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

    def browser_save(self, page):
        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/save') as save:
            page.get_by_role('button', name='임시 저장', exact=True).click()
        self.assertEqual(save.value.status, 200, 'Browser gallery/representative save failed')
        page.get_by_text('임시 저장했습니다.', exact=True).wait_for()

    def browser_edit_photo(self, page, node, alt, caption):
        node.click()
        panel = page.locator('aside[aria-label="사진 편집"]')
        panel.get_by_role('textbox', name='사진 대체 텍스트', exact=True).fill(alt)
        panel.get_by_role('textbox', name='사진 설명', exact=True).fill(caption)

    def decoded(self, page, image):
        image.wait_for()
        page.wait_for_function('(img)=>img.complete && img.naturalWidth>0', arg=image.element_handle())
        raw = image.get_attribute('src') or ''
        self.assertTrue(raw.startswith('/api/cms/media?'), 'Only the private same-origin gateway may render')
        self.assertNotIn('_wpnonce', raw)
        self.assertEqual(len(urllib.parse.parse_qsl(urllib.parse.urlsplit(raw).query)), 7)

    @staticmethod
    def expected_photos(rows):
        return [{'id': row['identity']['attachment'], 'alt': row['alt'], 'caption': row['caption']} for row in rows]

    def browser_photos(self, page):
        return page.locator('.ProseMirror figure[data-weact-photo="1"]').evaluate_all("nodes=>nodes.map(node=>({id:Number(node.dataset.attachment),alt:node.querySelector('img').getAttribute('alt')||'',caption:node.querySelector('figcaption').textContent||''}))")



class GalleryWireProtocol(unittest.TestCase):
    def test_gallery_preserves_plain_text_and_exact_order(self):
        rows = []
        for attachment in (34, 35):
            identity = {'resource': 'stories.rescue', 'id': 'wp:12', 'attachment': attachment,
                        'uuid': str(uuid.uuid4()), 'version': 1, 'sha': 'a' * 64, 'variant': 'detail_960'}
            rows.append(dict(identity=identity, alt='사진 \"\' <text> </figure> </div> 🐶', caption='동행 &amp; <text> 🐶'))
        value = gallery_body(rows)
        self.assertEqual(body_photos(value), [{'id': row['identity']['attachment'], 'alt': row['alt'], 'caption': row['caption']} for row in rows])
        self.assertEqual(value.count('data-weact-gallery="1"'), 1)
        self.assertEqual(gallery_ids(value), [[34, 35]])
        self.assertEqual(gallery_ids(gallery_body(list(reversed(rows)))), [[35, 34]])
        self.assertEqual(gallery_ids(photo_body(rows)), [])

    def test_gallery_wire_bounds_reject_before_transport(self):
        identity = {'resource': 'stories.rescue', 'id': 'wp:12', 'attachment': 34,
                    'uuid': str(uuid.uuid4()), 'version': 1, 'sha': 'a' * 64, 'variant': 'detail_960'}
        row = dict(identity=identity, alt='사진', caption='설명')
        for size in (0, 1, 21):
            with self.assertRaisesRegex(ValueError, '^Gallery requires 2..20 photos$'):
                gallery_body([row] * size)
        self.assertEqual(len(gallery_ids(gallery_body([row] * 20))[0]), 20)


if __name__ == '__main__':
    unittest.main()
