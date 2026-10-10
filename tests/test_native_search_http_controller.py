"""Pinned PHP, network-free independent HTTP adapter acceptance."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class NativeSearchHttpControllerTests(unittest.TestCase):
    def test_current_read_pipeline_and_http_boundary(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(ROOT) + ':/app:ro', '-w', '/app', IMAGE,
            'tests/php/native-search-http-controller.php',
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, 'Independent search HTTP contract failed')
        self.assertRegex(result.stdout, r'^Native search HTTP assertions passed: \d+\n$')
        self.assertEqual(result.stderr, '')


if __name__ == '__main__':
    unittest.main(verbosity=2)
