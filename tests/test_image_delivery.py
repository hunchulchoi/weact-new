import os
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class ImageDeliveryTests(unittest.TestCase):
    def test_digest_and_current_policy_fence_byte_cache(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        result = subprocess.run(['docker','compose','--env-file','.env','--env-file','.env.runtime',
            'run','--rm','-T','--no-deps','-v',f'{ROOT}:/workspace:ro','-e','WEACT_STAGE_TEST_ALLOW=1',
            'wpcli','eval-file','/workspace/tests/php/image-delivery-integration.php'],
            cwd=ROOT,capture_output=True,text=True,timeout=120)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn('image delivery assertions passed',result.stdout)
        self.assertIn('replacement dimensions=1800x1200->320x320',result.stdout)
        for line in result.stdout.splitlines():
            if re.fullmatch(r'(?:replacement dimensions=1800x1200->320x320 bytes=\d+|\d+ image delivery assertions passed)',line):
                print(line,flush=True)
