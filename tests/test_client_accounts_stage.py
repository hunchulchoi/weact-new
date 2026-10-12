"""Owned #48 native acceptance. Credentials remain in memory; no traces/mail.

Root must serialize this shared database writer and explicitly enable BOTH flags.
Default execution only checks the offline fixture protocol.
"""
import json
import os
import pathlib
import subprocess
import unittest
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_CLIENT_ACCOUNTS_FIXTURE_JSON='
NAMES = {'developer', 'create', 'delete', 'both', 'neither'}


def parse_fixture(output, run):
    try:
        if str(uuid.UUID(run)) != run or uuid.UUID(run).version != 4:
            raise ValueError()
        lines = [line[len(MARKER):] for line in output.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1:
            raise ValueError()
        data = json.loads(lines[0])
        tag = 'client-accounts-' + run.replace('-', '')
        if data['run_id'] != run or data['fixture_tag'] != tag or set(data['users']) != NAMES:
            raise ValueError()
        ids = []
        for name, user in data['users'].items():
            if (type(user['id']) is not int or user['id'] < 1
                    or user['username'] != tag + '-' + name
                    or not isinstance(user['password'], str) or not 16 <= len(user['password']) <= 256):
                raise ValueError()
            ids.append(user['id'])
        if len(set(ids)) != len(ids):
            raise ValueError()
        if type(data['story']['id']) is not int or data['story']['id'] < 1:
            raise ValueError()
        if str(uuid.UUID(data['story']['public_id'])) != data['story']['public_id']:
            raise ValueError()
        return data
    except Exception:
        raise AssertionError('Client accounts fixture identity invalid') from None


class AccountsFixtureProtocolTests(unittest.TestCase):
    def sample(self):
        run = str(uuid.uuid4());tag = 'client-accounts-' + run.replace('-', '')
        return run, {'run_id': run, 'fixture_tag': tag,
                     'users': {name: {'id': i, 'username': tag + '-' + name,
                                      'password': 'memory-only-fixture-password'}
                               for i, name in enumerate(sorted(NAMES), 1)},
                     'story': {'id': 100, 'public_id': str(uuid.uuid4())}}

    def test_exact_owned_identity(self):
        run, data = self.sample()
        self.assertEqual(parse_fixture(MARKER + json.dumps(data), run), data)

    def test_foreign_malformed_and_duplicate_credentials_are_redacted(self):
        run, data = self.sample()
        cases = []
        for path, value in [('run_id', str(uuid.uuid4())), ('fixture_tag', 'real-admin')]:
            wrong = json.loads(json.dumps(data));wrong[path] = value;cases.append(wrong)
        wrong = json.loads(json.dumps(data));wrong['users']['create']['id'] = True;cases.append(wrong)
        wrong = json.loads(json.dumps(data));wrong['users']['delete']['id'] = wrong['users']['create']['id'];cases.append(wrong)
        wrong = json.loads(json.dumps(data));wrong['users']['developer']['username'] = 'real-admin';cases.append(wrong)
        wrong = json.loads(json.dumps(data));wrong['story']['public_id'] = 'memory-only-fixture-password';cases.append(wrong)
        for wrong in cases:
            with self.assertRaisesRegex(AssertionError, '^Client accounts fixture identity invalid$'):
                parse_fixture(MARKER + json.dumps(wrong), run)
        for output in ('memory-only-fixture-password', (MARKER + json.dumps(data) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Client accounts fixture identity invalid$'):
                parse_fixture(output, run)

    def test_fixture_requires_two_optins_and_strict_ownership(self):
        source = (ROOT / 'scripts/fixtures/client-accounts.php').read_text()
        for token in ("WEACT_STAGE_TEST_ALLOW", "WEACT_CLIENT_ACCOUNTS_TEST_ALLOW",
                      "WEACT_DATA_SCOPE", "weactnew_", "wp_get_environment_type",
                      "_weact_client_fixture_run", "pre_wp_mail", "@demo.invalid",
                      "rest_do_request", "WP_Session_Tokens", "WP_Application_Passwords",
                      "wp_set_current_user", "metadata_exists", "GET_LOCK",
                      "last-manager", "verify-disabled", "cleanup"):
            self.assertIn(token, source)
        self.assertNotIn("remove_all_filters", source)


class AccountsStageTests(unittest.TestCase):
    def test_native_delegation_reauthentication_revocation_and_ui(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1' or os.getenv('WEACT_CLIENT_ACCOUNTS_TEST_ALLOW') != '1':
            self.skipTest('Root serialized #48 native write execution needs both dedicated opt-ins')
        from playwright.sync_api import expect, sync_playwright
        runtime = (ROOT / '.env.runtime').read_text()
        ports = [line.split('=', 1)[1] for line in runtime.splitlines() if line.startswith('WEBPORT=')]
        self.assertTrue(len(ports) == 1 and ports[0].isdigit(), 'Fixture loopback port unavailable')
        base = 'http://localhost:' + ports[0];run = str(uuid.uuid4())
        command = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                   'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                   '-v', str(ROOT) + ':/workspace:ro', '-e', 'WEACT_STAGE_TEST_ALLOW=1',
                   '-e', 'WEACT_CLIENT_ACCOUNTS_TEST_ALLOW=1', '-e', 'WEACT_TEST_RUN_ID=' + run]

        def fixture(mode, payload=None):
            env = os.environ.copy();extra = []
            if payload is not None:
                env['WEACT_TEST_PAYLOAD'] = json.dumps(payload);extra = ['-e', 'WEACT_TEST_PAYLOAD']
            try:
                result = subprocess.run(command + ['-e', 'WEACT_TEST_MODE=' + mode] + extra
                                        + ['wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/client-accounts.php";'],
                                        cwd=ROOT, env=env, capture_output=True, text=True, timeout=240)
            except Exception:
                raise AssertionError('Owned accounts fixture operation failed') from None
            if result.returncode:
                raise AssertionError('Owned accounts fixture ' + mode + ' failed; output withheld')
            return result.stdout

        phase = 'setup'
        try:
            data = parse_fixture(fixture('setup'), run)
            users = data['users'];passwords = {name: user['password'] for name, user in users.items()}
            phase = 'native REST creation and fences'
            self.assertIn('native assertions passed', fixture('accept', {'passwords': passwords}))
            phase = 'browser role UI and HTTP authorization'
            with sync_playwright() as p:
                browser = p.chromium.launch(channel='chrome', headless=True)
                contexts = []
                try:
                    pages = {}
                    for name in ('developer', 'create', 'delete', 'both', 'neither'):
                        context = browser.new_context(viewport={'width': 375 if name == 'create' else 1440, 'height': 1000})
                        contexts.append(context)
                        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
                        page = context.new_page();pages[name] = page
                        page.goto(base + '/wp-login.php', wait_until='domcontentloaded')
                        page.locator('#user_login').fill(users[name]['username']);page.locator('#user_pass').fill(users[name]['password'])
                        page.locator('#wp-submit').click();page.wait_for_url('**/wp-admin/**')
                        slug = 'weact-client-permissions' if name == 'developer' else 'weact-client-accounts'
                        response = page.goto(base + '/wp-admin/admin.php?page=' + slug, wait_until='domcontentloaded')
                        if name == 'neither':
                            self.assertEqual(response.status, 403, 'No delegated account menu must deny access')
                            continue
                        expect(page.locator('#weact-client-permissions')).to_be_visible()
                        expect(page.locator('#cp-message')).not_to_contain_text('불러오는 중', timeout=15000)
                        self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Accounts UI overflows')
                        if name != 'developer':
                            if name in ('create', 'both'):
                                expect(page.locator('#cp-create')).to_be_visible()
                            else:
                                expect(page.locator('#cp-create')).to_be_hidden()
                            # An account delegate must never receive policy matrix data.
                            result = page.evaluate("""async () => { const e=document.querySelector('#weact-client-permissions');
                                const r=await fetch(e.dataset.api+'client-permissions',{headers:{'X-WP-Nonce':e.dataset.nonce}});
                                return {status:r.status,keys:Object.keys(await r.json())}; }""")
                            self.assertEqual(result['status'], 403, 'Client policy enumeration must deny')
                            self.assertNotIn('clients', result['keys'], 'Forbidden client policy data leaked')
                    developer = pages['developer'];uid = users['neither']['id']
                    # HTTP nonce, password, strict policy and stale ETag fences.
                    results = developer.evaluate("""async ({uid,other,password}) => {
                        const e=document.querySelector('#weact-client-permissions'), api=e.dataset.api, nonce=e.dataset.nonce;
                        const r=await fetch(api+'client-permissions',{headers:{'X-WP-Nonce':nonce}}), d=await r.json();
                        const row=d.clients.find(x=>x.id===uid), body={policy:row.policy,etag:row.etag,current_password:password};
                        const send=async (b,n=nonce) => (await fetch(api+'client-permissions/'+uid,{method:'POST',headers:{'Content-Type':'application/json','X-WP-Nonce':n},body:JSON.stringify(b)})).status;
                        const out=[];out.push(await send(body,'invalid'));out.push(await send({...body,current_password:'invalid'}));
                        const bad=JSON.parse(JSON.stringify(body));bad.policy.accounts.create='true';out.push(await send(bad));
                        out.push(await send({...body,etag:'0'.repeat(64)}));out.push(await send(body));
                        const path=await fetch(api+'client-permissions/'+uid+'?id='+other,{method:'POST',headers:{'Content-Type':'application/json','X-WP-Nonce':nonce},body:JSON.stringify(body)});
                        const target=await path.json();out.push(path.status,target.id);
                        out.push(await send({...body,id:other}));return out;
                    }""", {'uid': uid, 'other': users['create']['id'], 'password': passwords['developer']})
                    self.assertEqual(results, [403, 403, 400, 409, 200, 200, uid, 400], 'Native HTTP policy fence failed')
                    phase = 'HTTP disable and credential invalidation'
                    actor = pages['delete']
                    result = actor.evaluate("""async ({id,other,password}) => {const e=document.querySelector('#weact-client-permissions');
                        const r=await fetch(e.dataset.api+'client-accounts/'+id+'?id='+other,{method:'DELETE',headers:{'Content-Type':'application/json','X-WP-Nonce':e.dataset.nonce},body:JSON.stringify({current_password:password})});
                        const d=await r.json();return {status:r.status,id:d.id};
                    }""", {'id': uid, 'other': users['create']['id'], 'password': passwords['delete']})
                    self.assertEqual(result, {'status': 200, 'id': uid}, 'Delete must use confirmed URL path target')
                    revoked = pages['neither'].goto(base + '/wp-admin/admin.php?page=weact-workspace', wait_until='domcontentloaded')
                    self.assertTrue('/wp-login.php' in pages['neither'].url or revoked.status == 403, 'Disabled cookie must fail')
                finally:
                    for context in contexts:
                        context.close()
                    browser.close()
            phase = 'owned preserved content and credentials'
            self.assertIn('disabled assertions passed', fixture('verify-disabled'))
            phase = 'last account manager protection'
            self.assertIn('last-manager assertions passed', fixture('last-manager', {'passwords': passwords}))
        except Exception:
            raise AssertionError('Owned accounts native acceptance failed during ' + phase + '; credentials withheld') from None
        finally:
            self.assertIn('cleanup complete', fixture('cleanup'))


if __name__ == '__main__':
    unittest.main()
