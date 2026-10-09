"""Opt-in serialized native CMS source fixture; no browser or S3 operations."""
import os
import pathlib
import subprocess
import unittest
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CmsSourceNativeTests(unittest.TestCase):
    def test_native_source_order_and_legacy_redirect_fences(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Native CMS writes require explicit stage opt-in')
        result = subprocess.run([
            'docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
            'run', '--rm', '-T', '--no-deps', '--user', '33:33',
            '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_TEST_RUN_ID=' + str(uuid.uuid4()),
            'wpcli', 'eval-file', '/workspace/tests/php/cms-source-native.php'],
            cwd=ROOT, capture_output=True, text=True, timeout=180)
        if result.returncode:
            raise AssertionError('Native CMS source fixture failed; diagnostic details withheld')
        self.assertIn('CMS source native assertions passed:', result.stdout)
        self.assertIn('cleanup=0posts/0projections/0users', result.stdout)
        print(next(line for line in result.stdout.splitlines() if line.startswith('CMS source native assertions passed:')))


if __name__ == '__main__':
    unittest.main(verbosity=2)
