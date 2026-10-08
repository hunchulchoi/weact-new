import pathlib
import subprocess
import unittest


class WordPressIntegrationTests(unittest.TestCase):
    def test_persistence_and_rest_permissions(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        if not (root / '.env.local').exists():
            self.skipTest('Start the local stack with scripts/dev/up.sh before integration tests')
        result = subprocess.run(['docker','compose','--env-file','.env.local','run','--rm',
                                 '-v',f'{root}:/workspace:ro','-e','WP_ENVIRONMENT_TYPE=local','wpcli',
                                 'eval-file','/workspace/tests/php/integration.php'],
                                cwd=root,text=True,capture_output=True)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn('WordPress integration assertions passed',result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
