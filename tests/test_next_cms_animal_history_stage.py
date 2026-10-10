"""CP82 opt-in read-only history proof with an exact owned native session.

Import fixture modules, never their TestCase names: discovery stays in this file.
No native domain/customer fixtures are created or edited.
"""
import datetime
import json
import math
import os
import pathlib
import re
import subprocess
import tempfile
import time
import unittest
import uuid
from email.message import Message
from urllib.parse import unquote
from tests import test_next_cms_logout_stage as logout_fixture
from tests.next_cms_http_helpers import HttpClient, encode_cookie, private_headers, safe_json

ROOT = pathlib.Path(__file__).resolve().parents[1]
BASE = os.environ.get('WEACT_NEXT_CMS_ANIMAL_HISTORY_TEST_URL')
ENABLED = BASE == 'http://127.0.0.1:18082' and all(os.environ.get(key) == '1' for key in (
    'WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_CMS_ANIMAL_HISTORY_TEST_ALLOW', 'WEACT_NEXT_CMS_LOGOUT_TEST_ALLOW'))
AXES = {'protection': {'in_care', 'deceased'}, 'adoption': {'available', 'adopted'},
        'application': {'open', 'under_review', 'closed'}, 'publication': {'draft', 'published', 'hidden', 'archived'}}
DOMAINS = {'users', 'posts', 'media', 'projections', 'options', 's3Objects'}
SNAPSHOT_MARKER = 'WEACT_CP82_DOMAIN_SNAPSHOT='


