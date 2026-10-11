"""Closed management fixture policy tests; no real popup/schedule or account writes."""
import pathlib
import subprocess
import unittest


class ManagementResourceAccessTests(unittest.TestCase):
    def contract(self, legacy=False):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/client-management-resource-access.php', *(['--legacy-gap'] if legacy else []),
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Management policy qualification failed')
        marker = 'Management legacy late metadata' if legacy else 'Management resource access'
        self.assertRegex(result.stdout, '^' + marker + r' [0-9]+ assertions passed\n$')
        self.assertEqual(result.stderr, '')

    def test_fresh_personal_policy_and_actual_ledger_fences(self):
        self.contract()

    def test_late_fixture_policy_duplicates_fail_closed(self):
        self.contract(True)
