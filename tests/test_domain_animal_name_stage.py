"""CP85 owned native CLI name qualification; root serializes actual opt-in runs."""
import copy
import json
import os
import pathlib
import re
import subprocess
import tempfile
import time
import unittest
import uuid
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_ANIMAL_NAME_JSON='
TABLES = {'animals', 'animal_state_events', 'animal_media', 'animal_content', 'external_links',
          'upload_sessions', 'source_records', 'media_assets', 'media_variants'}
RESIDUAL = {'animals': 0, 'events': 0, 'users': 0, 'sessions': 0, 'options': 0, 'references': 0}
EXPECTED = {
    'setup': {'version': 1, 'fixtureCount': 1, 'sessions': 3},
    'verify': {'positiveWrites': 1, 'replayDml': 0, 'conflicts': 2, 'nativeBypassDenied': True,
               'rollbackChecks': 2, 'disabledDenied': True, 'transactionClosed': True},
    'cleanup': {'residual': RESIDUAL, 'transactionClosed': True},
}


def owned_run(run):
    if not isinstance(run, str) or not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}', run):
        raise AssertionError('Owned name fixture protocol rejected')
    return run


def fixture_output(raw, run, mode):
    try:
        owned_run(run)
        if mode not in EXPECTED or not isinstance(raw, str) or len(raw.encode()) > 65536: raise ValueError()
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1: raise ValueError()
        def pairs(items):
            result = {}
            for key, value in items:
                if key in result: raise ValueError()
                result[key] = value
            return result
        value = json.loads(lines[0], object_pairs_hook=pairs)
        if (not isinstance(value, dict) or set(value) != {'run', 'mode', 'result', 'phase', 'customer'} | set(EXPECTED[mode])
                or value['run'] != run or value['mode'] != mode or value['result'] != 'PASS' or value['phase'] != mode): raise ValueError()
        for key, expected in EXPECTED[mode].items():
            if type(value[key]) is not type(expected) or value[key] != expected: raise ValueError()
        if mode == 'cleanup' and any(type(n) is not int for n in value['residual'].values()): raise ValueError()
        if not isinstance(value['customer'], dict) or set(value['customer']) != TABLES: raise ValueError()
        for item in value['customer'].values():
            if (not isinstance(item, dict) or set(item) != {'count', 'sha256'} or type(item['count']) is not int or item['count'] < 0
                    or not isinstance(item['sha256'], str) or not re.fullmatch('[a-f0-9]{64}', item['sha256'])): raise ValueError()
        return value
    except Exception: raise AssertionError('Owned name fixture protocol rejected') from None


def operation(mode, run):
    owned_run(run)
    if mode not in EXPECTED or not all(os.getenv(key) == '1' for key in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_ANIMAL_NAME_TEST_ALLOW')):
        raise AssertionError('Owned name transport refused')
    args = ['docker', 'compose', '--env-file', os.getenv('WEACT_NEXT_ANIMAL_NAME_ENV_FILE', '.env'),
            '--env-file', os.getenv('WEACT_NEXT_ANIMAL_NAME_RUNTIME_ENV_FILE', '.env.runtime'),
            'run', '--rm', '-T', '--no-deps', '--user', '33:33', '-v', str(ROOT)+':/workspace:ro',
            '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_ANIMAL_NAME_TEST_ALLOW=1',
            '-e', 'WEACT_NEXT_ANIMAL_NAME_RUN='+run, '-e', 'WEACT_NEXT_ANIMAL_NAME_MODE='+mode,
            'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-animal-name.php";']
    try:
        result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=180)
        if result.returncode != 0: raise ValueError()
        return fixture_output(result.stdout, run, mode)
    except Exception: raise AssertionError('Owned name operation failed: '+mode) from None


def qualification(run, call, path):
    owned_run(run)
    if path.exists(): raise AssertionError('Owned name proof already exists')
    proof = {'checkpoint': 'cp85', 'run': run, 'result': 'FAIL', 'phase': 'setup', 'cleanup': None,
             'customerConserved': False, 'nativeCLIOnly': True, 'httpValidated': False,
             'customerWrites': 0, 's3Writes': 0, 'ddlWrites': 0, 'unmarkedPartialUserRecovery': False}
    start = time.monotonic(); baseline = None; failure = None
    def persist():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as output:
            json.dump(proof, output, sort_keys=True); temporary = pathlib.Path(output.name)
        temporary.chmod(0o600); temporary.replace(path)
    persist()
    try:
        setup = call('setup', run); baseline = setup['customer']; proof['customerBefore'] = baseline
        proof['phase'] = 'verify'; persist()
        verified = call('verify', run)
        if verified['customer'] != baseline: raise AssertionError()
        for key in EXPECTED['verify']: proof[key] = verified[key]
    except BaseException: failure = proof['phase']
    finally:
        try:
            cleaned = call('cleanup', run); proof['cleanup'] = cleaned['residual']; proof['customerAfterCleanup'] = cleaned['customer']
            if cleaned['residual'] != RESIDUAL or (baseline is not None and cleaned['customer'] != baseline): raise AssertionError()
            proof['customerConserved'] = baseline is not None
        except BaseException:
            proof['cleanupFailed'] = True
            if failure is None: failure = 'cleanup'
        proof['phase'] = failure or 'complete'; proof['elapsedSeconds'] = round(time.monotonic()-start, 3)
        if failure is None: proof['result'] = 'PASS'
        persist()
    if failure is not None: raise AssertionError('Owned name qualification failed: '+failure) from None
    return proof


