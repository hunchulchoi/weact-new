import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class GarbageCollectionTests(unittest.TestCase):
    def test_cli_refuses_unscoped_apply(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        for args in (['collect', '--apply'], ['collect', '--asset=not-a-uuid', '--apply'],
                     ['collect', '--asset=00000000-0000-4000-8000-000000000001', '--apply'],
                     ['inventory', '--limit=101']):
            result = subprocess.run(['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', 'wpcli', 'weact', 'media'] + args,
                cwd=ROOT, capture_output=True, text=True, timeout=60)
            self.assertNotEqual(result.returncode, 0)
            self.assertRegex(result.stdout + result.stderr, '(Scoped collection|Scoped inventory) failed')

    def test_scoped_collection_and_fault_retry(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        result = subprocess.run(['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
            'run', '--rm', '-T', '--no-deps', '-v', f'{ROOT}:/workspace:ro', '-e', 'WEACT_STAGE_TEST_ALLOW=1',
            'wpcli', 'eval-file', '/workspace/tests/php/garbage-collection-integration.php'],
            cwd=ROOT, capture_output=True, text=True, timeout=180)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('garbage collection assertions passed', result.stdout)
