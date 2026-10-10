"""CP84 native Repository SQL fences; root serialized opt-in, no HTTP claims."""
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
MARKER = 'WEACT_REPOSITORY_QUERY_FAILURES_JSON='
TABLES = {'animals', 'animal_state_events', 'animal_media', 'animal_content', 'external_links',
          'upload_sessions', 'source_records', 'media_assets', 'media_variants'}


def owned_run(run):
    if not isinstance(run, str) or not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}', run):
        raise AssertionError('Owned query fixture protocol rejected')
    return run


def fixture_output(raw, run, mode):
    try:
        owned_run(run)
        if mode not in {'setup', 'verify', 'cleanup'} or not isinstance(raw, str) or len(raw.encode()) > 65536: raise ValueError()
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1: raise ValueError()
        def object_pairs(pairs):
            result = {}
            for key, value in pairs:
                if key in result: raise ValueError()
                result[key] = value
            return result
        value = json.loads(lines[0], object_pairs_hook=object_pairs)
        keys = {'run', 'mode', 'result', 'phase', 'customer'}
        specific = {'setup': {'version': 1, 'fixtureCount': 1, 'callbackCalls': 1},
                    'verify': {'sqlFailures': 4, 'nullCountFailures': 1, 'injectedQueries': 5,
                               'rollbackChecks': 5, 'callbackCalls': 1, 'positiveCommits': 1,
                               'positiveCountString': True, 'transactionClosed': True},
                    'cleanup': {'residual': {'animals': 0, 'events': 0, 'references': 0}, 'transactionClosed': True}}[mode]
        if (not isinstance(value, dict) or set(value) != keys | set(specific) or value['run'] != run
                or value['mode'] != mode or value['result'] != 'PASS' or value['phase'] != mode): raise ValueError()
        for key, expected in specific.items():
            if type(value[key]) is not type(expected) or value[key] != expected: raise ValueError()
        customer = value['customer']
        if not isinstance(customer, dict) or set(customer) != TABLES: raise ValueError()
        for receipt in customer.values():
            if (not isinstance(receipt, dict) or set(receipt) != {'count', 'sha256'} or type(receipt['count']) is not int
                    or receipt['count'] < 0 or not isinstance(receipt['sha256'], str)
                    or not re.fullmatch('[a-f0-9]{64}', receipt['sha256'])): raise ValueError()
        if mode == 'cleanup' and any(type(count) is not int for count in value['residual'].values()): raise ValueError()
        return value
    except Exception: raise AssertionError('Owned query fixture protocol rejected') from None


def operation(mode, run):
    owned_run(run)
    if mode not in {'setup', 'verify', 'cleanup'} or not all(os.getenv(key) == '1' for key in (
            'WEACT_STAGE_TEST_ALLOW', 'WEACT_REPOSITORY_QUERY_FAILURES_TEST_ALLOW')):
        raise AssertionError('Owned query transport refused')
    args = ['docker', 'compose', '--env-file', os.getenv('WEACT_REPOSITORY_QUERY_ENV_FILE', '.env'),
            '--env-file', os.getenv('WEACT_REPOSITORY_QUERY_RUNTIME_ENV_FILE', '.env.runtime'),
            'run', '--rm', '-T', '--no-deps', '--user', '33:33', '-v', str(ROOT)+':/workspace:ro',
            '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_REPOSITORY_QUERY_FAILURES_TEST_ALLOW=1',
            '-e', 'WEACT_REPOSITORY_QUERY_FAILURES_RUN='+run, '-e', 'WEACT_REPOSITORY_QUERY_FAILURES_MODE='+mode,
            'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-repository-query-failures.php";']
    try:
        result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=180)
        if result.returncode != 0: raise ValueError()
        return fixture_output(result.stdout, run, mode)
    except Exception: raise AssertionError('Owned query operation failed: '+mode) from None


