"""Opt-in native revision restore proof; private subprocess/HTTP data stays in memory."""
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
from tests.next_cms_http_helpers import encode_cookie, private_headers, safe_json

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_NEXT_CMS_REVISIONS_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_REVISIONS_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_REVISIONS_WP_URL', 'http://localhost:18080')
ENABLED = bool(BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
               and os.environ.get('WEACT_NEXT_CMS_REVISIONS_TEST_ALLOW') == '1'
               and os.environ.get('WEACT_NEXT_CMS_HTTP_TEST_ALLOW') == '1')


def _revision_uuid(value):
    parsed = uuid.UUID(value)
    if parsed.version != 4 or str(parsed) != value:
        raise ValueError()
    return value


def _revision_inspect(kind, name):
    args = ['docker', 'network', 'inspect', name] if kind == 'network' else ['docker', 'inspect', '--type', 'container', name]
    raw = subprocess.check_output(args, stderr=subprocess.DEVNULL, timeout=20)
    rows = json.loads(raw)
    if not isinstance(rows, list) or len(rows) != 1 or not isinstance(rows[0], dict):
        raise ValueError()
    return rows[0]


def assert_owned_http_stack(base, run, inspector=None, *, write_gate='fixture'):
    """Fail before any fixture setup unless exact root-owned CP77 HTTP stack."""
    try:
        if base != 'http://127.0.0.1:18082' or write_gate not in ('fixture', 'disabled'):
            raise ValueError()
        _revision_uuid(run)
        inspect = inspector or _revision_inspect
        names = {kind: 'weact-cp77-http-' + run + '-' + kind for kind in ('network', 'next', 'wordpress', 'nginx')}
        required_labels = {'weact.fixture.owner': 'weact.next-cms.cp77.http-stack', 'weact.fixture.run': run}
        network = inspect('network', names['network'])
        if network.get('Name') != names['network'] or any(network.get('Labels', {}).get(key) != value for key, value in required_labels.items()):
            raise ValueError()
        gates = {
            'next': {'WEACT_CMS_WRITE_SCOPE': write_gate, 'WEACT_CMS_WRITE_ENABLED': '1' if write_gate=='fixture' else '0', 'WEACT_CMS_PROTOTYPE_ENABLED': '0', 'WEACT_CMS_ALLOW_STAGE_HTTP': '1', 'WEACT_CMS_PUBLIC_ORIGIN': base, 'WEACT_API_BASE_URL': 'http://weact-new-nginx-1'},
            'wordpress': {'WEACT_NEXT_CMS_WRITE_SCOPE': write_gate, 'WEACT_NEXT_CMS_BRIDGE_ENABLED': '1', 'WEACT_WORKER_ENABLED': '0', 'WEACT_DATA_SCOPE': 'weact-new', 'WORDPRESS_TABLE_PREFIX': 'weactnew_', 'WP_ENVIRONMENT_TYPE': 'staging'},
            'nginx': {},
        }
        for role in ('next', 'wordpress', 'nginx'):
            row = inspect('container', names[role])
            config = row.get('Config', {})
            if row.get('Name') != '/' + names[role] or row.get('State', {}).get('Running') is not True or any(config.get('Labels', {}).get(key) != value for key, value in required_labels.items()):
                raise ValueError()
            env = {}
            for pair in config.get('Env', []):
                key, value = pair.split('=', 1)
                if key in env:
                    raise ValueError()
                env[key] = value
            if any(env.get(key) != value for key, value in gates[role].items()):
                raise ValueError()
            if role == 'wordpress' and env.get('WORDPRESS_DB_HOST', '').split(':')[0] != 'stage.devfor.link':
                raise ValueError()
            settings = row.get('NetworkSettings', {})
            if set(settings.get('Networks', {})) != {names['network']}:
                raise ValueError()
            bindings = {key: value for key, value in settings.get('Ports', {}).items() if value}
            if bindings != ({'3000/tcp': [{'HostIp': '127.0.0.1', 'HostPort': '18082'}]} if role == 'next' else {}):
                raise ValueError()
        return run
    except Exception:
        raise AssertionError('Owned revision HTTP stack rejected') from None


