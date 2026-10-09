"""Pinned official vendor install; no WordPress, database, or network access."""
import pathlib
import subprocess
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
SHA = '44a042ee2c255fc5a1eb2a9793643147e528b4400e0b0949a58ef772f2eddff5'


class RelevanssiVendorTests(unittest.TestCase):
    def test_production_pin_and_verified_installer(self):
        dockerfile = (ROOT / 'Dockerfile').read_text()
        self.assertIn('https://downloads.wordpress.org/plugin/relevanssi.4.28.4.zip', dockerfile)
        self.assertIn(SHA, dockerfile)
        self.assertIn('sha256sum -c -', dockerfile)
        self.assertIn('php /workspace/scripts/dev/install-relevanssi.php', dockerfile)
        self.assertIn('/opt/weact/plugins/relevanssi', dockerfile)
        self.assertIn("--proto '=https'", dockerfile)
        installer = (ROOT / 'scripts/dev/install-relevanssi.php').read_text()
        self.assertIn(SHA, installer)
        self.assertIn('4.28.4', installer)

    def test_offline_validation_and_extraction(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE,
            'tests/php/relevanssi-vendor.php',
        ], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('vendor safety assertions passed', result.stdout)
        archive = ROOT / 'artifacts/relevanssi-research/relevanssi.4.28.4.zip'
        if archive.exists():
            self.assertIn('official 4.28.4 extraction passed', result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
