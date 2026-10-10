"""CP80 owned-session logout proof. Credentials remain in captured memory only."""
import json
import math
import os
import pathlib
import subprocess
import tempfile
import time
import unittest
import uuid
from http.cookies import SimpleCookie
from tests.next_cms_http_helpers import HttpClient, encode_cookie, private_headers, safe_json
from tests.test_next_cms_revisions_stage import assert_owned_http_stack

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_NEXT_CMS_LOGOUT_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_LOGOUT_TEST_URL')
ENABLED = bool(BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
               and os.environ.get('WEACT_NEXT_CMS_LOGOUT_TEST_ALLOW') == '1')
DOMAINS = {'users', 'posts', 'media', 'projections', 'options', 's3Objects'}


def canonical_uuid(value):
    parsed = uuid.UUID(value)
    if parsed.version != 4 or str(parsed) != value:
        raise ValueError()
    return value


def logout_preflight(base, run):
    return assert_owned_http_stack(base, run, write_gate='disabled')


def fixture_output(raw, run):
    try:
        canonical_uuid(run)
        if not isinstance(raw, str) or len(raw) > 1024 * 1024:
            raise ValueError()
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1:
            raise ValueError()
        result = safe_json(lines[0].encode('utf-8'))
        if result.get('run') != run:
            raise ValueError()
        return result
    except Exception:
        raise AssertionError('Owned logout fixture protocol failed') from None


def logout_response(raw, headers, cookie_name):
    try:
        data = safe_json(raw)
        if set(data) != {'loggedOut'} or data['loggedOut'] is not True:
            raise ValueError()
        values = headers.get_all('Set-Cookie')
        if not isinstance(values, list) or len(values) != 1:
            raise ValueError()
        jar = SimpleCookie(); jar.load(values[0])
        if set(jar) != {cookie_name}:
            raise ValueError()
        cookie = jar[cookie_name]
        if cookie['max-age'] != '0' or cookie['path'] != '/' or not cookie['httponly'] or cookie['samesite'].lower() != 'lax':
            raise ValueError()
        return {'loggedOut': True}
    except Exception:
        raise AssertionError('Owned logout response rejected') from None


def capture_logout_route(route, base, cookies, cookie_name, progress):
    """Live route.fetch, redirect=0, then fulfill the same unmodified upstream response.

    Capture private body/headers before the page sees success and navigates. This
    is an intercepted live UI request, not an unintercepted CDP body assertion.
    No synthetic response or private diagnostic artifact is produced.
    """
    from email.message import Message
    from urllib.parse import unquote
    progress('capture-input')
    if route.request.url != base + '/api/cms/logout' or route.request.method != 'POST' or route.request.post_data != '{}':
        raise AssertionError('Owned logout browser request rejected')
    progress('capture-fetch')
    upstream = route.fetch(max_redirects=0, timeout=75000)
    try:
        progress('capture-status')
        if upstream.status != 200:
            raise AssertionError('Owned logout browser status rejected: ' + str(upstream.status))
        progress('capture-body'); raw = upstream.body()
        if not isinstance(raw, bytes) or len(raw) > 8192:
            raise AssertionError('Owned logout browser response rejected')
        for cookie in cookies:
            if cookie.encode() in raw or unquote(cookie.split('=', 1)[1]).encode() in raw:
                raise AssertionError('Owned logout browser credential disclosure')
        if b'restNonce' in raw or b'_wpnonce' in raw:
            raise AssertionError('Owned logout browser nonce disclosure')
        progress('capture-headers'); headers = Message()
        for header in upstream.headers_array:
            headers[header['name']] = header['value']
        progress('capture-privacy'); private_headers(headers)
        progress('capture-json-cookie'); logout_response(raw, headers, cookie_name)
        progress('capture-fulfill'); route.fulfill(response=upstream)
        progress('capture-done')
        return {'status': upstream.status, 'verified': True}
    finally:
        upstream.dispose()


