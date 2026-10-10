"""Offline registered permission adapter; no real policy or Stage writes."""
import pathlib
import subprocess
import unittest


class ClientPermissionMutationBridgeTests(unittest.TestCase):
    def test_authenticated_bounded_native_adapter(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/next-cms-client-permission-mutation-bridge.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Native permission REST adapter qualification failed')
        self.assertRegex(result.stdout, r'^Client permission mutation bridge [0-9]+ assertions passed\n$')
        self.assertEqual(result.stderr, '')
