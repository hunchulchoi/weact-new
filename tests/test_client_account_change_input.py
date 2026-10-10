"""Pinned, network-none native account syntax tests; no account or DB writes."""
import pathlib
import subprocess
import unittest

class ClientAccountChangeInputTests(unittest.TestCase):
    def test_native_create_delete_syntax_and_password_free_projection(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/client-account-change-input.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertRegex(result.stdout, r'Client account change input \d+ assertions passed')

if __name__ == '__main__':
    unittest.main()