def write_proof(root, run, stack, *, result='FAIL', elapsed=0, residual=None, metrics=None, phase=None, cleanup_failed=False):
    try:
        canonical_uuid(run); canonical_uuid(stack)
        if result not in ('PASS', 'FAIL') or type(elapsed) not in (int, float) or not math.isfinite(elapsed) or elapsed < 0 or type(cleanup_failed) is not bool:
            raise ValueError()
        counts = {'sessionCountBefore', 'sessionCountAfter', 'logoutRequests', 'deniedRequests', 'browserViewports'}
        verdicts = {'currentSessionOnly', 'viewDeniedLogoutAllowed', 'disabledLogoutAllowed', 'deniedRequestsUnchanged', 'nativeCapsAbsent', 'actualLogoutUi'}
        values = dict(metrics or {})
        for key, value in values.items():
            if key in counts:
                if type(value) is not int or value < 0: raise ValueError()
            elif key in verdicts:
                if type(value) is not bool: raise ValueError()
            else: raise ValueError()
        if residual is not None and (set(residual) != DOMAINS or any(type(value) is not int or value < 0 for value in residual.values())):
            raise ValueError()
        phases = {'preflight', 'setup', 'denials', 'first-session', 'view-denied-session', 'disabled-session', 'cleanup', 'complete'}
        if phase is not None and phase not in phases:
            raise ValueError()
        proof = {'checkpoint': 'cp80', 'fixtureRun': run, 'stackRun': stack, 'result': result, 'elapsedSeconds': round(elapsed, 3),
                 'accounts': 1, 'sessions': 3, 'actualBffHttp': True, 'passwordLoginFormVerified': False, 'customerWrites': 0, **values}
        if residual is not None: proof['residual'] = residual
        if phase is not None: proof['phase'] = phase
        if cleanup_failed: proof['cleanupFailed'] = True
        path = pathlib.Path(root) / 'artifacts' / 'next-cms-cp80-logout-http-proof.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(proof, sort_keys=True, indent=2) + '\n')
        return path
    except Exception:
        raise AssertionError('Owned logout proof rejected') from None


