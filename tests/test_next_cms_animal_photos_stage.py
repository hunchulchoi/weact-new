"""CP83 exact-owned opt-in HTTP/UI reads of existing customer photos only."""
import hashlib
import json
import math
import os
import pathlib
import re
import struct
import subprocess
import tempfile
import time
import unittest
import uuid
from email.message import Message
from urllib.parse import unquote, urlencode
from tests import test_next_cms_logout_stage as logout_fixture
from tests import test_next_cms_animal_history_stage as history_fixture
from tests.next_cms_http_helpers import HttpClient, encode_cookie, private_headers, safe_json

ROOT = pathlib.Path(__file__).resolve().parents[1]
BASE = os.environ.get('WEACT_NEXT_CMS_ANIMAL_PHOTOS_TEST_URL')
ENABLED = BASE == 'http://127.0.0.1:18082' and all(os.environ.get(k) == '1' for k in (
    'WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_CMS_ANIMAL_PHOTOS_TEST_ALLOW', 'WEACT_NEXT_CMS_LOGOUT_TEST_ALLOW'))
MAX_BYTES = 20 * 1024 * 1024
DOMAINS = history_fixture.DOMAINS
SNAPSHOT_MARKER = 'WEACT_CP83_PHOTO_SNAPSHOT='
UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}')


def photo_value(raw, animal_id, version):
    try:
        value = safe_json(raw)
        if (set(value) != {'id', 'version', 'items'} or value['id'] != animal_id or type(value['version']) is not int
                or value['version'] != version or not isinstance(value['items'], list) or len(value['items']) > 40): raise ValueError()
        seen = set()
        for photo in value['items']:
            if not isinstance(photo, dict) or set(photo) != {'assetId', 'assetVersion', 'alt', 'processingStatus', 'rightsStatus', 'variants'}: raise ValueError()
            if (not isinstance(photo['assetId'], str) or not UUID.fullmatch(photo['assetId']) or photo['assetId'] in seen
                    or type(photo['assetVersion']) is not int or not 1 <= photo['assetVersion'] <= 9007199254740991): raise ValueError()
            seen.add(photo['assetId']);alt = photo['alt']
            if alt is not None and (not isinstance(alt, str) or len(alt) > 500 or len(alt.encode()) > 2000 or re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', alt)): raise ValueError()
            if photo['processingStatus'] not in {'pending', 'processing', 'ready', 'failed', 'quarantined', 'deleted'} or photo['rightsStatus'] not in {'pending', 'authorized', 'self_created', 'rejected'}: raise ValueError()
            if photo['processingStatus'] != 'ready':
                if photo['variants'] is not None: raise ValueError()
                continue
            variants = photo['variants']
            if not isinstance(variants, dict) or set(variants) != {'card_320', 'detail_960'}: raise ValueError()
            for variant, manifest in variants.items():
                if (not isinstance(manifest, dict) or set(manifest) != {'sha', 'width', 'height', 'byteSize'}
                        or not isinstance(manifest['sha'], str) or not re.fullmatch('[a-f0-9]{64}', manifest['sha'])
                        or any(type(manifest[k]) is not int or manifest[k] < 1 for k in ('width', 'height', 'byteSize'))
                        or not 12 <= manifest['byteSize'] <= MAX_BYTES): raise ValueError()
                width, height = manifest['width'], manifest['height']
                if variant == 'card_320':
                    if width > 320 or width != height: raise ValueError()
                elif width > 960 or height > 16384 or width * height > 40000000: raise ValueError()
        return value
    except Exception: raise AssertionError('Animal photo DTO rejected') from None


def binary_value(raw, headers, manifest):
    try:
        private_headers(headers)
        if (not isinstance(raw, bytes) or not 12 <= len(raw) <= MAX_BYTES or len(raw) != manifest['byteSize']
                or headers.get('Content-Length') != str(len(raw)) or not re.fullmatch(r'image/webp(?:\s*;[^\r\n]*)?', headers.get('Content-Type', ''), re.I)
                or hashlib.sha256(raw).hexdigest() != manifest['sha'] or raw[:4] != b'RIFF' or raw[8:12] != b'WEBP'
                or struct.unpack('<I', raw[4:8])[0] != len(raw)-8): raise ValueError()
        at = 12; dimensions = []; canvas = None; chunks = set()
        while at < len(raw):
            if at+8 > len(raw): raise ValueError()
            kind, size = raw[at:at+4], struct.unpack('<I', raw[at+4:at+8])[0]
            end = at+8+size+(size % 2)
            if end > len(raw) or kind in chunks or kind not in {b'VP8 ', b'VP8L', b'VP8X', b'ALPH', b'ICCP', b'EXIF', b'XMP '}: raise ValueError()
            chunks.add(kind); payload = raw[at+8:at+8+size]
            if size % 2 and raw[end-1] != 0: raise ValueError()
            if kind == b'VP8L':
                if len(payload) < 5 or payload[0] != 0x2f: raise ValueError()
                bits = struct.unpack('<I', payload[1:5])[0]
                if bits >> 29: raise ValueError()
                dimensions.append(((bits & 0x3fff)+1, ((bits >> 14) & 0x3fff)+1))
            elif kind == b'VP8 ':
                if len(payload) < 10 or payload[0] & 1 or payload[3:6] != b'\x9d\x01\x2a': raise ValueError()
                dimensions.append((struct.unpack('<H', payload[6:8])[0] & 0x3fff, struct.unpack('<H', payload[8:10])[0] & 0x3fff))
            elif kind == b'VP8X':
                if at != 12 or len(payload) != 10 or payload[0] & 0xc3 or payload[1:4] != b'\x00'*3: raise ValueError()
                canvas = (int.from_bytes(payload[4:7], 'little')+1, int.from_bytes(payload[7:10], 'little')+1)
            at = end
        expected = (manifest['width'], manifest['height'])
        if len(dimensions) != 1 or dimensions[0] != expected or (canvas is not None and canvas != expected): raise ValueError()
        return {'byteSize': len(raw), 'width': expected[0], 'height': expected[1]}
    except Exception: raise AssertionError('Animal photo binary rejected') from None


def write_proof(root, run, stack, *, result='FAIL', elapsed=0, metrics=None, residual=None,
                phase='preflight', cleanup_failed=False):
    try:
        logout_fixture.canonical_uuid(run);logout_fixture.canonical_uuid(stack)
        if result not in {'PASS', 'FAIL'} or type(elapsed) not in (int, float) or not math.isfinite(elapsed) or elapsed < 0 or type(cleanup_failed) is not bool: raise ValueError()
        counts = {'metadataReads', 'binaryReads', 'readyPhotos', 'placeholders', 'browserViewports', 'deniedRequests', 'domainWrites', 'customerWrites'}
        verdicts = {'nativeSessionOwned', 'bothVariantsVerified', 'cmsViewIndependent', 'disabledDenied', 'fixtureReadUnchanged', 'domainUnchanged', 'actualPhotoUi'}
        values = dict(metrics or {})
        for key, value in values.items():
            if key in counts:
                if type(value) is not int or value < 0: raise ValueError()
            elif key in verdicts:
                if type(value) is not bool: raise ValueError()
            else: raise ValueError()
        if values.get('customerWrites', 0) != 0 or values.get('domainWrites', 0) != 0: raise ValueError()
        if residual is not None and (set(residual) != DOMAINS or any(type(v) is not int or v < 0 for v in residual.values())): raise ValueError()
        if phase not in {'preflight', 'setup', 'candidates', 'metadata', 'bytes', 'denials', 'cms-view', 'browser', 'disabled', 'conservation', 'complete'}: raise ValueError()
        if result == 'PASS' and (cleanup_failed or residual != dict.fromkeys(DOMAINS, 0) or values.get('browserViewports') != 2 or any(values.get(k) is not True for k in verdicts)): raise ValueError()
        value = {'checkpoint': 'cp83', 'fixtureRun': run, 'stackRun': stack, 'result': result, 'elapsedSeconds': round(elapsed, 3),
                 'phase': phase, 'scope': 'read-only linked domain photos', 'domainWrites': 0, 'customerWrites': 0, **values}
        if residual is not None: value['residual'] = residual
        if cleanup_failed: value['cleanupFailed'] = True
        path = pathlib.Path(root)/'artifacts/next-cms-cp83-animal-photos-http-proof.json';path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, sort_keys=True, indent=2)+'\n');return path
    except Exception: raise AssertionError('Animal photo proof rejected') from None