def qualification(run, call, path):
    owned_run(run)
    if path.exists(): raise AssertionError('Owned query proof already exists')
    proof = {'checkpoint': 'cp84', 'run': run, 'result': 'FAIL', 'phase': 'setup', 'cleanup': None,
             'customerConserved': False, 'accountWrites': 0, 's3Writes': 0, 'ddlWrites': 0,
             'nativeRepositoryOnly': True}
    started = time.monotonic(); baseline = None; failure = None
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
        for key in ('sqlFailures', 'nullCountFailures', 'injectedQueries', 'rollbackChecks', 'callbackCalls', 'positiveCommits',
                    'positiveCountString', 'transactionClosed'): proof[key] = verified[key]
    except BaseException:
        failure = proof['phase']
    finally:
        try:
            cleaned = call('cleanup', run); proof['cleanup'] = cleaned['residual']
            proof['customerAfterCleanup'] = cleaned['customer']
            if cleaned['residual'] != {'animals': 0, 'events': 0, 'references': 0}: raise AssertionError()
            if baseline is not None and cleaned['customer'] != baseline: raise AssertionError()
            proof['customerConserved'] = baseline is not None
        except BaseException:
            proof['cleanupFailed'] = True
            if failure is None: failure = 'cleanup'
        proof['phase'] = failure or 'complete'; proof['elapsedSeconds'] = round(time.monotonic()-started, 3)
        if failure is None: proof['result'] = 'PASS'
        persist()
    if failure is not None: raise AssertionError('Owned query qualification failed: '+failure) from None
    return proof


