"""HTTP loopback-only synthetic core entry qualification; no DB or WP startup."""
import pathlib
import subprocess
import unittest


class PrivateHttpRouter(unittest.TestCase):
    def test_closed_router_http(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--user', '33:33',
            '--entrypoint', 'php', '-e', 'WEACT_TEST_PRIVATE_HTTP_ROUTER=1',
            '--tmpfs', '/tmp:rw,nosuid,nodev,size=16m,mode=1777',
            '--tmpfs', '/var/www/html:rw,nosuid,nodev,size=4m,mode=0755,uid=33,gid=33',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/next-cms-private-http-router.php'], capture_output=True,
            text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Private CMS HTTP router ', result.stdout)
        self.assertIn('assertions passed', result.stdout)
        self.assertNotIn('SYNTHETIC_SECRET_CANARY', result.stdout + result.stderr)
        print(result.stdout, end='')

    def test_cli_cannot_load_core(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--read-only',
            '--user', '33:33', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'scripts/fixtures/next-cms-private-http-router.php'],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout, '{"code":"SOURCE_UNAVAILABLE"}')
        self.assertEqual(result.stderr, '')
