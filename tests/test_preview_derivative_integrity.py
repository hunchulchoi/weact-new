import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class PreviewDerivativeIntegrityTests(unittest.TestCase):
    def test_private_preview_rejects_original_checksum_and_stale_revision(self):
        self.run_stage('preview-derivative-integrity.php','preview derivative integrity assertions passed')

    def test_owned_fixture_cleanup_retries_transient_delete(self):
        self.run_stage('gallery-cleanup-retry.php','owned gallery cleanup retry assertions passed')

    def run_stage(self,script,expected):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        result = subprocess.run(['docker','compose','--env-file','.env','--env-file','.env.runtime',
            'run','--rm','-T','--no-deps','-v',f'{ROOT}:/workspace:ro','-e','WEACT_STAGE_TEST_ALLOW=1',
            'wpcli','eval-file','/workspace/tests/php/'+script],
            cwd=ROOT,capture_output=True,text=True,timeout=120)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn(expected,result.stdout)
