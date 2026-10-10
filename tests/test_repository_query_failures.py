"""Offline storage-query failure fences using the pinned PHP runtime."""
import pathlib
import subprocess
import unittest


class RepositoryQueryFailureTests(unittest.TestCase):
    def test_locked_read_and_publication_count_fail_closed_without_receipt(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/repository-query-failures.php',
        ], capture_output=True, text=True, timeout=90)
        # Never include PHP stderr, private SQL or rows in assertion output.
        failures = [line for line in result.stdout.splitlines() if line.startswith('FAIL ')]
        self.assertEqual(result.returncode, 0, '\n'.join(failures) or 'Offline repository query contract failed')
        self.assertRegex(result.stdout, r'repository query failure contract assertions passed: \d+ assertions')


if __name__ == '__main__':
    unittest.main(verbosity=2)
