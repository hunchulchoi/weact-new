"""CP80 native logout behavior; pinned offline PHP, no DB/network."""
import pathlib
import subprocess
import unittest


class NextCmsLogoutTests(unittest.TestCase):
    def test_current_signed_session_logout_and_strict_native_route(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/next-cms-logout.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Offline native logout behavior failed')
        self.assertRegex(result.stdout, r'Next CMS logout \d+ assertions passed')


if __name__ == '__main__': unittest.main()
