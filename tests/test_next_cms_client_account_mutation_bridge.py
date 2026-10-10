"""Offline account REST adapter; no real accounts or mutation gate activation."""
import pathlib
import subprocess
import unittest


class ClientAccountMutationBridgeTests(unittest.TestCase):
    def test_authenticated_bounded_native_adapter(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/next-cms-client-account-mutation-bridge.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Native account REST adapter qualification failed')
        self.assertRegex(result.stdout, r'^Client account mutation bridge [0-9]+ assertions passed\n$')
        self.assertEqual(result.stderr, '')

    def test_absent_future_writer_keeps_gate_closed(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/next-cms-client-account-mutation-bridge.php', '--without-writer',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Absent writer qualification failed')
        self.assertRegex(result.stdout, r'^Client account absent writer 3 assertions passed\n$')
        self.assertEqual(result.stderr, '')
