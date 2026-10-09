"""Read-only migration planning; pure tests cannot contact stage services."""
import os
import json
import pathlib
import subprocess
import unittest
import test_domain


class MigrationDryRunTests(unittest.TestCase):
    def test_admin_scope_collision_and_no_writes(self):
        test_domain.DomainTests.run_php(self, 'migration-dry-run.php', 'migration dry-run assertions passed')

    def test_stage_read_only_report(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
            'run', '--rm', '-T', '--no-deps', '-e', 'WEACT_STAGE_TEST_ALLOW=1',
            'wpcli', 'eval-file', '/workspace/tests/php/migration-dry-run-stage.php'],
            cwd=root, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('migration stage read-only assertions passed', result.stdout)
        base = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', 'wpcli']
        ids = subprocess.run(base + ['user', 'list', '--role=administrator', '--field=ID'],
                             cwd=root, capture_output=True, text=True)
        self.assertEqual(ids.returncode, 0, 'Administrator ID query failed')
        administrator = next((value for value in ids.stdout.splitlines() if value.isdigit()), None)
        self.assertIsNotNone(administrator, 'No existing administrator for CLI test')
        command = ['weact', 'migrate', 'dry-run', '--file=/workspace/fixtures/migration/trial-v1.json']
        denied = subprocess.run(base + command, cwd=root, capture_output=True, text=True)
        self.assertNotEqual(denied.returncode, 0, 'Anonymous CLI accepted')
        self.assertIn('Migration dry-run failed;', denied.stderr + denied.stdout)
        allowed = subprocess.run(base + ['--user=' + administrator] + command,
                                 cwd=root, capture_output=True, text=True)
        self.assertEqual(allowed.returncode, 0, 'Administrator CLI dry-run failed')
        report = json.loads(allowed.stdout)
        self.assertTrue(report['read_only'])
        self.assertFalse(report['can_apply'])
        self.assertEqual(report['counts']['total'], 25)

    def test_trial_schema_and_fixture(self):
        import jsonschema
        root = pathlib.Path(__file__).resolve().parents[1]
        schema = json.loads((root / 'contracts/migration-trial.schema.json').read_text())
        fixture = json.loads((root / 'fixtures/migration/trial-v1.json').read_text())
        jsonschema.Draft202012Validator.check_schema(schema)
        jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker()).validate(fixture)
        self.assertEqual(len(fixture['records']), 25)
        for field in ('source_key',):
            self.assertEqual(len({row[field] for row in fixture['records']}), 25)
        self.assertEqual(len({row['mapped']['public_id'] for row in fixture['records']}), 25)
