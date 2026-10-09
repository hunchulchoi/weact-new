import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class RestRouteIdentityStageTests(unittest.TestCase):
    def test_route_identity_fences_actual_reads_and_writes(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        result = subprocess.run(['docker','compose','--env-file','.env','--env-file','.env.runtime',
            'run','--rm','-T','--no-deps','-v',f'{ROOT}:/workspace:ro','-e','WEACT_STAGE_TEST_ALLOW=1',
            'wpcli','eval-file','/workspace/tests/php/rest-route-identity-integration.php'],
            cwd=ROOT,capture_output=True,text=True,timeout=120)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn('route identity stage assertions passed',result.stdout)
