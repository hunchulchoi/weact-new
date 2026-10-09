"""Offline per-tab CMS layout validation and admin authorization contract."""
import pathlib
import subprocess
import unittest


class CmsBoardTests(unittest.TestCase):
    def test_tab_layouts_and_authorized_settings_save(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/cms-board.php'], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('CMS board assertions passed:', result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
