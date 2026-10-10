"""Offline native dashboard contract. No customer DB, storage, or stage access."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class AnimalDashboardTests(unittest.TestCase):
    def test_scoped_aggregate_and_authority_fences(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE,
            'tests/php/next-cms-animal-dashboard.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Offline animal dashboard contract failed')
        self.assertRegex(result.stdout, r'Next CMS animal dashboard \d+ assertions passed')


if __name__ == '__main__':
    unittest.main(verbosity=2)
