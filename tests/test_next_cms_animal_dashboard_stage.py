"""CP86 root-serialized native dashboard reads with CP85 owned setup/cleanup."""
import copy
import json
import os
import pathlib
import subprocess
import tempfile
import time
import unittest
import uuid
from unittest.mock import patch

from tests import test_domain_animal_name_stage as name

ROOT = name.ROOT
MARKER = 'WEACT_ANIMAL_DASHBOARD_JSON='
EXPECTED = {'countParity': True, 'queryCount': 1, 'disabledDenied': True,
            'versionUnchanged': True, 'transactionClosed': True}
OPTINS = ('WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_ANIMAL_NAME_TEST_ALLOW',
          'WEACT_NEXT_ANIMAL_DASHBOARD_TEST_ALLOW')


def verify_output(raw, run):
    try:
        name.owned_run(run)
        if not isinstance(raw, str) or len(raw.encode()) > 65536: raise ValueError()
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1: raise ValueError()
        def pairs(items):
            value = {}
            for key, item in items:
                if key in value: raise ValueError()
                value[key] = item
            return value
        value = json.loads(lines[0], object_pairs_hook=pairs)
        if (not isinstance(value, dict) or set(value) != {'run', 'result', 'phase'} | set(EXPECTED)
                or value['run'] != run or value['result'] != 'PASS' or value['phase'] != 'verify'): raise ValueError()
        for key, item in EXPECTED.items():
            if type(value[key]) is not type(item) or value[key] != item: raise ValueError()
        return value
    except Exception: raise AssertionError('Owned dashboard protocol rejected') from None


def operation(mode, run):
    name.owned_run(run)
    if mode not in ('setup', 'verify', 'cleanup') or not all(os.getenv(key) == '1' for key in OPTINS):
        raise AssertionError('Owned dashboard transport refused')
    if mode != 'verify': return name.operation(mode, run)
    args = ['docker', 'compose', '--env-file', os.getenv('WEACT_NEXT_ANIMAL_NAME_ENV_FILE', '.env'),
            '--env-file', os.getenv('WEACT_NEXT_ANIMAL_NAME_RUNTIME_ENV_FILE', '.env.runtime'),
            'run', '--rm', '-T', '--no-deps', '--user', '33:33', '-v', str(ROOT)+':/workspace:ro']
    for key in OPTINS: args += ['-e', key+'=1']
    args += ['-e', 'WEACT_NEXT_ANIMAL_DASHBOARD_RUN='+run, 'wpcli', 'wp', 'eval',
             'require "/workspace/scripts/fixtures/next-cms-animal-dashboard.php";']
    try:
        result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=180)
        if result.returncode != 0: raise ValueError()
        return verify_output(result.stdout, run)
    except Exception: raise AssertionError('Owned dashboard operation failed: verify') from None