def write_revision_http_proof(root, fixture_run, stack_run, *, metrics=None, residual=None, result='FAIL', cleanup_failed=False):
    """Only allowlisted verdicts/counts/owned IDs; never serialize fixture payloads."""
    try:
        _revision_uuid(fixture_run); _revision_uuid(stack_run)
        counts = {'browserViewports', 'nativeRestores', 'canonicalSaves', 'createdPosts', 'nativeRevisions', 'uploads', 'newS3Objects', 'lateCrossConnectionRollbacks', 'ownerRevocationFences'}
        verdicts = {'historicalGalleryTableFeaturedRestored', 'publishedStateAndDatesPreserved', 'concurrentReplayNoExtraWrites', 'previewPhotosArePlaceholders', 'revisionTamperAndFencedMediaRefused', 'twoAccountHistoryPreviewFences'}
        if result not in ('PASS', 'FAIL') or type(cleanup_failed) is not bool:
            raise ValueError()
        values = dict(metrics or {})
        for key, value in values.items():
            if key in counts:
                if type(value) is not int or value < 0: raise ValueError()
            elif key in verdicts:
                if type(value) is not bool: raise ValueError()
            else: raise ValueError()
        if residual is not None:
            if set(residual) != {'users', 'posts', 'media', 'projections', 'options', 's3Objects'} or any(type(value) is not int or value < 0 for value in residual.values()):
                raise ValueError()
        proof = {'checkpoint': 'cp79', 'fixtureRun': fixture_run, 'stackRun': stack_run, 'result': result, 'accounts': 2, 'actualBffHttp': True, 'passwordLoginFormVerified': False, 'customerWrites': 0, **values}
        if residual is not None: proof['residual'] = residual
        if cleanup_failed: proof['cleanupFailed'] = True
        path = pathlib.Path(root) / 'artifacts' / 'next-cms-cp79-revisions-http-proof.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(proof, sort_keys=True, indent=2) + '\n')
        return path
    except Exception:
        raise AssertionError('Owned revision HTTP proof rejected') from None


def revision_response_guard(raw, cookies=()):
    if not isinstance(raw, bytes) or len(raw) > 13 * 1024 * 1024:
        raise AssertionError('Owned revision HTTP response exceeds limit')
    for cookie in cookies:
        if not isinstance(cookie, str) or '=' not in cookie:
            raise AssertionError('Owned revision HTTP cookie rejected')
        if cookie.encode() in raw or urllib.parse.unquote(cookie.split('=', 1)[1]).encode() in raw:
            raise AssertionError('Owned revision HTTP credential disclosure')
    if b'restNonce' in raw or b'_wpnonce' in raw:
        raise AssertionError('Owned revision HTTP nonce disclosure')


def synthetic_png():
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    pixels = b''.join(b'\0' + bytes((20, 100, 80)) * 4 for _ in range(4))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 4, 4, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b'')


def fixture_output(raw, run):
    try:
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1 or _revision_uuid(run) != run:
            raise ValueError()
        data = safe_json(lines[0].encode('utf-8'))
        if not isinstance(data, dict) or data.get('run') != run:
            raise ValueError()
        return data
    except Exception:
        raise AssertionError('Owned revision fixture protocol failed') from None


