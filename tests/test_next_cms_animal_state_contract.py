"""Offline exact animal state input, with no WordPress bootstrap or live writes."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class AnimalStateInputTests(unittest.TestCase):
    def test_exact_state_input(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--read-only',
            '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
            '--user', '33:33', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE,
            'tests/php/next-cms-animal-state-input.php',
        ], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, 'Offline state input failed')
        self.assertRegex(result.stdout, r'^\d+ animal state input assertions passed\n$')
        self.assertEqual(result.stderr, '')
