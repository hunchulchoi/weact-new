"""Offline expected-state fence for importer media rights approvals."""
import pathlib
import subprocess
import unittest


class MediaRightsFenceTests(unittest.TestCase):
    def test_expected_state_prevents_operator_overwrite(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/media-rights-fence.php'], capture_output=True, text=True,
            timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('media rights fence assertions passed:', result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
