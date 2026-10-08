"""Stage maintenance tests use only owned synthetic rows and objects."""
import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class MaintenanceTests(unittest.TestCase):
    def test_queue_fault_recovery_and_dry_run(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        result = subprocess.run(['docker','compose','--env-file','.env','--env-file','.env.runtime',
            'run','--rm','--no-deps','-v',f'{ROOT}:/workspace:ro','-e','WEACT_STAGE_TEST_ALLOW=1',
            'wpcli','eval-file','/workspace/tests/php/maintenance-integration.php'],
            cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn('maintenance assertions passed',result.stdout)
