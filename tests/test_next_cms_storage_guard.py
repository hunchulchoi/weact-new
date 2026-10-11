"""Universal CMS storage boundary using pinned WordPress KSES/block parsing offline."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a'

class CmsStorageGuardTests(unittest.TestCase):
    def test_native_storage_filter_cleans_or_rejects_without_flattening(self):
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE,
            'tests/php/next-cms-storage-guard.php'], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Next CMS storage guard ', result.stdout)
        self.assertIn(' assertions passed', result.stdout)

if __name__ == '__main__':
    unittest.main(verbosity=2)
