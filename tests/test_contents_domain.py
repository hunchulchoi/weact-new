import pathlib
import subprocess
import unittest


class ContentsDomainTests(unittest.TestCase):
    def test_text_projection_and_query_bounds(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/contents.php'], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('contents assertions passed', result.stdout)
