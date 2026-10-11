"""Synthetic pinned native draft pilot; no Stage or database acceptance."""
import pathlib
import subprocess
import unittest


class DraftPilot(unittest.TestCase):
    def run_native(self, mode):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/next-cms-draft-pilot.php', mode], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Next CMS draft pilot ' + mode + ' ', result.stdout)

    def test_real_native_save_and_authority_fences(self):
        self.run_native('save')

    def test_real_native_create_and_scope_fences(self):
        self.run_native('create')
