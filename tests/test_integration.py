import pathlib
import os
import subprocess
import unittest


class WordPressIntegrationTests(unittest.TestCase):
    def test_persistence_and_rest_permissions(self):
        self.run_integration('integration.php','WordPress integration assertions passed')

    def test_upload_storage_gateway(self):
        self.run_integration('media-integration.php','media integration assertions passed')

    def run_integration(self,script,expected):
        root = pathlib.Path(__file__).resolve().parents[1]
        if os.getenv('WEACT_STAGE_TEST_ALLOW')!='1' or not (root / '.env.runtime').exists():
            self.skipTest('Stage integration requires WEACT_STAGE_TEST_ALLOW=1 and the stage app runtime')
        result = subprocess.run(['docker','compose','--env-file','.env','--env-file','.env.runtime','run','--rm','--no-deps',
                                 '-v',f'{root}:/workspace:ro','-e','WEACT_STAGE_TEST_ALLOW=1','wpcli',
                                 'eval-file','/workspace/tests/php/'+script],
                                cwd=root,text=True,capture_output=True)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn(expected,result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