class RevisionProtocol(unittest.TestCase):
    def test_exact_fixture_marker_and_run(self):
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output(MARKER + json.dumps({'run': run, 'count': 0}), run)['count'], 0)

    def test_invalid_or_duplicate_fixture_output_refused(self):
        run = str(uuid.uuid4())
        for raw in ('', MARKER + '{}', MARKER + json.dumps({'run': str(uuid.uuid4())}),
                    (MARKER + json.dumps({'run': run}) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Owned revision fixture protocol failed$'):
                fixture_output(raw, run)



class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@unittest.skipUnless(ENABLED, 'Dedicated revision fixtures require root serialized opt-in')
class NextCmsRevisionsStage(unittest.TestCase):
    def fixture_command(self, mode, payload=None, action=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_REVISIONS_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_REVISIONS_MODE=' + mode, '-e', 'WEACT_NEXT_CMS_REVISIONS_RUN=' + self.run,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-revisions.php";']
        if payload is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_REVISIONS_INPUT=' + json.dumps(payload, ensure_ascii=False)]
        if action is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_REVISIONS_ACTION=' + action]
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned revision fixture transport failed: ' + mode) from None
        self.assertEqual(result.returncode, 0, 'Owned revision fixture operation failed: ' + mode)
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
            raise AssertionError('Owned revision HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            revision_response_guard(raw, self.response_cookies())
            try:
                body = safe_json(raw)
            except Exception:
                raise AssertionError('Owned revision HTTP JSON required') from None
            return response.status, response.headers, body

    def private(self, headers):
        private_headers(headers)

    def response_cookies(self):
        fixture = getattr(self, 'fixture', None)
        if not fixture:
            return ()
        return tuple(encode_cookie(fixture['cookieName'], fixture[key]) for key in ('cookieValue', 'controlCookieValue'))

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
            raise AssertionError('Owned revision HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            revision_response_guard(raw, self.response_cookies())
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

    def history(self, doc=None):
        doc = doc or self.detail()
        status, headers, result = self.request('/api/cms/revisions?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': doc['id']}))
        self.assertEqual(status, 200)
        self.private(headers)
        self.assertEqual(result['version'], doc['version'])
        self.assertTrue(result['canRestore'])
        return result

    def historical(self, revision_id, doc=None):
        doc = doc or self.detail()
        status, headers, result = self.request('/api/cms/revision?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': doc['id'], 'revisionId': revision_id}))
        self.assertEqual(status, 200)
        self.private(headers)
        self.assertEqual((result['contentId'], result['revisionId'], result['version']), (doc['id'], revision_id, doc['version']))
        return result

    def restore_input(self, doc, revision, **changes):
        return {'resource': 'stories.rescue', 'id': doc['id'], 'version': doc['version'], 'revisionId': revision['revisionId'],
                'revisionVersion': revision['revisionVersion'], 'mutationId': str(uuid.uuid4())} | changes

    def main_row(self, inspected):
        return next(row for row in inspected['documents'] if 'wp:' + str(row['id']) == self.doc_id)

    def upload(self, doc):
        query = {'resource': 'stories.rescue', 'id': doc['id'], 'version': doc['version'], 'mutationId': str(uuid.uuid4())}
        status, _, raw = self.raw_request(BASE, '/api/cms/media-upload?' + urllib.parse.urlencode(query), data=synthetic_png(), mime='image/png')
        self.assertEqual(status, 200)
        self.inspect()
        return json.loads(raw)['asset']['image']

    @staticmethod
    def photo(identity, caption):
        src = '/api/cms/media?' + urllib.parse.urlencode(identity)
        return '<figure data-weact-photo="1" data-attachment="' + str(identity['attachment']) + '" data-uuid="' + identity['uuid'] + '" data-version="1" data-sha="' + identity['sha'] + '"><img src="' + html.escape(src, quote=True) + '" alt="과거 사진 검증"/><figcaption>' + html.escape(caption) + '</figcaption></figure>'

    def media_current(self, expected):
        for identity in self.identities:
            for method in ('GET', 'HEAD'):
                status, headers, raw = self.raw_request(BASE, '/api/cms/media?' + urllib.parse.urlencode(identity), method=method)
                self.assertEqual(status, 200 if expected else 404)
                self.assertIn('no-store', headers.get('Cache-Control', '').lower())
                if expected and method == 'GET':
                    self.assertEqual(hashlib.sha256(raw).hexdigest(), identity['sha'])

    def assert_restored(self, doc, historical_row, current_before):
        inspected = self.inspect()
        current = self.main_row(inspected)
        self.assertEqual((current['bodyHash'], current['title'], current['featured']),
                         (historical_row['bodyHash'], historical_row['title'], historical_row['featured']))
        self.assertEqual((current['status'], current['date'], current['dateGmt']),
                         (current_before['status'], current_before['date'], current_before['dateGmt']))
        self.assertEqual(doc['status'], current_before['status'])
        self.media_current(True)
        return inspected

    def test_historical_body_photo_featured_restore_and_owned_cleanup(self):
        stack_run = assert_owned_http_stack(BASE, os.environ.get('WEACT_NEXT_CMS_HTTP_RUN'))
        self.run = str(uuid.uuid4())
        proof = {}
        complete = False
        write_revision_http_proof(ROOT, self.run, stack_run)
        try:
            self.fixture = self.fixture_command('setup')
            self.assertFalse(self.fixture['nativeEditCap'] or self.fixture['nativeUploadCap'])
            self.cookie = encode_cookie(self.fixture['cookieName'], self.fixture['cookieValue'])
            status, _, doc = self.request('/api/cms/create', self.create_input('과거 본문 검증'))
            self.assertEqual(status, 200)
            self.doc_id = doc['id']
            self.inspect()
            self.identities = [self.upload(doc), self.upload(doc)]
            table = '<table data-weact-table="1"><tbody><tr><th colspan="1" rowspan="1"><p>머리글</p></th><th colspan="1" rowspan="1"><p>보존</p></th></tr><tr><td colspan="1" rowspan="1"><p>  표 &amp;amp; 검증 🐶  </p></td><td colspan="1" rowspan="1"><p>본문</p></td></tr></tbody></table>'
            body = '<p>역사적인 본문입니다.</p><div data-weact-gallery="1">' + ''.join(self.photo(identity, '이전 사진 ' + str(n)) for n, identity in enumerate(self.identities)) + '</div>' + table
            doc, saved = self.save(doc, 'draft', html=body, title=self.fixture['titlePrefix'] + '과거 기록', featuredMedia=self.identities[0])
            historical_row = self.main_row(saved)
            revision_id = next(row['id'] for row in historical_row['revisions'] if row['bodyHash'] == historical_row['bodyHash'] and row['featured'] == self.identities[0]['attachment'])
            status, _, other = self.request('/api/cms/create', self.create_input('다른 부모 글'))
            self.assertEqual(status, 200)
            other_row = next(row for row in self.inspect()['documents'] if 'wp:' + str(row['id']) == other['id'])
            other_revision = other_row['revisions'][0]['id']
            doc, removed = self.save(doc, 'draft', html='<p>현재의 사진 없는 본문입니다.</p>', title=self.fixture['titlePrefix'] + '현재 기록', featuredMedia=None)
            current_before = self.main_row(removed)
            inventory_hash = removed['inventoryHash']
            self.media_current(False)
            history = self.history(doc)
            self.assertTrue(any(row['id'] == revision_id and row['restorable'] for row in history['items']))
            revision = self.historical(revision_id, doc)
            self.assertEqual((revision['status'], revision['photoCount'], revision['featuredMediaId'], revision['restorable']), ('draft', 2, self.identities[0]['attachment'], True))
            self.assertIn('사진 (복원 시 다시 연결됩니다)', revision['html'])
            self.assertNotIn('<img', revision['html'])
            self.assertNotIn('_wpnonce', revision['html'])
            self.assertNotIn('/api/cms/media?', revision['html'])
            self.assertIn('<table', revision['html'])
            payload = self.restore_input(doc, revision)
            before = self.inspect()['snapshotHash']
            self.assertEqual(self.request('/api/cms/restore', payload, anonymous=True)[0], 401)
            control_cookie = encode_cookie(self.fixture['cookieName'], self.fixture['controlCookieValue'])
            self.assertEqual(self.request('/api/cms/restore', payload, cookie=control_cookie)[0], 403)
            preview_path = '/api/cms/revision?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': doc['id'], 'revisionId': revision_id})
            self.assertEqual(self.request(preview_path, anonymous=True)[0], 401)
            self.assertEqual(self.request(preview_path, cookie=control_cookie)[0], 403)
            history_path = '/api/cms/revisions?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': doc['id']})
            status, headers, control_history = self.request(history_path, cookie=control_cookie)
            self.assertEqual(status, 200)
            self.private(headers)
            self.assertFalse(control_history['canRestore'])
            self.assertEqual(self.inspect()['snapshotHash'], before)
            for mode, expected in [('deny-edit', 403), ('disable', 401), ('revoke-token', 401)]:
                try:
                    self.fixture_command(mode)
                    self.assertEqual(self.request('/api/cms/restore', payload)[0], expected)
                    self.assertEqual(self.request(preview_path)[0], expected)
                finally:
                    self.fixture_command('restore')
                self.assertEqual(self.inspect()['snapshotHash'], before)
            for mode in ('remove-restore', 'expire-restore', 'wrong-restore'):
                try:
                    self.fixture_command(mode)
                    self.assertEqual(self.request('/api/cms/restore', payload)[0], 403)
                    self.assertEqual(self.request('/api/cms/revision?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': doc['id'], 'revisionId': revision_id}))[0], 403)
                finally:
                    self.fixture_command('restore')
                self.assertEqual(self.inspect()['snapshotHash'], before)
            for wrong_revision in (other_revision, 2147483647):
                self.assertEqual(self.request('/api/cms/revision?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': doc['id'], 'revisionId': wrong_revision}))[0], 404)
                self.assertEqual(self.request('/api/cms/restore', payload | {'revisionId': wrong_revision})[0], 404)
            try:
                self.fixture_command('tamper-revision', {'revisionId': revision_id})
                self.assertEqual(self.request('/api/cms/restore', payload)[0], 409)
            finally:
                self.fixture_command('restore')
            self.assertEqual(self.inspect()['snapshotHash'], before)
            for mode in ('autosave-revision', 'unmanaged-revision', 'protected-revision'):
                try:
                    self.fixture_command(mode, {'revisionId': revision_id})
                    self.assertEqual(self.request('/api/cms/restore', payload)[0], 422)
                    self.assertEqual(self.request('/api/cms/revision?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': doc['id'], 'revisionId': revision_id}))[0], 422)
                finally:
                    self.fixture_command('restore')
                self.assertEqual(self.inspect()['snapshotHash'], before)
            try:
                self.fixture_command('fence-attachment', {'attachment': self.identities[0]['attachment']})
                self.assertEqual(self.request('/api/cms/restore', payload)[0], 422)
            finally:
                self.fixture_command('restore')
            self.assertEqual(self.inspect()['snapshotHash'], before)
            for mode, expected in [('late-policy-race', 403), ('late-token-race', 401), ('late-grant-race', 403)]:
                race = self.fixture_command(mode, payload)
                self.assertEqual((race['status'], race['hits']), (expected, 1))
                self.assertTrue(race['crossConnection'] and race['canonicalMatch'] and race['rolledBackCachesEvicted'] and race['unchanged'])
                self.assertGreater(race['createdNativeRows'], 0)
                self.assertEqual(self.inspect()['snapshotHash'], before)
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                replies = list(pool.map(lambda _: self.request('/api/cms/restore', payload), range(2)))
            self.assertEqual([reply[0] for reply in replies], [200, 200])
            self.assertEqual(replies[0][2]['version'], replies[1][2]['version'])
            doc = replies[0][2]
            restored = self.assert_restored(doc, historical_row, current_before)
            self.assertEqual(self.request('/api/cms/restore', payload)[0], 200)
            self.assertEqual(self.inspect()['snapshotHash'], restored['snapshotHash'])
            self.assertEqual(self.request('/api/cms/restore', payload | {'revisionVersion': 'sha256:' + '0' * 64})[0], 409)
            self.assertEqual(self.request('/api/cms/restore', self.restore_input(doc, revision, version=current_before['version']))[0], 409)
            doc, published = self.save(doc, 'publish')
            published_dates = self.main_row(published)
            doc, _ = self.save(doc, 'save', html='<p>공개 중의 현재 본문입니다.</p>', title=self.fixture['titlePrefix'] + '공개 중 현재', featuredMedia=None)
            fresh_revision = self.historical(revision_id, doc)
            status, _, doc = self.request('/api/cms/restore', self.restore_input(doc, fresh_revision))
            self.assertEqual(status, 200)
            self.assert_restored(doc, historical_row, published_dates)
            doc, _ = self.save(doc, 'unpublish')
            self.browser_restore(revision_id, historical_row)
            final = self.inspect()
            self.assertEqual((final['postCount'], final['attachments'], final['objects']), (2, 2, 10))
            self.assertEqual((self.main_row(final)['counter'], final['revisionCount']), (12, 24))
            self.assertEqual(final['inventoryHash'], inventory_hash)
            proof = {'browserViewports': 2, 'nativeRestores': 4, 'canonicalSaves': 11, 'createdPosts': 2, 'nativeRevisions': 24,
                     'uploads': 2, 'newS3Objects': 10, 'lateCrossConnectionRollbacks': 3,
                     'historicalGalleryTableFeaturedRestored': True, 'publishedStateAndDatesPreserved': True,
                     'concurrentReplayNoExtraWrites': True, 'previewPhotosArePlaceholders': True, 'revisionTamperAndFencedMediaRefused': True,
                     'twoAccountHistoryPreviewFences': True, 'ownerRevocationFences': 3}
            complete = True
        finally:
            residual = None
            try:
                result = self.fixture_command('cleanup')
                residual = result['residual']
                self.assertTrue(residual == dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0), 'Owned revision cleanup residual required')
            except Exception:
                write_revision_http_proof(ROOT, self.run, stack_run, metrics=proof, residual=residual, cleanup_failed=True)
                raise AssertionError('Owned revision cleanup incomplete; preserve stack/state for recovery') from None
            write_revision_http_proof(ROOT, self.run, stack_run, metrics=proof, residual=residual, result='PASS' if complete else 'FAIL')
            print('WEACT_NEXT_CMS_REVISIONS_CLEANUP=' + json.dumps(residual, sort_keys=True))
        print('WEACT_NEXT_CMS_REVISIONS_PROOF=' + json.dumps(proof | {'residual': result['residual']}, sort_keys=True))

    def browser_restore(self, revision_id, historical_row):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    doc, changed = self.save(self.detail(), 'draft', html='<p>복원 전 현재 본문 ' + str(width) + '</p>',
                                             title=self.fixture['titlePrefix'] + '복원 전 ' + str(width), featuredMedia=None)
                    current_before = self.main_row(changed)
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page()
                        self.assertEqual(page.goto(BASE + '/admin').status, 200)
                        self.browser_open(page)
                        editor = page.locator('.ProseMirror')
                        editor.locator('p').first.fill('저장하지 않은 복원 전 입력 ' + str(width))
                        page.get_by_role('button', name='수정 이력', exact=True).click()
                        listing = page.get_by_role('region', name='수정 이력 목록', exact=True)
                        listing.wait_for()
                        row = listing.locator('[data-revision-id="' + str(revision_id) + '"]')
                        self.assertEqual(row.count(), 1)
                        row.get_by_role('button', name=historical_row['title'] + ' 이력 보기', exact=True).click()
                        preview = page.get_by_role('region', name='수정 이력 미리보기', exact=True)
                        preview.wait_for()
                        self.assertEqual(preview.locator('img').count(), 0)
                        self.assertEqual(preview.get_by_text('사진 (복원 시 다시 연결됩니다)', exact=True).count(), 2)
                        self.assertEqual(preview.locator('table').count(), 1)
                        page.get_by_role('button', name='미리보기 닫기', exact=True).click()
                        self.assertIn('저장하지 않은 복원 전 입력 ' + str(width), editor.inner_text())
                        row.get_by_role('button', name=historical_row['title'] + ' 이력 보기', exact=True).click()
                        preview.wait_for()
                        requests = []
                        page.on('request', lambda request: requests.append(True) if '/api/cms/restore' in request.url and request.method == 'POST' else None)
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        page.get_by_role('button', name='이 이력으로 복원', exact=True).click()
                        self.assertEqual(requests, [], 'Cancelled restore makes no write')
                        self.assertIn('저장하지 않은 복원 전 입력 ' + str(width), editor.inner_text())
                        if width == 375:
                            editor.dispatch_event('compositionstart', {'data': '검증'})
                            page.wait_for_function("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='이 이력으로 복원'&&b.disabled)")
                            editor.dispatch_event('compositionend', {'data': '검증'})
                            before_failure = self.inspect()['snapshotHash']
                            try:
                                self.fixture_command('remove-restore')
                                page.once('dialog', lambda dialog: dialog.accept())
                                with page.expect_response(lambda response: '/api/cms/restore' in response.url and response.request.method == 'POST') as failed:
                                    page.get_by_role('button', name='이 이력으로 복원', exact=True).click()
                                self.assertEqual(failed.value.status, 403)
                                listing.get_by_role('alert').wait_for()
                                self.assertIn('저장하지 않은 복원 전 입력 ' + str(width), editor.inner_text())
                                self.assertEqual(self.inspect()['snapshotHash'], before_failure)
                            finally:
                                self.fixture_command('restore')
                        page.once('dialog', lambda dialog: dialog.accept())
                        with page.expect_response(lambda response: '/api/cms/restore' in response.url and response.request.method == 'POST') as event:
                            page.get_by_role('button', name='이 이력으로 복원', exact=True).click()
                        self.assertEqual(event.value.status, 200)
                        page.get_by_text('수정 이력을 복원했습니다.', exact=True).wait_for()
                        current = self.detail()
                        self.assert_restored(current, historical_row, current_before)
                        self.assertEqual(editor.locator('div[data-weact-gallery="1"] > figure').count(), 2)
                        self.assertEqual(editor.locator('table[data-weact-table="1"]').count(), 1)
                        page.wait_for_function("Array.from(document.querySelectorAll('.ProseMirror img')).length===2&&Array.from(document.querySelectorAll('.ProseMirror img')).every(i=>i.complete&&i.naturalWidth>0)")
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                        page.reload()
                        self.browser_open(page)
                        self.assertEqual(editor.locator('div[data-weact-gallery="1"] > figure').count(), 2)
                        self.assertEqual(editor.locator('table[data-weact-table="1"]').count(), 1)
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


if __name__ == '__main__':
    unittest.main()