class AnimalNameProtocol(unittest.TestCase):
    def sample(self, run, mode):
        return {'run': run, 'mode': mode, 'result': 'PASS', 'phase': mode,
                'customer': {table: {'count': 0, 'sha256': 'a'*64} for table in TABLES},
                **copy.deepcopy(EXPECTED[mode])}

    def test_exact_safe_protocol(self):
        run = str(uuid.uuid4())
        for mode in EXPECTED:
            value = self.sample(run, mode)
            self.assertEqual(fixture_output(MARKER+json.dumps(value), run, mode), value)

    def test_unknown_duplicate_foreign_and_private_fields_rejected(self):
        run = str(uuid.uuid4()); value = self.sample(run, 'verify')
        invalid = ['', MARKER+'{}', (MARKER+json.dumps(value)+'\n')*2,
                   MARKER+json.dumps(value)[:-1]+',"run":"'+run+'"}']
        for key, replacement in [('run', str(uuid.uuid4())), ('phase', 'PRIVATE_SQL'), ('positiveWrites', True),
                                 ('nativeBypassDenied', False), ('cookie', 'PRIVATE_COOKIE')]:
            bad = copy.deepcopy(value); bad[key] = replacement; invalid.append(MARKER+json.dumps(bad))
        for raw in invalid:
            with self.assertRaisesRegex(AssertionError, '^Owned name fixture protocol rejected$'):
                fixture_output(raw, run, 'verify')

    def test_customer_and_residual_proofs_are_exact(self):
        run = str(uuid.uuid4()); value = self.sample(run, 'cleanup')
        for kind in ('hash', 'table', 'count', 'residue', 'boolzero'):
            bad = copy.deepcopy(value)
            if kind == 'hash': bad['customer']['animals']['sha256'] = 'private'
            elif kind == 'table': bad['customer']['unknown'] = {'count': 0, 'sha256': 'a'*64}
            elif kind == 'count': bad['customer']['animals']['count'] = False
            elif kind == 'residue': bad['residual']['users'] = 1
            else: bad['residual']['sessions'] = False
            with self.assertRaisesRegex(AssertionError, '^Owned name fixture protocol rejected$'):
                fixture_output(MARKER+json.dumps(bad), run, 'cleanup')

    def test_uuid_and_body_limits_are_fail_closed(self):
        run = str(uuid.uuid4()); raw = MARKER+json.dumps(self.sample(run, 'setup'))
        for invalid in (None, run.upper(), str(uuid.uuid1()), 'invalid'):
            with self.assertRaises(AssertionError): fixture_output(raw, invalid, 'setup')
        with self.assertRaises(AssertionError): fixture_output(raw+' '*65536, run, 'setup')

    def test_native_qualification_success_and_no_http_claims(self):
        run = str(uuid.uuid4()); calls = []
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory)/'proof.json'
            def call(mode, supplied): calls.append(mode); return self.sample(supplied, mode)
            proof = qualification(run, call, path)
            self.assertEqual(calls, ['setup', 'verify', 'cleanup'])
            self.assertEqual(proof['result'], 'PASS'); self.assertEqual(proof['cleanup'], RESIDUAL)
            self.assertTrue(proof['customerConserved']); self.assertTrue(proof['nativeCLIOnly'])
            self.assertFalse(proof['httpValidated']); self.assertEqual(proof['s3Writes'], 0)
            self.assertFalse(proof['unmarkedPartialUserRecovery'])
            self.assertEqual(proof, json.loads(path.read_text()))
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_interruptions_keep_durable_fail_and_attempt_cleanup(self):
        for broken in ('setup', 'verify', 'cleanup'):
            run = str(uuid.uuid4()); calls = []
            with tempfile.TemporaryDirectory() as directory:
                path = pathlib.Path(directory)/'proof.json'
                def call(mode, supplied):
                    calls.append(mode)
                    self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')
                    if mode == broken: raise KeyboardInterrupt()
                    return self.sample(supplied, mode)
                with self.assertRaisesRegex(AssertionError, '^Owned name qualification failed: '+broken+'$'):
                    qualification(run, call, path)
                self.assertIn('cleanup', calls); self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')

    def test_customer_changes_and_existing_journal_refused(self):
        run = str(uuid.uuid4())
        for changed in ('verify', 'cleanup'):
            with tempfile.TemporaryDirectory() as directory:
                path = pathlib.Path(directory)/'proof.json'
                def call(mode, supplied):
                    value = self.sample(supplied, mode)
                    if mode == changed: value['customer']['animals']['sha256'] = 'b'*64
                    return value
                with self.assertRaises(AssertionError): qualification(run, call, path)
                self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')
                with self.assertRaisesRegex(AssertionError, 'already exists'):
                    qualification(run, lambda *_: self.fail('Must not execute'), path)

    def test_transport_optins_and_safe_failure(self):
        run = str(uuid.uuid4())
        with patch.dict(os.environ, {}, clear=True), patch.object(subprocess, 'run') as invoke:
            with self.assertRaisesRegex(AssertionError, '^Owned name transport refused$'): operation('setup', run)
            invoke.assert_not_called()
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1', 'WEACT_NEXT_ANIMAL_NAME_TEST_ALLOW': '1'}), patch.object(subprocess, 'run') as invoke:
            invoke.return_value.returncode = 1; invoke.return_value.stdout = 'PRIVATE_COOKIE'; invoke.return_value.stderr = 'PRIVATE_SQL'
            with self.assertRaisesRegex(AssertionError, '^Owned name operation failed: setup$'): operation('setup', run)
            args = invoke.call_args.args[0]; self.assertIn('--no-deps', args); self.assertIn('33:33', args)
            self.assertIn('WEACT_NEXT_ANIMAL_NAME_RUN='+run, args); self.assertNotIn('up', args)

    def test_fixture_scope_and_no_customer_storage_activation(self):
        source = (ROOT/'scripts/fixtures/next-cms-animal-name.php').read_text()
        for token in ('WEACT_NEXT_ANIMAL_NAME_TEST_ALLOW', 'WEACT_STAGE_TEST_ALLOW', 'WEACT_DATA_SCOPE', 'weactnew_',
                      'stage.devfor.link', "originalScope==='disabled'", "WEACT_WORKER_ENABLED')==='0'", 'customer(',
                      'cookieSealed', 'aes-256-gcm', 'remove_filter', 'FOR UPDATE', 'SELECT @@session.in_transaction'):
            self.assertIn(token, source)
        for token in ('new Storage', 'CREATE TABLE', 'ALTER TABLE', 'DROP TABLE', 'ClientPolicy::register', 'ClientGuard::register'):
            self.assertNotIn(token, source)

    def test_real_fixture_cookie_seal_roundtrip_and_foreign_run_rejection(self):
        # Exercise actual fixture cryptography with fixed synthetic salt/cookie,
        # deliberately fail scope before any fixture account/DB operation.
        source = '''
define('LOGGED_IN_COOKIE','synthetic_cookie');
function wp_set_current_user($id) {}
function wp_salt($scheme) {return 'synthetic-offline-salt-no-credentials';}
class FixtureDB {function suppress_errors($v){return false;}function hide_errors(){return false;}function show_errors($v){}}
$GLOBALS['wpdb']=new FixtureDB();putenv('WEACT_NEXT_ANIMAL_NAME_RUN');
require '/app/scripts/fixtures/next-cms-animal-name.php';
$property=new ReflectionProperty(NextCmsAnimalNameFixture::class,'run');
$property->setValue(null,'12345678-1234-4234-8234-123456789abc');
$seal=new ReflectionMethod(NextCmsAnimalNameFixture::class,'seal');
$open=new ReflectionMethod(NextCmsAnimalNameFixture::class,'unseal');
$cookie='synthetic-native-cookie-no-secret';$sealed=$seal->invoke(null,$cookie);
if(str_contains($sealed,$cookie)||$open->invoke(null,$sealed)!==$cookie)exit(1);
$raw=base64_decode($sealed,true);$raw[12]=chr(ord($raw[12])^1);
try{$open->invoke(null,base64_encode($raw));exit(2);}catch(RuntimeException $expected){}
$property->setValue(null,'22345678-1234-4234-8234-123456789abc');
try{$open->invoke(null,$sealed);exit(3);}catch(RuntimeException $expected){}
echo 'Owned seal assertions passed';
'''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', str(ROOT)+':/app:ro', '-w', '/app',
                                 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
                                 '-r', source], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, 'Offline fixture seal contract failed')
        self.assertIn('Owned seal assertions passed', result.stdout)


class DomainAnimalNameStage(unittest.TestCase):
    def test_owned_native_name_write(self):
        if not all(os.getenv(key) == '1' for key in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_ANIMAL_NAME_TEST_ALLOW')):
            self.skipTest('Root serialized native animal-name opt-in required')
        run = owned_run(os.getenv('WEACT_NEXT_ANIMAL_NAME_RUN'))
        qualification(run, operation, ROOT/'artifacts'/('next-cms-cp85-animal-name-'+run+'-proof.json'))


if __name__ == '__main__': unittest.main(verbosity=2)