def history_value(raw, animal_id, version):
    try:
        value = safe_json(raw)
        if (set(value) != {'id', 'version', 'items'} or value['id'] != animal_id
                or type(value['version']) is not int or value['version'] != version
                or not isinstance(value['items'], list) or len(value['items']) > 50):
            raise ValueError()
        previous = None
        for row in value['items']:
            if not isinstance(row, dict) or set(row) != {'axis', 'from', 'to', 'reason', 'occurredAt'}:
                raise ValueError()
            if (not isinstance(row['axis'], str) or row['axis'] not in AXES
                    or not isinstance(row['from'], str) or row['from'] not in AXES[row['axis']]
                    or not isinstance(row['to'], str) or row['to'] not in AXES[row['axis']]
                    or row['from'] == row['to']):
                raise ValueError()
            reason, stamp = row['reason'], row['occurredAt']
            if (not isinstance(reason, str) or not re.search(r'[^ \t\r\n]', reason) or len(reason) > 500 or len(reason.encode('utf-8')) > 2000
                    or re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', reason)
                    or not isinstance(stamp, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z', stamp)):
                raise ValueError()
            parsed = datetime.datetime.strptime(stamp, '%Y-%m-%dT%H:%M:%S.%fZ')
            if parsed.strftime('%Y-%m-%dT%H:%M:%S.%fZ') != stamp or (previous is not None and stamp > previous):
                raise ValueError()
            previous = stamp
        return value
    except Exception:
        raise AssertionError('Animal history DTO rejected') from None


def write_proof(root, run, stack, *, result='FAIL', elapsed=0, metrics=None, residual=None,
                phase='preflight', cleanup_failed=False):
    try:
        logout_fixture.canonical_uuid(run);logout_fixture.canonical_uuid(stack)
        if (result not in ('PASS', 'FAIL') or type(elapsed) not in (int, float) or not math.isfinite(elapsed)
                or elapsed < 0 or type(cleanup_failed) is not bool):
            raise ValueError()
        counts = {'historyItems', 'historyReads', 'deniedRequests', 'browserViewports', 'domainWrites', 'customerWrites'}
        verdicts = {'domainReadWithoutCmsView', 'disabledDenied', 'domainUnchanged', 'fixtureReadUnchanged',
                    'nativeSessionOwned', 'actualHistoryUi'}
        values = dict(metrics or {})
        for key, value in values.items():
            if key in counts:
                if type(value) is not int or value < 0: raise ValueError()
            elif key in verdicts:
                if type(value) is not bool: raise ValueError()
            else: raise ValueError()
        if values.get('domainWrites', 0) != 0 or values.get('customerWrites', 0) != 0:
            raise ValueError()
        if residual is not None and (set(residual) != DOMAINS or any(type(v) is not int or v < 0 for v in residual.values())):
            raise ValueError()
        if phase not in {'preflight', 'setup', 'history', 'denials', 'cms-view', 'browser', 'disabled', 'conservation', 'complete'}:
            raise ValueError()
        if result == 'PASS' and (cleanup_failed or residual != dict.fromkeys(DOMAINS, 0)
                                or values.get('browserViewports') != 2 or any(values.get(key) is not True for key in verdicts)):
            raise ValueError()
        value = {'checkpoint': 'cp82', 'fixtureRun': run, 'stackRun': stack, 'result': result,
                 'elapsedSeconds': round(elapsed, 3), 'scope': 'read-only domain state history',
                 'domainWrites': 0, 'customerWrites': 0, 'phase': phase, **values}
        if residual is not None: value['residual'] = residual
        if cleanup_failed: value['cleanupFailed'] = True
        path = pathlib.Path(root) / 'artifacts/next-cms-cp82-animal-history-http-proof.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, indent=2, sort_keys=True) + '\n')
        return path
    except Exception:
        raise AssertionError('Animal history proof rejected') from None


def snapshot_value(raw):
    try:
        if not isinstance(raw, str) or len(raw) > 4096: raise ValueError()
        lines = [line[len(SNAPSHOT_MARKER):] for line in raw.splitlines() if line.startswith(SNAPSHOT_MARKER)]
        if len(lines) != 1: raise ValueError()
        value = safe_json(lines[0].encode())
        if (set(value) != {'animals', 'events', 'digest'} or any(type(value[k]) is not int or value[k] < 0 for k in ('animals', 'events'))
                or not isinstance(value['digest'], str) or not re.fullmatch('[a-f0-9]{64}', value['digest'])):
            raise ValueError()
        return value
    except Exception:
        raise AssertionError('Animal history conservation proof rejected') from None


def capture_failure(error):
    allowed = {'Animal history browser request rejected': 'request', 'Animal history browser status rejected': 'status',
               'Animal history browser response rejected': 'body', 'Animal history browser credential disclosure': 'credential',
               'Animal history browser nonce disclosure': 'nonce', 'Owned HTTP privacy contract failed': 'privacy',
               'Animal history DTO rejected': 'dto'}
    return allowed.get(str(error), 'unclassified') if isinstance(error, AssertionError) else 'unclassified'


def capture_history_route(route, base, animal_id, version, cookies, *, progress=None, verified=None):
    progress = progress or (lambda step, status=0: None)
    progress('capture-input')
    path = '/api/cms/animals/' + animal_id + '/history?version=' + str(version)
    if (base != 'http://127.0.0.1:18082' or route.request.url != base + path
            or route.request.method != 'GET' or route.request.post_data is not None):
        raise AssertionError('Animal history browser request rejected')
    progress('capture-fetch'); upstream = route.fetch(max_redirects=0, timeout=75000)
    try:
        progress('capture-status', upstream.status if type(upstream.status) is int and 100 <= upstream.status <= 599 else 0)
        if upstream.status != 200: raise AssertionError('Animal history browser status rejected')
        progress('capture-body'); raw = upstream.body()
        if not isinstance(raw, bytes) or len(raw) > 512 * 1024: raise AssertionError('Animal history browser response rejected')
        progress('capture-credentials')
        for cookie in cookies:
            if cookie.encode() in raw or unquote(cookie.split('=', 1)[1]).encode() in raw:
                raise AssertionError('Animal history browser credential disclosure')
        if b'restNonce' in raw or b'_wpnonce' in raw: raise AssertionError('Animal history browser nonce disclosure')
        progress('capture-headers'); headers = Message()
        for header in upstream.headers_array: headers[header['name']] = header['value']
        private_headers(headers)
        progress('capture-dto'); value = history_value(raw, animal_id, version)
        receipt = {'status': 200, 'items': len(value['items'])}
        # Publish only the validated safe receipt before fulfill/dispose can
        # resume Playwright's response waiter in another synchronous greenlet.
        if verified is not None: verified(receipt)
        progress('capture-fulfill')
        route.fulfill(response=upstream)
        progress('capture-done')
        return receipt
    finally:
        upstream.dispose()


class AnimalHistoryProtocol(unittest.TestCase):
    def setUp(self):
        self.id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
        self.item = {'axis': 'publication', 'from': 'draft', 'to': 'published', 'reason': '상태 변경',
                     'occurredAt': '2026-10-09T13:04:05.123456Z'}

    def payload(self, **changes):
        return json.dumps({'id': self.id, 'version': 3, 'items': [self.item]} | changes).encode()

    def test_exact_history_dto_and_microseconds(self):
        value = history_value(self.payload(), self.id, 3)
        self.assertEqual(value['items'][0], self.item)
        self.assertEqual(history_value(self.payload(items=[]), self.id, 3)['items'], [])
        self.assertEqual(len(history_value(self.payload(items=[self.item] * 50), self.id, 3)['items']), 50)

    def test_reason_requires_non_ascii_blank_character_but_accepts_nbsp(self):
        for reason in ('', ' ', '\t\r\n ', ' \t '):
            with self.subTest(size=len(reason)), self.assertRaisesRegex(AssertionError, '^Animal history DTO rejected$'):
                history_value(self.payload(items=[self.item | {'reason': reason}]), self.id, 3)
        value = history_value(self.payload(items=[self.item | {'reason': '\u00a0'}]), self.id, 3)
        self.assertEqual(value['items'][0]['reason'], '\u00a0')

    def test_history_rejects_private_fields_identity_and_malformed_rows(self):
        invalid = [self.payload(actor_ref='wp:7'), self.payload(id=str(uuid.uuid4())), self.payload(version=True),
                   self.payload(version=4), self.payload(items=[self.item] * 51), self.payload(items=None),
                   self.payload(items=[self.item | {'actor_ref': 'wp:7'}]), self.payload(items=[False]),
                   self.payload(items=[self.item | {'axis': 'adoption_status'}]),
                   self.payload(items=[self.item | {'from': 'invalid'}]),
                   self.payload(items=[self.item | {'to': 'draft'}]),
                   self.payload(items=[self.item | {'reason': 'x' * 501}]),
                   self.payload(items=[self.item | {'reason': '\x00private'}]),
                   self.payload(items=[self.item | {'occurredAt': '2026-02-30T13:04:05.123456Z'}]),
                   self.payload(items=[self.item | {'occurredAt': '2026-10-09T13:04:05Z'}]),
                   self.payload(items=[self.item, self.item | {'occurredAt': '2026-10-10T13:04:05.123456Z'}]),
                   b'{"id":"private","id":"duplicate"}']
        for raw in invalid:
            with self.subTest(size=len(raw)), self.assertRaisesRegex(AssertionError, '^Animal history DTO rejected$'):
                history_value(raw, self.id, 3)

    def test_proof_is_durable_and_only_public_metrics(self):
        run, stack = str(uuid.uuid4()), str(uuid.uuid4())
        with tempfile.TemporaryDirectory() as root:
            path = write_proof(root, run, stack, phase='setup')
            value = json.loads(path.read_text())
            self.assertEqual((value['checkpoint'], value['fixtureRun'], value['result']), ('cp82', run, 'FAIL'))
            for changes in ({'metrics': {'cookie': 'secret'}}, {'metrics': {'historyItems': True}},
                            {'metrics': {'domainWrites': 1}}, {'metrics': {'customerWrites': 1}},
                            {'elapsed': float('nan')}, {'phase': 'private cookie'}, {'cleanup_failed': 'private'},
                            {'residual': dict.fromkeys(DOMAINS, 0) | {'other': 0}},
                            {'run': run.upper()}, {'stack': str(uuid.uuid1())}):
                params = {'run': run, 'stack': stack} | changes
                with self.assertRaisesRegex(AssertionError, '^Animal history proof rejected$'):
                    write_proof(root, **params)

    def test_snapshot_only_accepts_counts_and_digest(self):
        value = {'animals': 7, 'events': 8, 'digest': 'a' * 64}
        self.assertEqual(snapshot_value(SNAPSHOT_MARKER + json.dumps(value)), value)
        for raw in ('', SNAPSHOT_MARKER + '{}', SNAPSHOT_MARKER + json.dumps(value | {'rawSQL': 'private'}),
                    SNAPSHOT_MARKER + json.dumps(value | {'animals': True}),
                    SNAPSHOT_MARKER + json.dumps(value | {'digest': 'private'}),
                    (SNAPSHOT_MARKER + json.dumps(value) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Animal history conservation proof rejected$'):
                snapshot_value(raw)

    def test_live_capture_checks_response_before_unmodified_fulfillment(self):
        from types import SimpleNamespace
        events = []
        raw = self.payload()
        class Upstream:
            status = 200
            headers_array = [{'name': key, 'value': value} for key, value in {
                'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff'}.items()]
            def body(self): events.append('body'); return raw
            def dispose(self): events.append('dispose')
        upstream = Upstream()
        class Route:
            request = SimpleNamespace(url='http://127.0.0.1:18082/api/cms/animals/' + self.id + '/history?version=3', method='GET', post_data=None)
            def fetch(self, **kwargs):
                self_outer.assertEqual(kwargs, {'max_redirects': 0, 'timeout': 75000})
                events.append('fetch'); return upstream
            def fulfill(self, **kwargs):
                self_outer.assertEqual(kwargs, {'response': upstream})
                self_outer.assertIn('body', events); events.append('fulfill')
        self_outer = self
        self.assertEqual(capture_history_route(Route(), 'http://127.0.0.1:18082', self.id, 3, []), {'status': 200, 'items': 1})
        self.assertEqual(events, ['fetch', 'body', 'fulfill', 'dispose'])

    def test_capture_reports_fixed_progress_status_and_safe_failure_labels(self):
        from types import SimpleNamespace
        from unittest.mock import Mock
        upstream = Mock(status=200, headers_array=[{'name': key, 'value': value} for key, value in {
            'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff'}.items()])
        upstream.body.return_value = self.payload()
        route = Mock(request=SimpleNamespace(url='http://127.0.0.1:18082/api/cms/animals/' + self.id + '/history?version=3', method='GET', post_data=None))
        route.fetch.return_value = upstream; progress = []
        capture_history_route(route, 'http://127.0.0.1:18082', self.id, 3, [], progress=lambda step, status=0: progress.append((step, status)))
        self.assertEqual(progress, [('capture-input', 0), ('capture-fetch', 0), ('capture-status', 200),
                                    ('capture-body', 0), ('capture-credentials', 0), ('capture-headers', 0),
                                    ('capture-dto', 0), ('capture-fulfill', 0), ('capture-done', 0)])
        self.assertEqual(capture_failure(AssertionError('Animal history DTO rejected')), 'dto')
        self.assertEqual(capture_failure(AssertionError('private cookie payload')), 'unclassified')
        self.assertEqual(capture_failure(RuntimeError('private upstream body')), 'unclassified')
        upstream.status = 403; progress = []
        with self.assertRaisesRegex(AssertionError, '^Animal history browser status rejected$'):
            capture_history_route(route, 'http://127.0.0.1:18082', self.id, 3, [], progress=lambda step, status=0: progress.append((step, status)))
        self.assertEqual(progress[-1], ('capture-status', 403))

    def test_reentrant_fulfill_observes_verified_result_before_helper_returns(self):
        from types import SimpleNamespace
        events = []; captured = {}; raw = self.payload()
        class Upstream:
            status = 200
            headers_array = [{'name': key, 'value': value} for key, value in {
                'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff'}.items()]
            def body(self): events.append('body'); return raw
            def dispose(self):
                self_outer.assertEqual(captured, {'status': 200, 'items': 1})
                events.append('dispose')
        upstream = Upstream(); self_outer = self
        class Route:
            request = SimpleNamespace(url='http://127.0.0.1:18082/api/cms/animals/' + self.id + '/history?version=3', method='GET', post_data=None)
            def fetch(self, **kwargs): events.append('fetch'); return upstream
            def fulfill(self, **kwargs):
                self_outer.assertEqual(kwargs, {'response': upstream})
                # A real response event can resume the browser assertion while
                # this synchronous route callback is still active.
                self_outer.assertEqual(captured, {'status': 200, 'items': 1})
                events.append('reentrant-response')
        def verified(value):
            self.assertEqual(value, {'status': 200, 'items': 1})
            self.assertIn('body', events);self.assertNotIn('reentrant-response', events)
            captured.update(value);events.append('verified')
        result = capture_history_route(Route(), 'http://127.0.0.1:18082', self.id, 3, [], verified=verified)
        self.assertEqual(result, captured)
        self.assertEqual(events, ['fetch', 'body', 'verified', 'reentrant-response', 'dispose'])

    def test_capture_accepts_maximal_contract_and_rejects_oversized_body(self):
        from types import SimpleNamespace
        from unittest.mock import Mock
        raw = self.payload(items=[self.item | {'reason': '\U0001f43e' * 500}] * 50)
        self.assertGreater(len(raw), 128 * 1024)
        self.assertLess(len(raw), 512 * 1024)
        upstream = Mock(status=200, headers_array=[{'name': key, 'value': value} for key, value in {
            'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff'}.items()])
        upstream.body.return_value = raw
        route = Mock(request=SimpleNamespace(url='http://127.0.0.1:18082/api/cms/animals/' + self.id + '/history?version=3', method='GET', post_data=None))
        route.fetch.return_value = upstream
        self.assertEqual(capture_history_route(route, 'http://127.0.0.1:18082', self.id, 3, []), {'status': 200, 'items': 50})
        route.fulfill.assert_called_once_with(response=upstream)
        route.fulfill.reset_mock();upstream.body.return_value = b'x' * (512 * 1024 + 1)
        with self.assertRaisesRegex(AssertionError, '^Animal history browser response rejected$'):
            capture_history_route(route, 'http://127.0.0.1:18082', self.id, 3, [])
        route.fulfill.assert_not_called()

    def test_capture_rejects_wrong_method_or_private_dto_without_fulfill(self):
        from types import SimpleNamespace
        from unittest.mock import Mock
        url = 'http://127.0.0.1:18082/api/cms/animals/' + self.id + '/history?version=3'
        for request in (SimpleNamespace(url=url, method='POST', post_data='{}'),
                        SimpleNamespace(url=url + '&actor=7', method='GET', post_data=None)):
            route = Mock(request=request)
            with self.assertRaisesRegex(AssertionError, '^Animal history browser request rejected$'):
                capture_history_route(route, 'http://127.0.0.1:18082', self.id, 3, [])
            route.fetch.assert_not_called()
        upstream = Mock(status=200, headers_array=[{'name': key, 'value': value} for key, value in {
            'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff'}.items()])
        upstream.body.return_value = self.payload(actor_ref='wp:7')
        route = Mock(request=SimpleNamespace(url=url, method='GET', post_data=None));route.fetch.return_value = upstream
        with self.assertRaisesRegex(AssertionError, '^Animal history DTO rejected$'):
            capture_history_route(route, 'http://127.0.0.1:18082', self.id, 3, [])
        route.fulfill.assert_not_called();upstream.dispose.assert_called_once_with()

    def test_setup_interruption_persists_fail_proof_and_cleans_exact_fixture(self):
        from unittest.mock import patch
        run, stack = str(uuid.uuid4()), str(uuid.uuid4())
        case = AnimalHistoryStage('test_actual_history_read_and_mobile_desktop_ui')
        commands = []
        def fixture(mode):
            commands.append(mode)
            if mode == 'setup':
                path = pathlib.Path(root) / 'artifacts/next-cms-cp82-animal-history-http-proof.json'
                self.assertEqual(json.loads(path.read_text())['fixtureRun'], run)
                raise AssertionError('Synthetic setup interrupted')
            if mode == 'cleanup': return {'residual': dict.fromkeys(DOMAINS, 0)}
            return {}
        with tempfile.TemporaryDirectory() as root, patch(__name__ + '.ROOT', pathlib.Path(root)), \
                patch(__name__ + '.BASE', 'http://127.0.0.1:18082'), \
                patch.dict(os.environ, {'WEACT_NEXT_CMS_ANIMAL_HISTORY_RUN': run, 'WEACT_NEXT_CMS_HTTP_STACK_RUN': stack}), \
                patch.object(logout_fixture, 'logout_preflight', return_value=stack), \
                patch.object(case, 'fixture_command', side_effect=fixture):
            with self.assertRaisesRegex(AssertionError, '^Synthetic setup interrupted$'): case.run_scenario()
            value = json.loads((pathlib.Path(root) / 'artifacts/next-cms-cp82-animal-history-http-proof.json').read_text())
            self.assertEqual((value['result'], value['residual']), ('FAIL', dict.fromkeys(DOMAINS, 0)))
        self.assertEqual(commands, ['setup', 'restore', 'cleanup'])

    def test_cleanup_failure_always_persists_failed_proof(self):
        from unittest.mock import patch
        run, stack = str(uuid.uuid4()), str(uuid.uuid4())
        case = AnimalHistoryStage('test_actual_history_read_and_mobile_desktop_ui')
        commands = []
        def fixture(mode):
            commands.append(mode)
            raise AssertionError('Synthetic fixture failure')
        with tempfile.TemporaryDirectory() as root, patch(__name__ + '.ROOT', pathlib.Path(root)), \
                patch(__name__ + '.BASE', 'http://127.0.0.1:18082'), \
                patch.dict(os.environ, {'WEACT_NEXT_CMS_ANIMAL_HISTORY_RUN': run, 'WEACT_NEXT_CMS_HTTP_STACK_RUN': stack}), \
                patch.object(logout_fixture, 'logout_preflight', return_value=stack), \
                patch.object(case, 'fixture_command', side_effect=fixture):
            with self.assertRaisesRegex(AssertionError, '^Animal history fixture cleanup failed$'): case.run_scenario()
            value = json.loads((pathlib.Path(root) / 'artifacts/next-cms-cp82-animal-history-http-proof.json').read_text())
            self.assertEqual((value['result'], value['cleanupFailed']), ('FAIL', True))
        self.assertEqual(commands, ['setup', 'restore', 'cleanup'])

    def test_complete_orchestration_uses_current_real_identity_and_conservation(self):
        from unittest.mock import patch
        for conserved in (True, False):
            with self.subTest(conserved=conserved):
                run, stack = str(uuid.uuid4()), str(uuid.uuid4())
                case = AnimalHistoryStage('test_actual_history_read_and_mobile_desktop_ui')
                name = 'wordpress_logged_in_' + 'd' * 32
                state = {'view': True, 'disabled': False};commands = []; requests = []; browser_calls = []
                def fixture(mode):
                    commands.append(mode)
                    if mode == 'setup': return {'sessionCount': 3, 'nativeEditCap': False, 'nativeUploadCap': False,
                                                'readCap': True, 'cookieName': name, 'cookies': ['first', 'second', 'third']}
                    if mode == 'deny-view': state['view'] = False
                    if mode == 'disable': state['disabled'] = True
                    if mode == 'restore': state.update(view=True, disabled=False)
                    if mode == 'cleanup': return {'residual': dict.fromkeys(DOMAINS, 0)}
                    return {'snapshotHash': repr(state)}
                def request(client, path, expected=200, *, identity=None):
                    requests.append((path, expected, identity))
                    if path == '/api/cms/animals': return {'items': [{'id': self.id, 'version': 3}], 'total': 1, 'offset': 0, 'limit': 24, 'hasMore': False}
                    if path == '/api/cms/animals/' + self.id: return {'id': self.id, 'version': 3, 'canEdit': False}
                    return {'id': self.id, 'version': 3, 'items': []} if identity else {}
                snapshot = {'animals': 1, 'events': 0, 'digest': 'a' * 64}
                snapshots = [snapshot, snapshot if conserved else snapshot | {'digest': 'b' * 64}]
                def browser(cookie, width, animal_id, version):
                    self.assertFalse(state['view']);self.assertFalse(state['disabled'])
                    browser_calls.append((width, animal_id, version))
                with tempfile.TemporaryDirectory() as root, patch(__name__ + '.ROOT', pathlib.Path(root)), \
                        patch(__name__ + '.BASE', 'http://127.0.0.1:18082'), \
                        patch.dict(os.environ, {'WEACT_NEXT_CMS_ANIMAL_HISTORY_RUN': run, 'WEACT_NEXT_CMS_HTTP_STACK_RUN': stack}), \
                        patch.object(logout_fixture, 'logout_preflight', return_value=stack) as preflight, \
                        patch.object(case, 'fixture_command', side_effect=fixture), \
                        patch.object(case, 'domain_snapshot', side_effect=snapshots), \
                        patch.object(case, 'request', side_effect=request), \
                        patch.object(case, 'browser_history', side_effect=browser):
                    if conserved: case.run_scenario()
                    else:
                        with self.assertRaisesRegex(AssertionError, '^Animal history proof failed: domain-and-state-events-conserved$'):
                            case.run_scenario()
                    value = json.loads((pathlib.Path(root) / 'artifacts/next-cms-cp82-animal-history-http-proof.json').read_text())
                    self.assertEqual(value['result'], 'PASS' if conserved else 'FAIL')
                    self.assertEqual(value['residual'], dict.fromkeys(DOMAINS, 0))
                    self.assertEqual((value['customerWrites'], value['domainWrites']), (0, 0))
                    preflight.assert_called_once_with('http://127.0.0.1:18082', stack)
                self.assertEqual(browser_calls, [(375, self.id, 3), (1440, self.id, 3)])
                query = '/api/cms/animals/' + self.id + '/history?version=3'
                self.assertIn((query, 200, (self.id, 3)), requests)
                self.assertIn(('/api/cms/animals/' + self.id + '/history?version=4', 409, None), requests)
                self.assertIn((query, 401, None), requests)
                self.assertIn(('/api/cms/animals/12345678-1234-4234-8234-123456789abc/history?version=1', 404, None), requests)
                self.assertEqual(value['deniedRequests'], 11)
                self.assertEqual(commands[-2:], ['restore', 'cleanup'])
                self.assertEqual(state, {'view': True, 'disabled': False})


@unittest.skipUnless(ENABLED, 'Animal history HTTP requires root serialized exact-owned opt-ins')
class AnimalHistoryStage(unittest.TestCase):
    def check(self, condition, label):
        if not condition: raise AssertionError('Animal history proof failed: ' + label)

    def fixture_command(self, mode):
        fixture = logout_fixture.NextCmsLogoutStage()
        fixture.run = self.run
        return fixture.fixture_command(mode)

    def domain_snapshot(self):
        # Native read-only statement results stay in the PHP process. Only a
        # digest/count receipt crosses stdout; all subprocess diagnostics stay captured.
        code = '''
global $wpdb;
if(getenv('WEACT_STAGE_TEST_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new'
   || wp_get_environment_type()!=='staging' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Owned history snapshot refused');
$animals=$wpdb->get_results("SELECT * FROM {$wpdb->prefix}weact_animals ORDER BY id",ARRAY_A);
if(!is_array($animals) || $wpdb->last_error!=='')throw new RuntimeException('Owned history snapshot refused');
$events=$wpdb->get_results("SELECT * FROM {$wpdb->prefix}weact_animal_state_events ORDER BY id",ARRAY_A);
if(!is_array($events) || $wpdb->last_error!=='')throw new RuntimeException('Owned history snapshot refused');
echo 'WEACT_CP82_DOMAIN_SNAPSHOT='.json_encode(['animals'=>count($animals),'events'=>count($events),'digest'=>hash('sha256',serialize([$animals,$events]))],JSON_THROW_ON_ERROR)."\\n";
'''
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime', 'run', '--rm', '-T',
                '--no-deps', '--user', '33:33', '-e', 'WEACT_STAGE_TEST_ALLOW=1', 'wpcli', 'wp', 'eval', code]
        try: result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception: raise AssertionError('Animal history conservation transport failed') from None
        self.check(result.returncode == 0, 'conservation-command')
        return snapshot_value(result.stdout)

    def request(self, client, path, expected=200, *, identity=None):
        status, headers, raw = client.request(path)
        self.check(status == expected, 'http-status-' + str(status) + '-expected-' + str(expected))
        private_headers(headers)
        for cookie in self.cookies:
            self.check(cookie.encode() not in raw and unquote(cookie.split('=', 1)[1]).encode() not in raw, 'credential-disclosure')
        self.check(b'restNonce' not in raw and b'_wpnonce' not in raw, 'nonce-disclosure')
        if identity is not None and expected == 200: return history_value(raw, *identity)
        value = safe_json(raw)
        if expected != 200:
            self.check(set(value) == {'error'} and isinstance(value['error'], dict)
                       and set(value['error']) == {'code', 'message'}, 'error-allowlist')
        return value

    def browser_history(self, cookie, width, animal_id, version):
        from playwright.sync_api import sync_playwright
        phase = 'launch'
        diagnostic = {'capture': 'not-started', 'upstream': 0, 'event': 0, 'fulfilled': False, 'failure': 'none'}
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch()
                try:
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        name, value = cookie.split('=', 1)
                        context.add_cookies([{'name': name, 'value': value, 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page(); phase = 'entry'
                        response = page.goto(BASE + '/admin/animals', wait_until='domcontentloaded')
                        self.check(response is not None and response.status == 200, 'browser-entry')
                        page.get_by_role('heading', name='개체관리', exact=True).wait_for()
                        phase = 'detail'; page.get_by_role('button', name='상세 보기', exact=False).first.click()
                        page.get_by_role('heading', level=2).wait_for()
                        page.get_by_text(animal_id, exact=True).wait_for()
                        section = page.get_by_role('region', name='상태 변경 이력', exact=True)
                        section.get_by_role('heading', name='상태 변경 이력', exact=True).wait_for()
                        self.check(page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'detail-overflow')
                        path = '/api/cms/animals/' + animal_id + '/history?version=' + str(version)
                        captured = {}; failed = [False]; requests = []
                        def progress(step, status=0):
                            diagnostic['capture'] = step
                            if step == 'capture-status': diagnostic['upstream'] = status
                            if step == 'capture-done': diagnostic['fulfilled'] = True
                        def capture(route):
                            try: capture_history_route(route, BASE, animal_id, version, self.cookies, progress=progress, verified=captured.update)
                            except Exception as error:
                                failed[0] = True
                                diagnostic['failure'] = capture_failure(error)
                                try: route.abort('failed')
                                except Exception: pass
                        page.route(BASE + path, capture)
                        page.on('request', lambda req: requests.append(True) if req.url == BASE + path and req.method == 'GET' else None)
                        phase = 'history-request'
                        with page.expect_response(lambda res: res.url == BASE + path and res.request.method == 'GET') as event:
                            section.get_by_role('button', name='이력 불러오기', exact=True).click()
                        status = event.value.status
                        diagnostic['event'] = status if type(status) is int and 100 <= status <= 599 else 0
                        self.check(status == 200 and not failed[0] and captured.get('status') == 200
                                   and diagnostic['fulfilled'], 'browser-live-history')
                        phase = 'history-render'
                        section.get_by_role('button', name='이력 다시 불러오기', exact=True).wait_for()
                        self.check(section.get_by_role('alert').count() == 0, 'browser-no-alert')
                        if captured['items'] == 0: section.get_by_text('상태 변경 이력이 없습니다.', exact=True).wait_for()
                        else: self.check(section.locator('li[data-history-axis]').count() == captured['items'], 'browser-history-count')
                        self.check(requests == [True], 'browser-single-history-request')
                        self.check(page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'history-overflow')
                        self.check(page.get_by_role('button', name='저장', exact=True).count() == 0, 'browser-no-domain-write-control')
                    finally: context.close()
                finally: browser.close()
        except Exception:
            raise AssertionError('Animal history browser proof failed: ' + phase
                                 + '; capture=' + diagnostic['capture'] + '; upstream=' + str(diagnostic['upstream'])
                                 + '; event=' + str(diagnostic['event']) + '; fulfilled=' + ('yes' if diagnostic['fulfilled'] else 'no')
                                 + '; failure=' + diagnostic['failure']) from None

    def run_scenario(self):
        self.run = logout_fixture.canonical_uuid(os.environ.get('WEACT_NEXT_CMS_ANIMAL_HISTORY_RUN') or str(uuid.uuid4()))
        stack = logout_fixture.canonical_uuid(os.environ.get('WEACT_NEXT_CMS_HTTP_STACK_RUN'))
        self.cookies = []; metrics = {}; residual = None; result = 'FAIL'; phase = 'preflight'
        attempted = False; cleanup_failed = False; started = time.monotonic()
        try:
            logout_fixture.logout_preflight(BASE, stack)
            phase = 'setup'; write_proof(ROOT, self.run, stack, elapsed=time.monotonic()-started, phase=phase)
            attempted = True; fixture = self.fixture_command('setup')
            self.check(fixture.get('sessionCount') == 3 and fixture.get('nativeEditCap') is False
                       and fixture.get('nativeUploadCap') is False and fixture.get('readCap') is True, 'native-fixture-caps')
            values = fixture.get('cookies')
            self.check(isinstance(values, list) and len(values) == 3 and len(set(values)) == 3, 'native-fixture-sessions')
            self.cookies = [encode_cookie(fixture['cookieName'], value) for value in values]
            metrics['nativeSessionOwned'] = True
            client = HttpClient(BASE, self.cookies[0]); before = self.fixture_command('inspect'); domain_before = self.domain_snapshot()
            page = self.request(client, '/api/cms/animals')
            self.check(set(page) == {'items', 'total', 'offset', 'limit', 'hasMore'} and page['total'] > 0 and len(page['items']) > 0, 'real-domain-list')
            item = page['items'][0]; animal_id, version = item['id'], item['version']
            self.check(isinstance(animal_id, str) and re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', animal_id)
                       and type(version) is int and version > 0, 'real-domain-identity')
            detail = self.request(client, '/api/cms/animals/' + animal_id)
            self.check(detail['id'] == animal_id and detail['version'] == version and detail['canEdit'] is False, 'detail-current-identity')
            path = '/api/cms/animals/' + animal_id + '/history'; query = path + '?version=' + str(version)
            phase = 'history'; history = self.request(client, query, identity=(animal_id, version))
            metrics.update(historyItems=len(history['items']), historyReads=1)
            phase = 'denials'; self.request(HttpClient(BASE), query, 401)
            self.request(client, path + '?version=' + str(version + 1), 409)
            self.request(client, '/api/cms/animals/12345678-1234-4234-8234-123456789abc/history?version=1', 404)
            for malformed in (path, path+'?version=01', path+'?version=0', path+'?version='+str(version)+'&version='+str(version),
                              path+'?version='+str(version)+'&actor=7', '/api/cms/animals/bad/history?version=1'):
                self.request(client, malformed, 400)
            metrics['deniedRequests'] = 9
            self.check(self.fixture_command('inspect')['snapshotHash'] == before['snapshotHash'], 'read-session-unchanged')
            metrics['fixtureReadUnchanged'] = True
            phase = 'cms-view'; self.fixture_command('deny-view'); denied = self.fixture_command('inspect')
            self.request(client, '/api/cms/workspace', 403)
            self.request(client, query, identity=(animal_id, version)); metrics['historyReads'] += 1
            self.check(self.fixture_command('inspect')['snapshotHash'] == denied['snapshotHash'], 'cms-view-history-read-unchanged')
            metrics['domainReadWithoutCmsView'] = True; metrics['deniedRequests'] += 1
            phase = 'browser'; self.browser_history(self.cookies[0], 375, animal_id, version)
            self.browser_history(self.cookies[0], 1440, animal_id, version)
            metrics.update(browserViewports=2, actualHistoryUi=True, historyReads=4)
            phase = 'disabled'; self.fixture_command('disable'); disabled = self.fixture_command('inspect')
            self.request(client, query, 401)
            self.check(self.fixture_command('inspect')['snapshotHash'] == disabled['snapshotHash'], 'disabled-request-unchanged')
            metrics['disabledDenied'] = True; metrics['deniedRequests'] += 1
            phase = 'conservation'; self.check(self.domain_snapshot() == domain_before, 'domain-and-state-events-conserved')
            metrics.update(domainUnchanged=True, domainWrites=0, customerWrites=0); result = 'PASS'; phase = 'complete'
        finally:
            if attempted:
                try: self.fixture_command('restore')
                except Exception: cleanup_failed = True; result = 'FAIL'
                try:
                    residual = self.fixture_command('cleanup')['residual']
                    self.check(set(residual) == DOMAINS and all(type(v) is int and v == 0 for v in residual.values()), 'cleanup-six-zero')
                except Exception: cleanup_failed = True; result = 'FAIL'
            write_proof(ROOT, self.run, stack, result=result, elapsed=time.monotonic()-started, metrics=metrics,
                        residual=residual, phase=phase, cleanup_failed=cleanup_failed)
            if cleanup_failed: raise AssertionError('Animal history fixture cleanup failed') from None

    def test_actual_history_read_and_mobile_desktop_ui(self):
        self.run_scenario()


if __name__ == '__main__': unittest.main()