def qualification(run, call, path):
    name.owned_run(run)
    if path.exists(): raise AssertionError('Owned dashboard proof already exists')
    proof = {'checkpoint': 'cp86', 'run': run, 'result': 'FAIL', 'phase': 'setup', 'cleanup': None,
             'customerConserved': False, 'nativeCLIOnly': True, 'httpValidated': False, 'fixtureCreationWrites': 1,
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
        for key in EXPECTED: proof[key] = verified[key]
    except BaseException: failure = proof['phase']
    finally:
        try:
            cleaned = call('cleanup', run); proof['cleanup'] = cleaned['residual']; proof['customerAfterCleanup'] = cleaned['customer']
            if cleaned['residual'] != name.RESIDUAL or (baseline is not None and cleaned['customer'] != baseline): raise AssertionError()
            proof['customerConserved'] = baseline is not None
        except BaseException:
            proof['cleanupFailed'] = True
            if failure is None: failure = 'cleanup'
        proof['phase'] = failure or 'complete'; proof['elapsedSeconds'] = round(time.monotonic()-start, 3)
        if failure is None: proof['result'] = 'PASS'
        persist()
    if failure is not None: raise AssertionError('Owned dashboard qualification failed: '+failure) from None
    return proof


class DashboardProtocol(unittest.TestCase):
    def sample(self, run, mode):
        if mode == 'verify': return {'run': run, 'result': 'PASS', 'phase': 'verify', **EXPECTED}
        return name.AnimalNameProtocol().sample(run, mode)

    def test_exact_verify_metrics_without_customer_identifiers(self):
        run = str(uuid.uuid4()); value = self.sample(run, 'verify')
        self.assertEqual(verify_output(MARKER+json.dumps(value), run), value)

    def test_foreign_duplicate_raw_fields_and_wrong_metric_types_rejected(self):
        run = str(uuid.uuid4()); value = self.sample(run, 'verify')
        invalid = ['', MARKER+'{}', (MARKER+json.dumps(value)+'\n')*2,
                   MARKER+json.dumps(value)[:-1]+',"run":"'+run+'"}']
        for key, item in [('run', str(uuid.uuid4())), ('phase', 'PRIVATE_SQL'), ('countParity', False),
                          ('queryCount', True), ('cookie', 'PRIVATE_COOKIE'), ('counts', {'total': 1})]:
            bad = copy.deepcopy(value); bad[key] = item; invalid.append(MARKER+json.dumps(bad))
        for raw in invalid:
            with self.assertRaisesRegex(AssertionError, '^Owned dashboard protocol rejected$'):
                verify_output(raw, run)
        with self.assertRaises(AssertionError): verify_output(MARKER+json.dumps(value)+' '*65536, run)
        with self.assertRaises(AssertionError): verify_output(MARKER+json.dumps(value), run.upper())

    def test_setup_verify_finally_cleanup_and_durable_private_proof(self):
        run = str(uuid.uuid4()); calls = []
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory)/'proof.json'
            def call(mode, supplied):
                calls.append(mode); self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')
                return self.sample(supplied, mode)
            proof = qualification(run, call, path)
            self.assertEqual(calls, ['setup', 'verify', 'cleanup']); self.assertEqual(proof['result'], 'PASS')
            self.assertTrue(proof['customerConserved']); self.assertEqual(proof['cleanup'], name.RESIDUAL)
            self.assertTrue(proof['nativeCLIOnly']); self.assertFalse(proof['httpValidated'])
            self.assertEqual(proof['fixtureCreationWrites'], 1); self.assertEqual(proof['customerWrites'], 0)
            self.assertEqual(proof['s3Writes'], 0); self.assertEqual(proof['ddlWrites'], 0)
            self.assertFalse(proof['unmarkedPartialUserRecovery']); self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(json.loads(path.read_text()), proof)

    def test_interruptions_cleanup_and_customer_change_remain_fail(self):
        for broken in ('setup', 'verify', 'cleanup', 'customer'):
            run = str(uuid.uuid4()); calls = []
            with tempfile.TemporaryDirectory() as directory:
                path = pathlib.Path(directory)/'proof.json'
                def call(mode, supplied):
                    calls.append(mode)
                    if mode == broken: raise KeyboardInterrupt()
                    value = self.sample(supplied, mode)
                    if broken == 'customer' and mode == 'cleanup': value['customer']['animals']['sha256'] = 'b'*64
                    return value
                with self.assertRaisesRegex(AssertionError, '^Owned dashboard qualification failed: '): qualification(run, call, path)
                self.assertIn('cleanup', calls); self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')

    def test_existing_proof_and_invalid_run_refused_before_work(self):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory)/'proof.json'; path.write_text('existing')
            with self.assertRaises(AssertionError): qualification(str(uuid.uuid4()), lambda *_: self.fail('No work'), path)
            with self.assertRaises(AssertionError): qualification('invalid', lambda *_: self.fail('No work'), path)

    def test_transport_requires_all_optins_and_reuses_owned_creation(self):
        run = str(uuid.uuid4())
        with patch.dict(os.environ, {}, clear=True), patch.object(subprocess, 'run') as invoke:
            with self.assertRaisesRegex(AssertionError, '^Owned dashboard transport refused$'): operation('verify', run)
            invoke.assert_not_called()
        with patch.dict(os.environ, {key: '1' for key in OPTINS}), patch.object(name, 'operation') as invoke:
            invoke.return_value = self.sample(run, 'setup'); self.assertEqual(operation('setup', run), invoke.return_value)
            invoke.assert_called_once_with('setup', run)
        with patch.dict(os.environ, {key: '1' for key in OPTINS}), patch.object(subprocess, 'run') as invoke:
            invoke.return_value.returncode = 1; invoke.return_value.stdout = 'PRIVATE_COOKIE'; invoke.return_value.stderr = 'PRIVATE_SQL'
            with self.assertRaisesRegex(AssertionError, '^Owned dashboard operation failed: verify$'): operation('verify', run)
            args = invoke.call_args.args[0]; self.assertIn('--no-deps', args); self.assertIn('33:33', args)
            self.assertIn('WEACT_NEXT_ANIMAL_DASHBOARD_RUN='+run, args); self.assertNotIn('up', args)

    def test_verify_only_native_fixture_has_strict_scope_and_finally_restore(self):
        source = (ROOT/'scripts/fixtures/next-cms-animal-dashboard.php').read_text()
        for token in ('WEACT_NEXT_ANIMAL_DASHBOARD_TEST_ALLOW', 'WEACT_STAGE_TEST_ALLOW', 'WEACT_DATA_SCOPE', 'weactnew_',
                      'stage.devfor.link', "originalScope==='disabled'", "WEACT_WORKER_ENABLED')==='0'", 'cookieSealed',
                      'aes-256-gcm', 'remove_filter', 'COUNT(CASE WHEN', 'DomainAnimalDashboard::summary', 'finally',
                      'SELECT @@session.in_transaction'):
            self.assertIn(token, source)
        for token in ('new Storage', 'CREATE TABLE', 'ALTER TABLE', 'DROP TABLE', 'wp_insert_user', 'Repository($wpdb))->save',
                      'ClientPolicy::register', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture'):
            self.assertNotIn(token, source)

    def test_actual_cp85_cookie_format_is_readable_by_verify_only_fixture(self):
        # Actual PHP methods, synthetic salt/cookie, invalid scope before any DB/account access.
        source = '''
define('LOGGED_IN_COOKIE','synthetic_cookie');
function wp_set_current_user($id) {}
function wp_salt($scheme) {return 'synthetic-offline-salt-no-credentials';}
class FixtureDB {function suppress_errors($v){return false;}function hide_errors(){return false;}function show_errors($v){}}
$GLOBALS['wpdb']=new FixtureDB();putenv('WEACT_NEXT_ANIMAL_NAME_RUN');putenv('WEACT_NEXT_ANIMAL_DASHBOARD_RUN');
require '/app/scripts/fixtures/next-cms-animal-name.php';
require '/app/scripts/fixtures/next-cms-animal-dashboard.php';
$run='12345678-1234-4234-8234-123456789abc';
foreach([NextCmsAnimalNameFixture::class,NextCmsAnimalDashboardFixture::class]as$class){
  $property=new ReflectionProperty($class,'run');$property->setValue(null,$run);
}
$seal=new ReflectionMethod(NextCmsAnimalNameFixture::class,'seal');
$open=new ReflectionMethod(NextCmsAnimalDashboardFixture::class,'unseal');
$cookie='synthetic-native-cookie-no-secret';$sealed=$seal->invoke(null,$cookie);
if(str_contains($sealed,$cookie)||$open->invoke(null,$sealed)!==$cookie)exit(1);
echo 'Dashboard fixture seal compatibility passed';
'''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', str(ROOT)+':/app:ro', '-w', '/app',
                                 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
                                 '-r', source], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, 'Offline dashboard seal compatibility failed')
        self.assertIn('Dashboard fixture seal compatibility passed', result.stdout)


class AnimalDashboardStage(unittest.TestCase):
    def test_owned_native_summary(self):
        if not all(os.getenv(key) == '1' for key in OPTINS): self.skipTest('Root serialized dashboard opt-in required')
        run = name.owned_run(os.getenv('WEACT_NEXT_ANIMAL_DASHBOARD_RUN'))
        qualification(run, operation, ROOT/'artifacts'/('next-cms-cp86-animal-dashboard-'+run+'-proof.json'))


if __name__ == '__main__': unittest.main(verbosity=2)