def snapshot_value(raw):
    try:
        if not isinstance(raw, str) or len(raw) > 4096: raise ValueError()
        lines = [line[len(SNAPSHOT_MARKER):] for line in raw.splitlines() if line.startswith(SNAPSHOT_MARKER)]
        if len(lines) != 1: raise ValueError()
        value = safe_json(lines[0].encode());counts = {'animals', 'links', 'assets', 'variants', 'events'}
        if set(value) != counts|{'digest'} or any(type(value[k]) is not int or value[k] < 0 for k in counts) or not isinstance(value['digest'], str) or not re.fullmatch('[a-f0-9]{64}', value['digest']): raise ValueError()
        return value
    except Exception: raise AssertionError('Animal photo conservation proof rejected') from None


def image_path(animal_id, version, photo, variant):
    return '/api/cms/animals/' + animal_id + '/photos/' + photo['assetId'] + '?' + urlencode({
        'version': version, 'assetVersion': photo['assetVersion'], 'variant': variant, 'sha': photo['variants'][variant]['sha']})


def capture_route(route, base, animal_id, version, photos, cookies, *, verified, progress=None):
    progress = progress or (lambda step, status=0: None);progress('capture-input')
    if base != 'http://127.0.0.1:18082' or route.request.method != 'GET' or route.request.post_data is not None: raise AssertionError('Animal photo browser request rejected')
    metadata_url = base+'/api/cms/animals/'+animal_id+'/photos?version='+str(version)
    descriptor = None
    for photo in photos:
        if photo['processingStatus'] != 'ready': continue
        for variant in ('card_320', 'detail_960'):
            if route.request.url == base+image_path(animal_id, version, photo, variant): descriptor = (variant, photo['variants'][variant])
    if route.request.url != metadata_url and descriptor is None: raise AssertionError('Animal photo browser request rejected')
    progress('capture-fetch');upstream = route.fetch(max_redirects=0, timeout=75000)
    try:
        progress('capture-status', upstream.status if type(upstream.status) is int and 100 <= upstream.status <= 599 else 0)
        if upstream.status != 200: raise AssertionError('Animal photo browser status rejected')
        progress('capture-body');raw = upstream.body()
        if not isinstance(raw, bytes) or len(raw) > (MAX_BYTES if descriptor else 512*1024): raise AssertionError('Animal photo browser response rejected')
        for cookie in cookies:
            if cookie.encode() in raw or unquote(cookie.split('=', 1)[1]).encode() in raw: raise AssertionError('Animal photo browser credential disclosure')
        if b'restNonce' in raw or b'_wpnonce' in raw: raise AssertionError('Animal photo browser nonce disclosure')
        progress('capture-headers');headers = Message()
        for header in upstream.headers_array: headers[header['name']] = header['value']
        private_headers(headers);progress('capture-validate')
        if descriptor:
            variant, manifest = descriptor;checked = binary_value(raw, headers, manifest);receipt = {'kind': variant, 'byteSize': checked['byteSize']}
        else:
            checked = photo_value(raw, animal_id, version)
            if checked['items'] != photos: raise AssertionError('Animal photo browser metadata changed')
            receipt = {'kind': 'metadata', 'items': len(photos)}
        verified(receipt);progress('capture-fulfill');route.fulfill(response=upstream);progress('capture-done');return receipt
    finally: upstream.dispose()


