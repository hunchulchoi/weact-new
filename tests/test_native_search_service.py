"""Offline actual search orchestration and isolated temporary-file reads only."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class NativeSearchServiceTests(unittest.TestCase):
    def test_validated_current_search_pipeline(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(ROOT) + ':/app:ro', '-w', '/app', IMAGE,
            'tests/php/native-search-service.php',
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, 'Independent search orchestration failed')
        self.assertRegex(result.stdout, r'^Native search service assertions passed: \d+\n$')
        self.assertEqual(result.stderr, '')


if __name__ == '__main__':
    unittest.main(verbosity=2)