class QueryFailureProtocol(unittest.TestCase):
    def sample(self, mode='verify'):
        run = str(uuid.uuid4())
        value = {'run': run, 'mode': mode, 'result': 'PASS', 'phase': mode,
                 'customer': {key: {'count': 0, 'sha256': 'a'*64} for key in TABLES}}
        if mode == 'setup': value.update(version=1, fixtureCount=1, callbackCalls=1)
        elif mode == 'verify': value.update(sqlFailures=4, nullCountFailures=1, injectedQueries=5,
                                            rollbackChecks=5, callbackCalls=1, positiveCommits=1,
                                            positiveCountString=True, transactionClosed=True)
        else: value.update(residual={'animals': 0, 'events': 0, 'references': 0}, transactionClosed=True)
        return run, value

    def test_exact_owned_safe_protocol(self):
        for mode in ('setup', 'verify', 'cleanup'):
            run, value = self.sample(mode)
            self.assertEqual(fixture_output(MARKER+json.dumps(value), run, mode), value)

    def test_foreign_duplicate_or_private_fields_refused(self):
        run, value = self.sample()
        cases = ['', MARKER+'{}', (MARKER+json.dumps(value)+'\n')*2]
        for field, replacement in [('run', str(uuid.uuid4())), ('phase', 'private SQL/customer body'),
                                   ('sqlFailures', True), ('positiveCountString', False)]:
            bad = copy.deepcopy(value); bad[field] = replacement; cases.append(MARKER+json.dumps(bad))
        bad = copy.deepcopy(value); bad['sql'] = 'private'; cases.append(MARKER+json.dumps(bad))
        cases.append(MARKER+json.dumps(value)[:-1]+',"run":"'+run+'"}')
        for raw in cases:
            with self.assertRaisesRegex(AssertionError, '^Owned query fixture protocol rejected$'):
                fixture_output(raw, run, 'verify')
        for invalid in ('not-uuid', run.upper(), str(uuid.uuid1())):
            with self.assertRaisesRegex(AssertionError, '^Owned query fixture protocol rejected$'):
                fixture_output(MARKER+json.dumps(value), invalid, 'verify')

    def test_bad_customer_hash_and_cleanup_residue_refused(self):
        run, value = self.sample('cleanup')
        for change in ('hash', 'count', 'table', 'residue'):
            bad = copy.deepcopy(value)
            if change == 'hash': bad['customer']['animals']['sha256'] = 'private'
            elif change == 'count': bad['customer']['animals']['count'] = True
            elif change == 'table': bad['customer']['extra'] = {'count': 0, 'sha256': 'a'*64}
            else: bad['residual']['events'] = 1
            with self.assertRaisesRegex(AssertionError, '^Owned query fixture protocol rejected$'):
                fixture_output(MARKER+json.dumps(bad), run, 'cleanup')

    def test_durable_fail_before_setup_and_cleanup_on_abort(self):
        run, sample = self.sample(); calls = []
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory)/'proof.json'
            def operation(mode, supplied):
                calls.append(mode)
                self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')
                self.assertEqual(supplied, run)
                if mode == 'setup': return self.sample_value(run, 'setup')
                if mode == 'verify': raise AssertionError('Fixed fixture failure')
                return self.sample_value(run, 'cleanup')
            with self.assertRaisesRegex(AssertionError, '^Owned query qualification failed: verify$'):
                qualification(run, operation, path)
            proof = json.loads(path.read_text())
            self.assertEqual(calls, ['setup', 'verify', 'cleanup'])
            self.assertEqual(proof['result'], 'FAIL'); self.assertEqual(proof['phase'], 'verify')
            self.assertEqual(proof['cleanup'], {'animals': 0, 'events': 0, 'references': 0})

    def sample_value(self, run, mode):
        _, value = self.sample(mode); value['run'] = run; return value

    def test_complete_proof_and_customer_conservation(self):
        run = str(uuid.uuid4())
        with tempfile.TemporaryDirectory() as directory:
            proof = qualification(run, lambda mode, supplied: self.sample_value(supplied, mode), pathlib.Path(directory)/'proof.json')
            self.assertEqual(proof['result'], 'PASS'); self.assertEqual(proof['sqlFailures'], 4)
        with tempfile.TemporaryDirectory() as directory:
            def changed(mode, supplied):
                value = self.sample_value(supplied, mode)
                if mode == 'verify': value['customer']['animals']['sha256'] = 'b'*64
                return value
            with self.assertRaisesRegex(AssertionError, '^Owned query qualification failed: verify$'):
                qualification(run, changed, pathlib.Path(directory)/'proof.json')

    def test_interruption_never_marks_proof_pass_and_cleanup_failure_stays_fail(self):
        run = str(uuid.uuid4())
        for broken_mode in ('verify', 'cleanup'):
            with tempfile.TemporaryDirectory() as directory:
                path = pathlib.Path(directory)/'proof.json'; calls = []
                def interrupted(mode, supplied):
                    calls.append(mode)
                    if mode == broken_mode: raise KeyboardInterrupt()
                    return self.sample_value(supplied, mode)
                with self.assertRaisesRegex(AssertionError, '^Owned query qualification failed: '+broken_mode+'$'):
                    qualification(run, interrupted, path)
                proof = json.loads(path.read_text())
                self.assertEqual(calls, ['setup', 'verify', 'cleanup'])
                self.assertEqual(proof['result'], 'FAIL')
                if broken_mode == 'cleanup': self.assertTrue(proof['cleanupFailed'])

    def test_fixture_has_scoped_sql_injection_and_no_new_schema_or_storage(self):
        source = (ROOT/'scripts/fixtures/next-cms-repository-query-failures.php').read_text()
        for token in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_REPOSITORY_QUERY_FAILURES_TEST_ALLOW',
                      'WEACT_REPOSITORY_QUERY_FAILURES_RUN', 'WEACT_DATA_SCOPE', 'wp_get_environment_type',
                      'weactnew_', 'suppress_errors', 'hide_errors', 'remove_filter', 'FOR UPDATE',
                      'SELECT @@session.in_transaction', 'SELECT NULL', 'ROLLBACK', 'customerSnapshot',
                      'WORDPRESS_DB_HOST', 'WEACT_S3_ENDPOINT', 'stage.devfor.link', 'PHP_URL_HOST',
                      "getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='disabled'", "getenv('WEACT_WORKER_ENABLED')==='0'"):
            self.assertIn(token, source)
        for token in ('CREATE TABLE', 'DROP TABLE', 'ALTER TABLE', 'new Storage', 'wp_insert_user',
                      'destroy_all', 'remove_all_filters', 'add_option', 'update_option'):
            self.assertNotIn(token, source)

    def test_transport_requires_explicit_optins_and_never_echoes_raw_failures(self):
        run = str(uuid.uuid4())
        with patch.dict(os.environ, {}, clear=True), patch.object(subprocess, 'run') as invoke:
            with self.assertRaisesRegex(AssertionError, '^Owned query transport refused$'): operation('setup', run)
            invoke.assert_not_called()
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1', 'WEACT_REPOSITORY_QUERY_FAILURES_TEST_ALLOW': '1'}), patch.object(subprocess, 'run') as invoke:
            invoke.return_value.returncode = 1; invoke.return_value.stdout = 'PRIVATE_SQL'; invoke.return_value.stderr = 'PRIVATE_PASSWORD'
            with self.assertRaisesRegex(AssertionError, '^Owned query operation failed: setup$'): operation('setup', run)
            args = invoke.call_args.args[0]
            self.assertIn('--no-deps', args); self.assertIn('WEACT_REPOSITORY_QUERY_FAILURES_RUN='+run, args)
            self.assertIn('33:33', args); self.assertNotIn('up', args)


class RepositoryQueryFailuresStage(unittest.TestCase):
    def test_owned_native_query_fences(self):
        if not all(os.getenv(key) == '1' for key in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_REPOSITORY_QUERY_FAILURES_TEST_ALLOW')):
            self.skipTest('Root serialized native Repository query opt-in required')
        run = os.getenv('WEACT_REPOSITORY_QUERY_FAILURES_RUN')
        qualification(run, operation, ROOT/'artifacts'/('next-cms-cp84-query-'+str(run)+'-proof.json'))