class LogoutProtocol(unittest.TestCase):
    def test_capture_rejects_wrong_request_before_fetch_and_bad_upstream_before_fulfill(self):
        from types import SimpleNamespace
        from unittest.mock import Mock
        name = 'wordpress_logged_in_' + 'e' * 32
        url = 'http://127.0.0.1:18082'
        wrong = Mock(request=SimpleNamespace(url=url + '/api/cms/other', method='POST', post_data='{}'))
        with self.assertRaisesRegex(AssertionError, '^Owned logout browser request rejected$'):
            capture_logout_route(wrong, url, [], name, lambda phase: None)
        wrong.fetch.assert_not_called()
        good_headers = [{'name': key, 'value': value} for key, value in {
            'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff',
            'Set-Cookie': name + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'}.items()]
        for status, raw, headers in ((503, b'{"loggedOut":true}', good_headers),
                                     (200, b'{"loggedOut":true,"restNonce":"private"}', good_headers),
                                     (200, b'{"loggedOut":true}', good_headers + [{'name': 'Set-Cookie', 'value': 'other=; Max-Age=0'}])):
            with self.subTest(status=status, size=len(raw)):
                upstream = Mock(status=status, headers_array=headers); upstream.body.return_value = raw
                route = Mock(request=SimpleNamespace(url=url + '/api/cms/logout', method='POST', post_data='{}'))
                route.fetch.return_value = upstream
                with self.assertRaises(AssertionError):
                    capture_logout_route(route, url, [], name, lambda phase: None)
                route.fulfill.assert_not_called(); upstream.dispose.assert_called_once_with()

    def test_live_response_is_captured_before_exact_upstream_fulfillment(self):
        from types import SimpleNamespace
        events = []
        name = 'wordpress_logged_in_' + 'e' * 32
        class Upstream:
            status = 200
            headers_array = [{'name': key, 'value': value} for key, value in {
                'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff',
                'Set-Cookie': name + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'}.items()]
            def body(self):
                self_outer.assertNotIn('fulfill', events)
                events.append('body')
                return b'{"loggedOut":true}'
            def dispose(self): events.append('dispose')
        self_outer = self; upstream = Upstream()
        class Route:
            request = SimpleNamespace(url='http://127.0.0.1:18082/api/cms/logout', method='POST', post_data='{}')
            def fetch(self, **kwargs):
                self_outer.assertEqual(kwargs, {'max_redirects': 0, 'timeout': 75000})
                events.append('fetch'); return upstream
            def fulfill(self, **kwargs):
                self_outer.assertEqual(kwargs, {'response': upstream})
                self_outer.assertIn('body', events); events.append('fulfill')
        phases = []
        result = capture_logout_route(Route(), 'http://127.0.0.1:18082', [encode_cookie(name, 'private-value')], name, phases.append)
        self.assertEqual(result, {'status': 200, 'verified': True})
        self.assertEqual(events, ['fetch', 'body', 'fulfill', 'dispose'])
        self.assertEqual(phases[-1], 'capture-done')

    def test_stage_orchestration_uses_both_real_browser_logout_hooks(self):
        from unittest.mock import patch
        run, stack = str(uuid.uuid4()), str(uuid.uuid4())
        zero = dict.fromkeys(DOMAINS, 0)
        case = NextCmsLogoutStage('test_current_session_logout_independent_of_content_view')
        state = {'hashes': ['a' * 64, 'b' * 64, 'c' * 64], 'view': True, 'disabled': False}
        name = 'wordpress_logged_in_' + 'd' * 32
        cookies = [encode_cookie(name, value) for value in ('first', 'second', 'third')]
        def snapshot():
            return {'run': run, 'sessionCount': len(state['hashes']), 'tokenHashes': list(state['hashes']),
                    'snapshotHash': repr(state), 'nativeEditCap': False, 'nativeUploadCap': False, 'readCap': True}
        def command(mode):
            if mode == 'setup': return snapshot() | {'cookieName': name, 'cookies': ['first', 'second', 'third']}
            if mode == 'deny-view': state['view'] = False
            if mode == 'disable': state['disabled'] = True
            if mode == 'restore': state.update(view=True, disabled=False)
            if mode == 'cleanup': return {'run': run, 'residual': zero}
            return snapshot()
        def request(client, path, *, expected, **kwargs):
            if path == '/api/cms/logout' and expected == 200:
                state['hashes'].remove(('a' * 64, 'b' * 64, 'c' * 64)[cookies.index(client.cookie)])
            return {}
        browser_calls = []
        def browser(cookie, width, *, entry=False):
            browser_calls.append((width, entry))
            state['hashes'].remove(('a' * 64, 'b' * 64, 'c' * 64)[cookies.index(cookie)])
        with tempfile.TemporaryDirectory() as root, patch(__name__ + '.ROOT', pathlib.Path(root)), \
                patch(__name__ + '.BASE', 'http://127.0.0.1:18082'), patch(__name__ + '.logout_preflight', return_value=stack), \
                patch.dict(os.environ, {'WEACT_NEXT_CMS_LOGOUT_RUN': run, 'WEACT_NEXT_CMS_HTTP_STACK_RUN': stack}), \
                patch.object(case, 'fixture_command', side_effect=command), patch.object(case, 'request', side_effect=request), \
                patch.object(case, 'browser_logout', side_effect=browser, create=True):
            case.test_current_session_logout_independent_of_content_view()
            self.assertEqual(browser_calls, [(375, False), (1440, True)])
            proof = json.loads((pathlib.Path(root) / 'artifacts' / 'next-cms-cp80-logout-http-proof.json').read_text())
            self.assertEqual((proof['browserViewports'], proof['actualLogoutUi']), (2, True))

    def test_setup_interruption_already_has_fixed_fixture_run_proof(self):
        from unittest.mock import patch
        run, stack = str(uuid.uuid4()), str(uuid.uuid4())
        zero = dict.fromkeys(DOMAINS, 0)
        case = NextCmsLogoutStage('test_current_session_logout_independent_of_content_view')
        with tempfile.TemporaryDirectory() as root:
            path = pathlib.Path(root) / 'artifacts' / 'next-cms-cp80-logout-http-proof.json'
            def command(mode):
                if mode == 'setup':
                    self.assertTrue(path.exists(), 'Initial proof must precede setup')
                    proof = json.loads(path.read_text())
                    self.assertEqual((proof['fixtureRun'], proof['stackRun'], proof['result'], proof['phase']),
                                     (run, stack, 'FAIL', 'setup'))
                    raise AssertionError('Synthetic setup interrupted')
                if mode == 'restore':
                    return {'run': run}
                if mode == 'cleanup':
                    return {'run': run, 'residual': zero}
                self.fail('Unexpected fixture mode')
            with patch(__name__ + '.ROOT', pathlib.Path(root)), patch(__name__ + '.BASE', 'http://127.0.0.1:18082'), \
                    patch(__name__ + '.logout_preflight', return_value=stack), \
                    patch.dict(os.environ, {'WEACT_NEXT_CMS_LOGOUT_RUN': run, 'WEACT_NEXT_CMS_HTTP_STACK_RUN': stack}), \
                    patch.object(case, 'fixture_command', side_effect=command):
                with self.assertRaisesRegex(AssertionError, '^Synthetic setup interrupted$'):
                    case.test_current_session_logout_independent_of_content_view()
            proof = json.loads(path.read_text())
            self.assertEqual((proof['fixtureRun'], proof['result'], proof['residual']), (run, 'FAIL', zero))

    def test_stack_preflight_requires_actual_disabled_content_gates(self):
        from unittest.mock import patch
        run = str(uuid.uuid4())
        with patch(__name__ + '.assert_owned_http_stack', return_value=run) as native:
            self.assertEqual(logout_preflight('http://127.0.0.1:18082', run), run)
            native.assert_called_once_with('http://127.0.0.1:18082', run, write_gate='disabled')

    def test_exact_success_and_only_selected_cookie_expires(self):
        from email.message import Message
        name = 'wordpress_logged_in_' + 'a' * 32
        headers = Message(); headers['Set-Cookie'] = name + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'
        self.assertEqual(logout_response(b'{"loggedOut":true}', headers, name), {'loggedOut': True})
        for raw in (b'{"loggedOut":1}', b'{"loggedOut":true,"extra":"private"}', b'{"loggedOut":true,"loggedOut":true}'):
            with self.assertRaisesRegex(AssertionError, '^Owned logout response rejected$'):
                logout_response(raw, headers, name)
        headers['Set-Cookie'] = 'other=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'
        with self.assertRaisesRegex(AssertionError, '^Owned logout response rejected$'):
            logout_response(b'{"loggedOut":true}', headers, name)

    def test_private_fixture_output_requires_exact_marker_and_uuid(self):
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output(MARKER + json.dumps({'run': run}), run), {'run': run})
        for raw in ('', MARKER + '{}', MARKER + json.dumps({'run': str(uuid.uuid4())}),
                    (MARKER + json.dumps({'run': run}) + '\n') * 2,
                    MARKER + '{"run":"' + run + '","run":"' + run + '"}'):
            with self.subTest(kind=len(raw)), self.assertRaisesRegex(AssertionError, '^Owned logout fixture protocol failed$'):
                fixture_output(raw, run)

    def test_proof_rejects_private_or_unknown_fields(self):
        run, stack = str(uuid.uuid4()), str(uuid.uuid4())
        zero = dict.fromkeys(('users', 'posts', 'media', 'projections', 'options', 's3Objects'), 0)
        with tempfile.TemporaryDirectory() as root:
            path = write_proof(root, run, stack, result='PASS', elapsed=1.5, residual=zero,
                               metrics={'sessionCountBefore': 3, 'sessionCountAfter': 0})
            self.assertEqual(json.loads(path.read_text())['residual'], zero)
            for metrics in ({'cookieValue': 'private'}, {'sessionCountBefore': True}, {'rawError': 'secret'}):
                with self.assertRaisesRegex(AssertionError, '^Owned logout proof rejected$'):
                    write_proof(root, run, stack, metrics=metrics)
            with self.assertRaisesRegex(AssertionError, '^Owned logout proof rejected$'):
                write_proof(root, run, stack, residual=zero | {'users': -1})

    def test_invalid_uuid_nonfinite_elapsed_and_private_phase_refused(self):
        with tempfile.TemporaryDirectory() as root:
            run, stack = str(uuid.uuid4()), str(uuid.uuid4())
            for changes in ({'elapsed': float('nan')}, {'elapsed': True}, {'phase': 'private cookie'}, {'cleanup_failed': 'secret'}):
                with self.assertRaisesRegex(AssertionError, '^Owned logout proof rejected$'):
                    write_proof(root, run, stack, **changes)
            with self.assertRaisesRegex(AssertionError, '^Owned logout fixture protocol failed$'):
                fixture_output(MARKER + '{}', 'not-a-run')


@unittest.skipUnless(ENABLED, 'Owned logout qualification requires root serialized opt-in')
class NextCmsLogoutStage(unittest.TestCase):
    def check(self, condition, label):
        if not condition:
            raise AssertionError('Owned logout proof failed: ' + label)

    def fixture_command(self, mode):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime', 'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_LOGOUT_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_LOGOUT_MODE=' + mode, '-e', 'WEACT_NEXT_CMS_LOGOUT_RUN=' + self.run,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-logout.php";']
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned logout fixture transport failed') from None
        self.check(result.returncode == 0, 'fixture-' + mode)
        return fixture_output(result.stdout, self.run)

    def request(self, client, path, *, expected, json_response=True, **kwargs):
        status, headers, raw = client.request(path, **kwargs)
        self.check(status == expected, 'http-' + str(status) + '-expected-' + str(expected))
        private_headers(headers)
        # Guard every response against all three cookies, not just the requesting one.
        from urllib.parse import unquote
        for cookie in self.cookies:
            self.check(cookie.encode() not in raw and unquote(cookie.split('=', 1)[1]).encode() not in raw, 'credential-disclosure')
        if path == '/api/cms/logout' and status == 200:
            return logout_response(raw, headers, self.cookie_name)
        return safe_json(raw) if json_response else None

    def browser_logout(self, cookie, width, *, entry=False):
        """Live UI; exact upstream response capture precedes navigation (see helper)."""
        from playwright.sync_api import sync_playwright
        phase = 'launch'
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch()
                try:
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        name, value = cookie.split('=', 1)
                        context.add_cookies([{'name': name, 'value': value, 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page(); phase = 'entry'
                        navigation = page.goto(BASE + '/admin', wait_until='domcontentloaded')
                        self.check(navigation is not None and navigation.status == 200, 'browser-admin-status')
                        if entry:
                            page.locator('main.entry').wait_for()
                            self.check(page.locator('.weact-workspace').count() == 0, 'denied-entry-without-workspace')
                        else:
                            page.locator('.weact-workspace').wait_for()
                        phase = 'button'; button = page.get_by_role('button', name='로그아웃', exact=True)
                        button.wait_for(state='visible')
                        self.check(button.count() == 1 and button.is_enabled(), 'browser-single-enabled-logout')
                        requests = []
                        page.on('request', lambda request: requests.append(True) if request.url == BASE + '/api/cms/logout' and request.method == 'POST' else None)
                        captured = {}; capture_failed = [False]
                        def progress(value):
                            nonlocal phase
                            phase = value
                        def capture(route):
                            try:
                                captured.update(capture_logout_route(route, BASE, self.cookies, name, progress))
                            except Exception:
                                capture_failed[0] = True
                                try: route.abort('failed')
                                except Exception: pass
                        page.route(BASE + '/api/cms/logout', capture)
                        phase = 'response-event'
                        with page.expect_navigation(wait_until='domcontentloaded'), page.expect_response(
                                lambda response: response.url == BASE + '/api/cms/logout' and response.request.method == 'POST') as event:
                            button.click()
                        response = event.value
                        phase = 'response-status'
                        self.check(response.status == 200 and response.request.post_data == '{}', 'browser-logout-status-body')
                        self.check(not capture_failed[0] and captured == {'status': 200, 'verified': True}, 'browser-live-capture')
                        phase = 'navigation-url'
                        self.check(page.url == BASE + '/admin', 'browser-fixed-admin-navigation')
                        phase = 'navigation-heading'
                        page.get_by_role('heading', name='관리자 로그인', exact=True).wait_for()
                        phase = 'navigation-button'
                        self.check(page.get_by_role('button', name='로그아웃', exact=True).count() == 0, 'browser-logout-absent-after-expiry')
                        phase = 'navigation-cookie'
                        self.check(not any(current['name'] == name for current in context.cookies(BASE)), 'browser-cookie-cleared')
                        phase = 'request-count'
                        self.check(requests == [True], 'browser-one-logout-request')
                    finally:
                        context.close()
                finally:
                    browser.close()
        except Exception:
            raise AssertionError('Owned logout browser proof failed: ' + phase) from None

    def test_current_session_logout_independent_of_content_view(self):
        self.run = canonical_uuid(os.environ.get('WEACT_NEXT_CMS_LOGOUT_RUN') or str(uuid.uuid4()))
        self.stack = canonical_uuid(os.environ.get('WEACT_NEXT_CMS_HTTP_STACK_RUN'))
        self.cookies = []; started = time.monotonic(); phase = 'preflight'; result = 'FAIL'; residual = None; cleanup_failed = False; setup_attempted = False
        metrics = {}
        try:
            logout_preflight(BASE, self.stack)
            phase = 'setup'
            write_proof(ROOT, self.run, self.stack, result='FAIL', elapsed=time.monotonic() - started, phase=phase)
            setup_attempted = True; fixture = self.fixture_command('setup')
            self.check(fixture.get('sessionCount') == 3 and fixture.get('nativeEditCap') is False
                       and fixture.get('nativeUploadCap') is False and fixture.get('readCap') is True, 'setup-caps-and-sessions')
            values = fixture.get('cookies')
            self.check(isinstance(values, list) and len(values) == 3 and len(set(values)) == 3, 'three-independent-cookies')
            self.cookies = [encode_cookie(fixture['cookieName'], value) for value in values]
            self.cookie_name = fixture['cookieName']
            first, second, third = [HttpClient(BASE, cookie) for cookie in self.cookies]
            anonymous = HttpClient(BASE)
            malformed = HttpClient(BASE, encode_cookie(fixture['cookieName'], 'malformed'))
            phase = 'denials'; before = self.fixture_command('inspect')
            self.request(first, '/api/cms/workspace', expected=200)
            self.request(first, '/api/cms/logout', expected=405, json_response=False, method='GET')
            self.request(first, '/api/cms/logout', expected=405, json_response=False, method='HEAD')
            self.request(first, '/api/cms/logout', expected=403, body={}, origin='https://untrusted.invalid')
            self.request(first, '/api/cms/logout', expected=400, body={'unexpected': True})
            self.request(anonymous, '/api/cms/logout', expected=401, body={})
            self.request(malformed, '/api/cms/logout', expected=401, body={})
            self.check(self.fixture_command('inspect')['snapshotHash'] == before['snapshotHash'], 'denied-requests-unchanged')
            metrics.update(sessionCountBefore=3, deniedRequests=6, deniedRequestsUnchanged=True, nativeCapsAbsent=True)
            phase = 'first-session'
            self.browser_logout(first.cookie, 375)
            after = self.fixture_command('inspect')
            self.check(after['sessionCount'] == 2 and len(set(before['tokenHashes']) - set(after['tokenHashes'])) == 1, 'first-token-only-removed')
            self.request(first, '/api/cms/workspace', expected=401)
            self.request(third, '/api/cms/workspace', expected=200)
            unchanged = after['snapshotHash']
            self.request(first, '/api/cms/logout', expected=401, body={})
            self.check(self.fixture_command('inspect')['snapshotHash'] == unchanged, 'reused-token-unchanged')
            metrics['currentSessionOnly'] = True
            phase = 'view-denied-session'; denied = self.fixture_command('deny-view')
            self.request(second, '/api/cms/workspace', expected=403)
            self.check(self.fixture_command('inspect')['snapshotHash'] == denied['snapshotHash'], 'view-denial-unchanged')
            self.browser_logout(second.cookie, 1440, entry=True)
            remaining = self.fixture_command('inspect')
            self.check(remaining['sessionCount'] == 1 and len(set(after['tokenHashes']) - set(remaining['tokenHashes'])) == 1, 'second-token-only-removed')
            self.request(second, '/api/cms/workspace', expected=401)
            self.fixture_command('restore')
            self.request(third, '/api/cms/workspace', expected=200)
            metrics['viewDeniedLogoutAllowed'] = True
            phase = 'disabled-session'; disabled = self.fixture_command('disable')
            self.request(third, '/api/cms/workspace', expected=401)
            self.check(self.fixture_command('inspect')['snapshotHash'] == disabled['snapshotHash'], 'disabled-denial-unchanged')
            self.request(third, '/api/cms/logout', expected=200, body={})
            self.check(self.fixture_command('inspect')['sessionCount'] == 0, 'all-three-tokens-removed')
            metrics.update(sessionCountAfter=0, logoutRequests=3, disabledLogoutAllowed=True, browserViewports=2, actualLogoutUi=True)
            result = 'PASS'; phase = 'complete'
        finally:
            if setup_attempted:
                try:
                    self.fixture_command('restore')
                    residual = self.fixture_command('cleanup')['residual']
                    self.check(set(residual) == DOMAINS and all(type(value) is int and value == 0 for value in residual.values()), 'cleanup-zero')
                except Exception:
                    cleanup_failed = True; result = 'FAIL'
            write_proof(ROOT, self.run, self.stack, result=result, elapsed=time.monotonic() - started, residual=residual,
                        metrics=metrics, phase=phase, cleanup_failed=cleanup_failed)
            if cleanup_failed:
                raise AssertionError('Owned logout fixture cleanup failed') from None


if __name__ == '__main__':
    unittest.main()
