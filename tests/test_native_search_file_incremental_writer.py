"""Offline actual persistent CAS composition using disposable private fixtures."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class NativeSearchFileIncrementalWriterTests(unittest.TestCase):
    def test_atomic_current_file_updates(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(ROOT) + ':/app:ro', '-w', '/app', IMAGE,
            'tests/php/native-search-file-incremental-writer.php',
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, 'Persistent incremental update failed')
        self.assertRegex(result.stdout, r'^Native search file incremental writer assertions passed: \d+\n$')
        self.assertEqual(result.stderr, '')


if __name__ == '__main__':
    unittest.main(verbosity=2)