class AnimalPhotosProtocol(unittest.TestCase):
    def setUp(self):
        self.id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
        bits = (1 - 1) | ((1 - 1) << 14)
        chunk = b'\x2f' + struct.pack('<I', bits)
        body = b'WEBPVP8L' + struct.pack('<I', len(chunk)) + chunk + b'\x00'
        self.raw = b'RIFF' + struct.pack('<I', len(body)) + body
        self.manifest = {'sha': hashlib.sha256(self.raw).hexdigest(), 'width': 1, 'height': 1, 'byteSize': len(self.raw)}
        self.photo = {'assetId': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'assetVersion': 2, 'alt': '구조 사진',
                      'processingStatus': 'ready', 'rightsStatus': 'pending',
                      'variants': {'card_320': dict(self.manifest), 'detail_960': dict(self.manifest)}}
        self.headers = Message()
        for k, v in {'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff',
                     'Content-Type': 'image/webp', 'Content-Length': str(len(self.raw))}.items(): self.headers[k] = v

    def payload(self, items=None, **extra):
        return json.dumps({'id': self.id, 'version': 3, 'items': items if items is not None else [self.photo]} | extra).encode()

    def test_exact_metadata_ready_and_placeholders(self):
        self.assertEqual(photo_value(self.payload(), self.id, 3)['items'][0], self.photo)
        pending = self.photo | {'processingStatus': 'processing', 'variants': None}
        self.assertIsNone(photo_value(self.payload([pending]), self.id, 3)['items'][0]['variants'])
        for raw in (self.payload(actor_ref='private'), self.payload([self.photo | {'object_key': 'private'}]),
                    self.payload([self.photo] * 41), self.payload([self.photo, self.photo]),
                    self.payload([pending | {'variants': self.photo['variants']}]), self.payload(version=True),
                    self.payload([self.photo | {'variants': {'card_320': self.manifest}}]),
                    self.payload([self.photo | {'alt': '\x00private'}])):
            with self.assertRaisesRegex(AssertionError, '^Animal photo DTO rejected$'): photo_value(raw, self.id, 3)

    def test_binary_digest_length_dimensions_headers_and_bound(self):
        self.assertEqual(binary_value(self.raw, self.headers, self.manifest), {'byteSize': len(self.raw), 'width': 1, 'height': 1})
        for raw, manifest in ((self.raw+b'x', self.manifest), (self.raw, self.manifest | {'width': 2}),
                              (self.raw, self.manifest | {'sha': 'a' * 64}), (b'x' * (MAX_BYTES+1), self.manifest)):
            with self.assertRaisesRegex(AssertionError, '^Animal photo binary rejected$'): binary_value(raw, self.headers, manifest)

    def test_proof_early_fail_private_fields_and_cleanup_gate(self):
        import uuid
        run, stack = str(uuid.uuid4()), str(uuid.uuid4())
        with tempfile.TemporaryDirectory() as root:
            value = json.loads(write_proof(root, run, stack, phase='setup').read_text())
            self.assertEqual((value['checkpoint'], value['result'], value['fixtureRun']), ('cp83', 'FAIL', run))
            for args in ({'metrics': {'cookie': 'private'}}, {'metrics': {'binaryReads': True}},
                         {'metrics': {'customerWrites': 1}}, {'metrics': {'domainWrites': 1}},
                         {'phase': 'private URL'}, {'elapsed': float('nan')}, {'result': 'PASS'}):
                with self.assertRaisesRegex(AssertionError, '^Animal photo proof rejected$'): write_proof(root, run, stack, **args)

    def test_snapshot_counts_only(self):
        value = {'animals': 1, 'links': 2, 'assets': 2, 'variants': 4, 'events': 1, 'digest': 'a' * 64}
        self.assertEqual(snapshot_value(SNAPSHOT_MARKER + json.dumps(value)), value)
        for raw in ('', SNAPSHOT_MARKER + json.dumps(value | {'objectKey': 'private'}),
                    SNAPSHOT_MARKER + json.dumps(value | {'assets': True}), (SNAPSHOT_MARKER + json.dumps(value) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Animal photo conservation proof rejected$'): snapshot_value(raw)

    def test_reentrant_real_binary_capture_publishes_receipt_before_fulfill(self):
        from types import SimpleNamespace
        events = []; receipt = {}; self_outer = self
        class Upstream:
            status = 200
            headers_array = [{'name': k, 'value': v} for k, v in self.headers.items()]
            def body(self): events.append('body'); return self_outer.raw
            def dispose(self): events.append('dispose')
        upstream = Upstream()
        class Route:
            request = SimpleNamespace(url='http://127.0.0.1:18082'+image_path(self.id, 3, self.photo, 'card_320'), method='GET', post_data=None)
            def fetch(self, **kwargs):
                self_outer.assertEqual(kwargs, {'max_redirects': 0, 'timeout': 75000});events.append('fetch');return upstream
            def fulfill(self, **kwargs):
                self_outer.assertEqual(kwargs, {'response': upstream})
                self_outer.assertEqual(receipt, {'kind': 'card_320', 'byteSize': len(self_outer.raw)})
                events.append('fulfill')
        capture_route(Route(), 'http://127.0.0.1:18082', self.id, 3, [self.photo], [], verified=receipt.update)
        self.assertEqual(events, ['fetch', 'body', 'fulfill', 'dispose'])

    def test_setup_interruption_still_writes_owned_fail_proof_and_six_zero_cleanup(self):
        import uuid
        from unittest.mock import patch
        run, stack = str(uuid.uuid4()), str(uuid.uuid4());commands = []
        case = AnimalPhotosStage('test_actual_metadata_bytes_and_responsive_gallery')
        def fixture(mode):
            commands.append(mode)
            if mode == 'setup':
                early = json.loads((pathlib.Path(root)/'artifacts/next-cms-cp83-animal-photos-http-proof.json').read_text())
                self.assertEqual(early['fixtureRun'], run)
                raise AssertionError('Synthetic setup interrupted')
            return {'residual': dict.fromkeys(DOMAINS, 0)} if mode == 'cleanup' else {}
        with tempfile.TemporaryDirectory() as root, patch(__name__+'.ROOT', pathlib.Path(root)), \
                patch(__name__+'.BASE', 'http://127.0.0.1:18082'), \
                patch.dict(os.environ, {'WEACT_NEXT_CMS_ANIMAL_PHOTOS_RUN': run, 'WEACT_NEXT_CMS_HTTP_STACK_RUN': stack}), \
                patch.object(logout_fixture, 'logout_preflight', return_value=stack), patch.object(case, 'fixture_command', side_effect=fixture):
            with self.assertRaisesRegex(AssertionError, '^Synthetic setup interrupted$'): case.run_scenario()
            value = json.loads((pathlib.Path(root)/'artifacts/next-cms-cp83-animal-photos-http-proof.json').read_text())
            self.assertEqual((value['result'], value['residual']), ('FAIL', dict.fromkeys(DOMAINS, 0)))
        self.assertEqual(commands, ['setup', 'restore', 'cleanup'])

    def test_complete_candidate_selection_denials_viewports_and_read_conservation(self):
        from unittest.mock import patch
        run, stack = str(uuid.uuid4()), str(uuid.uuid4())
        case = AnimalPhotosStage('test_actual_metadata_bytes_and_responsive_gallery')
        state = {'view': True, 'disabled': False};commands = [];byte_calls = [];browser_calls = []
        first, second = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
        pending = self.photo | {'assetId': 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'processingStatus': 'pending', 'variants': None}
        photos = [self.photo, pending]
        def fixture(mode):
            commands.append(mode)
            if mode == 'setup': return {'sessionCount': 3, 'nativeEditCap': False, 'nativeUploadCap': False, 'readCap': True,
                                         'cookieName': 'wordpress_logged_in_'+'f'*32, 'cookies': ['first', 'second', 'third']}
            if mode == 'deny-view': state['view'] = False
            if mode == 'disable': state['disabled'] = True
            if mode == 'restore': state.update(view=True, disabled=False)
            if mode == 'cleanup': return {'residual': dict.fromkeys(DOMAINS, 0)}
            return {'snapshotHash': repr(state)}
        def request(client, path, expected=200, *, identity=None):
            if path == '/api/cms/animals': return {'items': [{'id': value, 'version': 3} for value in (first, second, self.id)], 'total': 3, 'offset': 0, 'limit': 24, 'hasMore': False}
            if identity and expected == 200:
                items = [] if identity[0] == first else [pending] if identity[0] == second else photos
                return {'id': identity[0], 'version': identity[1], 'items': items}
            return {}
        def binary(client, path, manifest=None, expected=200):
            byte_calls.append((path, expected));return {}
        def browser(cookie, width, index, animal_id, version, given):
            self.assertEqual((index, animal_id, version, given), (2, self.id, 3, photos))
            self.assertFalse(state['view']);self.assertFalse(state['disabled'])
            browser_calls.append(width);return {'metadataReads': 1, 'binaryReads': 2}
        snapshot = {'animals': 3, 'links': 2, 'assets': 2, 'variants': 4, 'events': 1, 'digest': 'a'*64}
        with tempfile.TemporaryDirectory() as root, patch(__name__+'.ROOT', pathlib.Path(root)), patch(__name__+'.BASE', 'http://127.0.0.1:18082'), \
                patch.dict(os.environ, {'WEACT_NEXT_CMS_ANIMAL_PHOTOS_RUN': run, 'WEACT_NEXT_CMS_HTTP_STACK_RUN': stack}), \
                patch.object(logout_fixture, 'logout_preflight', return_value=stack), patch.object(case, 'fixture_command', side_effect=fixture), \
                patch.object(case, 'domain_snapshot', return_value=snapshot) as census, patch.object(case, 'request', side_effect=request), \
                patch.object(case, 'bytes_request', side_effect=binary), patch.object(case, 'browser', side_effect=browser):
            case.run_scenario();value = json.loads((pathlib.Path(root)/'artifacts/next-cms-cp83-animal-photos-http-proof.json').read_text())
            self.assertEqual((value['result'], value['readyPhotos'], value['placeholders'], value['deniedRequests']), ('PASS', 1, 1, 16))
            self.assertEqual((value['domainWrites'], value['customerWrites'], value['residual']), (0, 0, dict.fromkeys(DOMAINS, 0)))
            self.assertNotIn(self.id, json.dumps(value));self.assertNotIn(self.photo['assetId'], json.dumps(value))
            census.assert_called_with();self.assertEqual(census.call_count, 2)
        self.assertEqual(browser_calls, [375, 1440]);self.assertEqual(commands[-2:], ['restore', 'cleanup'])
        self.assertEqual(state, {'view': True, 'disabled': False})
        self.assertIn((image_path(self.id, 3, self.photo|{'assetVersion': 3}, 'card_320'), 409), byte_calls)


@unittest.skipUnless(ENABLED, 'Animal photos HTTP requires root serialized exact-owned opt-ins')
class AnimalPhotosStage(unittest.TestCase):
    def check(self, ok, label):
        if not ok: raise AssertionError('Animal photo proof failed: '+label)

    def fixture_command(self, mode):
        fixture = logout_fixture.NextCmsLogoutStage();fixture.run = self.run
        return fixture.fixture_command(mode)

    def domain_snapshot(self):
        code = '''
global $wpdb;
if(getenv('WEACT_STAGE_TEST_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || wp_get_environment_type()!=='staging' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Owned photo snapshot refused');
$tables=['animals'=>'animals','links'=>'animal_media','assets'=>'media_assets','variants'=>'media_variants','events'=>'animal_state_events'];$counts=[];$digest=hash_init('sha256');
foreach($tables as$name=>$table){$order=$table==='animal_media'?'animal_id,asset_id':'id';$rows=$wpdb->get_results("SELECT * FROM {$wpdb->prefix}weact_{$table} ORDER BY {$order}",ARRAY_A);if(!is_array($rows) || $wpdb->last_error!=='')throw new RuntimeException('Owned photo snapshot refused');$counts[$name]=count($rows);hash_update($digest,serialize([$name,$rows]));unset($rows);}
echo 'WEACT_CP83_PHOTO_SNAPSHOT='.json_encode($counts+['digest'=>hash_final($digest)],JSON_THROW_ON_ERROR)."\\n";
'''
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime', 'run', '--rm', '-T', '--no-deps',
                '--user', '33:33', '-e', 'WEACT_STAGE_TEST_ALLOW=1', 'wpcli', 'wp', 'eval', code]
        try: result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception: raise AssertionError('Animal photo conservation transport failed') from None
        self.check(result.returncode == 0, 'conservation-command');return snapshot_value(result.stdout)

    def guard_raw(self, raw):
        for cookie in self.cookies:
            self.check(cookie.encode() not in raw and unquote(cookie.split('=', 1)[1]).encode() not in raw, 'credential-disclosure')
        self.check(b'restNonce' not in raw and b'_wpnonce' not in raw, 'nonce-disclosure')

    def request(self, client, path, expected=200, *, identity=None):
        status, headers, raw = client.request(path);self.check(status == expected, 'http-status-'+str(status)+'-expected-'+str(expected))
        private_headers(headers);self.guard_raw(raw)
        if identity is not None and expected == 200: return photo_value(raw, *identity)
        value = safe_json(raw)
        if expected != 200: self.check(set(value) == {'error'} and isinstance(value['error'], dict) and set(value['error']) == {'code', 'message'}, 'error-allowlist')
        return value

    def bytes_request(self, client, path, manifest=None, expected=200):
        # Common JSON helper is capped13MiB; photo bytes have their own exact20MiB bound.
        import urllib.error
        import urllib.request
        from tests.next_cms_http_helpers import NoRedirect
        self.check(client.base == 'http://127.0.0.1:18082' and path.startswith('/api/cms/animals/')
                   and not re.search(r'[\x00-\x20\x7f\\]', path), 'binary-target')
        headers = {'Accept': 'image/webp'}
        if client.cookie: headers['Cookie'] = client.cookie
        request = urllib.request.Request(client.base+path, headers=headers, method='GET')
        try:
            try: response = urllib.request.build_opener(NoRedirect()).open(request, timeout=75)
            except urllib.error.HTTPError as error: response = error
            with response:
                status, headers, raw = response.status, response.headers, response.read(MAX_BYTES+1)
        except Exception: raise AssertionError('Animal photo binary transport failed') from None
        self.check(status == expected and len(raw) <= MAX_BYTES, 'binary-http-status-'+str(status)+'-expected-'+str(expected))
        private_headers(headers);self.guard_raw(raw)
        if expected == 200: return binary_value(raw, headers, manifest)
        value = safe_json(raw);self.check(set(value) == {'error'} and isinstance(value['error'], dict) and set(value['error']) == {'code', 'message'}, 'binary-error-allowlist')
        return value

    def browser(self, cookie, width, selected_index, animal_id, version, photos):
        from playwright.sync_api import sync_playwright
        phase = 'launch'; diagnostic = {'capture': 'not-started', 'status': 0, 'failure': 'none'}
        counts = {'metadata': 0, 'card_320': 0, 'detail_960': 0};failed = [False]
        ready = [(index, photo) for index, photo in enumerate(photos) if photo['processingStatus'] == 'ready']
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch()
                try:
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        name, value = cookie.split('=', 1);context.add_cookies([{'name': name, 'value': value, 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page();phase = 'entry';response = page.goto(BASE+'/admin/animals', wait_until='domcontentloaded')
                        self.check(response is not None and response.status == 200, 'browser-entry');page.get_by_role('heading', name='개체관리', exact=True).wait_for()
                        phase = 'detail';page.get_by_role('button', name='상세 보기', exact=False).nth(selected_index).click();page.get_by_role('heading', level=2).wait_for();page.get_by_text(animal_id, exact=True).wait_for()
                        section = page.get_by_role('region', name='개체 사진', exact=True);section.get_by_role('heading', name='사진', exact=True).wait_for()
                        def progress(step, status=0):
                            diagnostic['capture'] = step
                            if step == 'capture-status': diagnostic['status'] = status
                        def verified(receipt): counts[receipt['kind']] += 1
                        def capture(route):
                            try: capture_route(route, BASE, animal_id, version, photos, self.cookies, verified=verified, progress=progress)
                            except Exception as error:
                                failed[0] = True
                                labels = {'Animal photo DTO rejected': 'dto', 'Animal photo binary rejected': 'binary',
                                          'Animal photo browser request rejected': 'request', 'Animal photo browser status rejected': 'status',
                                          'Animal photo browser response rejected': 'body', 'Animal photo browser metadata changed': 'changed',
                                          'Animal photo browser credential disclosure': 'credential', 'Animal photo browser nonce disclosure': 'nonce',
                                          'Owned HTTP privacy contract failed': 'privacy'}
                                diagnostic['failure'] = labels.get(str(error), 'unclassified') if isinstance(error, AssertionError) else 'unclassified'
                                try: route.abort('failed')
                                except Exception: pass
                        page.route(BASE+'/api/cms/animals/'+animal_id+'/photos**', capture)
                        phase = 'metadata';url = BASE+'/api/cms/animals/'+animal_id+'/photos?version='+str(version)
                        with page.expect_response(lambda res: res.url == url and res.request.method == 'GET') as event:
                            section.get_by_role('button', name='사진 불러오기', exact=True).click()
                        self.check(event.value.status == 200 and counts['metadata'] == 1 and not failed[0], 'browser-live-metadata')
                        section.get_by_role('button', name='사진 다시 불러오기', exact=True).wait_for()
                        phase = 'thumbnails';page.wait_for_function("""count=>{const images=[...document.querySelectorAll('.animal-workspace__photo-grid .animal-workspace__photo-open img')];return images.length===count&&images.every(image=>image.complete&&image.naturalWidth>0&&image.naturalHeight>0);} """, arg=len(ready), timeout=120000)
                        self.check(counts['card_320'] == len(ready) and not failed[0] and section.get_by_role('alert').count() == 0, 'browser-live-all-thumbnails')
                        self.check(section.locator('.animal-workspace__photo-placeholder').count() == len(photos)-len(ready), 'browser-placeholders')
                        self.check(section.locator('.animal-workspace__photo-grid').evaluate("element=>getComputedStyle(element).gridTemplateColumns.split(' ').length") == (2 if width == 375 else 4), 'browser-grid-columns')
                        for index, photo in ready:
                            image = section.locator('[data-photo-id="'+photo['assetId']+'"] img')
                            self.check(image.evaluate('image=>({w:image.naturalWidth,h:image.naturalHeight,displayed:image.getBoundingClientRect().width>0&&image.getBoundingClientRect().height>0})') == {'w': photo['variants']['card_320']['width'], 'h': photo['variants']['card_320']['height'], 'displayed': True}, 'browser-thumbnail-dimensions')
                        self.check(page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'browser-photo-overflow')
                        phase = 'dialog';index, photo = ready[0];trigger = section.get_by_role('button', name='사진 '+str(index+1)+' 크게 보기', exact=True)
                        detail_url = BASE+image_path(animal_id, version, photo, 'detail_960')
                        with page.expect_response(lambda res: res.url == detail_url and res.request.method == 'GET') as event: trigger.click()
                        self.check(event.value.status == 200 and counts['detail_960'] == 1 and not failed[0], 'browser-live-detail-bytes')
                        dialog = page.get_by_role('dialog', name='사진 크게 보기', exact=True);dialog.wait_for()
                        page.wait_for_function("""()=>{const image=document.querySelector('dialog .animal-workspace__photo-large');return image&&image.complete&&image.naturalWidth>0;}""", timeout=30000)
                        image = dialog.locator('img');self.check(image.evaluate('image=>[image.naturalWidth,image.naturalHeight]') == [photo['variants']['detail_960']['width'], photo['variants']['detail_960']['height']], 'browser-detail-dimensions')
                        self.check(dialog.evaluate('element=>element.scrollWidth<=element.clientWidth') and page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'), 'browser-dialog-overflow')
                        phase = 'close';dialog.get_by_role('button', name='사진 닫기', exact=True).click();dialog.wait_for(state='hidden')
                        page.wait_for_function('element=>element===document.activeElement', arg=trigger.element_handle())
                        self.check(page.get_by_role('button', name='저장', exact=True).count() == 0 and not failed[0], 'browser-read-only')
                        return {'binaryReads': counts['card_320']+counts['detail_960'], 'metadataReads': counts['metadata']}
                    finally: context.close()
                finally: browser.close()
        except Exception:
            raise AssertionError('Animal photo browser proof failed: '+phase+'; capture='+diagnostic['capture']
                                 +'; status='+str(diagnostic['status'])+'; failure='+diagnostic['failure']) from None

    def run_scenario(self):
        self.run = logout_fixture.canonical_uuid(os.environ.get('WEACT_NEXT_CMS_ANIMAL_PHOTOS_RUN') or str(uuid.uuid4()))
        stack = logout_fixture.canonical_uuid(os.environ.get('WEACT_NEXT_CMS_HTTP_STACK_RUN'))
        self.cookies = [];metrics = {'metadataReads': 0, 'binaryReads': 0};residual = None;result = 'FAIL';phase = 'preflight'
        attempted = False;cleanup_failed = False;started = time.monotonic()
        try:
            logout_fixture.logout_preflight(BASE, stack)
            phase = 'setup';write_proof(ROOT, self.run, stack, elapsed=time.monotonic()-started, phase=phase)
            attempted = True;fixture = self.fixture_command('setup')
            self.check(fixture.get('sessionCount') == 3 and fixture.get('nativeEditCap') is False and fixture.get('nativeUploadCap') is False and fixture.get('readCap') is True, 'fixture-caps-and-sessions')
            values = fixture.get('cookies');self.check(isinstance(values, list) and len(values) == 3 and all(isinstance(v, str) for v in values) and len(set(values)) == 3, 'fixture-three-cookies')
            self.cookies = [encode_cookie(fixture['cookieName'], value) for value in values];metrics['nativeSessionOwned'] = True
            client = HttpClient(BASE, self.cookies[0]);before = self.fixture_command('inspect');domain_before = self.domain_snapshot()
            phase = 'candidates';page = self.request(client, '/api/cms/animals')
            self.check(set(page) == {'items', 'total', 'offset', 'limit', 'hasMore'} and page['offset'] == 0 and page['limit'] == 24 and 0 < len(page['items']) <= 24, 'real-management-page')
            selected = None
            for index, item in enumerate(page['items']):
                self.check(isinstance(item['id'], str) and UUID.fullmatch(item['id']) and type(item['version']) is int and item['version'] > 0, 'real-candidate-identity')
                value = self.request(client, '/api/cms/animals/'+item['id']+'/photos?version='+str(item['version']), identity=(item['id'], item['version']));metrics['metadataReads'] += 1
                ready = [photo for photo in value['items'] if photo['processingStatus'] == 'ready']
                if ready: selected = (index, item, value['items'], ready[0]);break
            self.check(selected is not None, 'no-ready-photo-candidate')
            selected_index, item, photos, photo = selected;animal_id, version = item['id'], item['version']
            metrics.update(readyPhotos=sum(p['processingStatus'] == 'ready' for p in photos), placeholders=sum(p['processingStatus'] != 'ready' for p in photos))
            path = '/api/cms/animals/'+animal_id+'/photos';query = path+'?version='+str(version)
            phase = 'bytes'
            for variant in ('card_320', 'detail_960'):
                self.bytes_request(client, image_path(animal_id, version, photo, variant), photo['variants'][variant]);metrics['binaryReads'] += 1
            metrics['bothVariantsVerified'] = True
            phase = 'denials';self.request(HttpClient(BASE), query, 401)
            self.bytes_request(HttpClient(BASE), image_path(animal_id, version, photo, 'card_320'), expected=401)
            self.request(client, path+'?version='+str(version+1), 409)
            missing = '12345678-1234-4234-8234-123456789abc';self.request(client, '/api/cms/animals/'+missing+'/photos?version=1', 404)
            missing_photo = photo | {'assetId': missing};self.bytes_request(client, image_path(animal_id, version, missing_photo, 'card_320'), expected=404)
            wrong = photo | {'assetVersion': photo['assetVersion']+1};self.bytes_request(client, image_path(animal_id, version, wrong, 'card_320'), expected=409)
            variants = dict(photo['variants']);variants['card_320'] = photo['variants']['card_320'] | {'sha': ('0' if photo['variants']['card_320']['sha'][0] != '0' else '1')+photo['variants']['card_320']['sha'][1:]}
            self.bytes_request(client, image_path(animal_id, version, photo | {'variants': variants}, 'card_320'), expected=409)
            for invalid in (path, path+'?version=01', path+'?version='+str(version)+'&actor=7', path+'?version='+str(version)+'&version='+str(version), '/api/cms/animals/bad/photos?version=1'):
                self.request(client, invalid, 400)
            self.bytes_request(client, image_path(animal_id, version, photo, 'card_320')+'&actor=7', expected=400)
            metrics['deniedRequests'] = 13
            self.check(self.fixture_command('inspect')['snapshotHash'] == before['snapshotHash'], 'read-session-policy-unchanged');metrics['fixtureReadUnchanged'] = True
            phase = 'cms-view';self.fixture_command('deny-view');denied = self.fixture_command('inspect')
            self.request(client, '/api/cms/workspace', 403);self.request(client, query, identity=(animal_id, version));metrics['metadataReads'] += 1;metrics['deniedRequests'] += 1;metrics['cmsViewIndependent'] = True
            phase = 'browser'
            for width in (375, 1440):
                read = self.browser(self.cookies[0], width, selected_index, animal_id, version, photos)
                for key in ('metadataReads', 'binaryReads'): metrics[key] += read[key]
            self.check(self.fixture_command('inspect')['snapshotHash'] == denied['snapshotHash'], 'browser-read-session-policy-unchanged')
            metrics.update(browserViewports=2, actualPhotoUi=True)
            phase = 'disabled';self.fixture_command('disable');disabled = self.fixture_command('inspect')
            self.request(client, query, 401);self.bytes_request(client, image_path(animal_id, version, photo, 'card_320'), expected=401)
            self.check(self.fixture_command('inspect')['snapshotHash'] == disabled['snapshotHash'], 'disabled-read-unchanged');metrics.update(disabledDenied=True, deniedRequests=metrics['deniedRequests']+2)
            phase = 'conservation';self.check(self.domain_snapshot() == domain_before, 'five-domain-tables-conserved')
            metrics.update(domainUnchanged=True, domainWrites=0, customerWrites=0);result = 'PASS';phase = 'complete'
        finally:
            if attempted:
                try: self.fixture_command('restore')
                except Exception: cleanup_failed = True;result = 'FAIL'
                try:
                    residual = self.fixture_command('cleanup')['residual']
                    self.check(set(residual) == DOMAINS and all(type(v) is int and v == 0 for v in residual.values()), 'cleanup-six-zero')
                except Exception: cleanup_failed = True;result = 'FAIL'
            write_proof(ROOT, self.run, stack, result=result, elapsed=time.monotonic()-started, metrics=metrics, residual=residual, phase=phase, cleanup_failed=cleanup_failed)
            if cleanup_failed: raise AssertionError('Animal photo fixture cleanup failed') from None

    def test_actual_metadata_bytes_and_responsive_gallery(self): self.run_scenario()


if __name__ == '__main__': unittest.main()
