"""Native account creation helper doubles; no real users, DB, mail or Stage writes."""
import pathlib
import subprocess
import unittest


class ClientAccountNativeCreateTests(unittest.TestCase):
    def test_transaction_owned_fixture_native_create(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/client-account-native-create.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Native account create helper qualification failed')
        self.assertRegex(result.stdout, r'^Client account native create [0-9]+ assertions passed\n$')
        self.assertEqual(result.stderr, '')
