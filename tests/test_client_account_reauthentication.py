"""Synthetic read-only account reauthentication; network none, no user writes."""
import pathlib
import subprocess
import unittest

class ClientAccountReauthenticationTests(unittest.TestCase):
    def test_current_account_delegation_and_password_fences(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/client-account-reauthentication.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertRegex(result.stdout, r'Client account reauthentication \d+ assertions passed')

if __name__ == '__main__':
    unittest.main()
