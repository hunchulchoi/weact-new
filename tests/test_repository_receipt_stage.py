"""Atomic domain/receipt writes in uniquely owned stage fixtures."""
import os
import pathlib
import subprocess
import unittest


class RepositoryReceiptStageTests(unittest.TestCase):
    def test_domain_and_receipt_share_commit_and_rollback(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
            'run', '--rm', '-T', '--no-deps', '-e', 'WEACT_STAGE_TEST_ALLOW=1',
            'wpcli', 'eval-file', '/workspace/tests/php/repository-receipt-stage.php'],
            cwd=root, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('repository stage receipt assertions passed', result.stdout)
