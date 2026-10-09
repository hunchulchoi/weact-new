"""Offline bounded storage retry contract; no stage services or credentials."""
import pathlib
import subprocess
import unittest


class StorageRetryTests(unittest.TestCase):
    def test_idempotent_transient_retries(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/storage-retry.php'], capture_output=True, text=True,
            timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('storage retry assertions passed:', result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
