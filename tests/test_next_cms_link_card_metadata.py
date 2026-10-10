"""Offline native metadata serialization and actual pinned WordPress KSES proof."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class LinkCardMetadataBody(unittest.TestCase):
    def test_exact_native_metadata_and_mixed_revision_roundtrip(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE,
            'tests/php/next-cms-link-card-metadata-body.php',
        ], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertRegex(result.stdout, r'Next CMS link card metadata body [0-9]+ assertions passed')
        self.assertIn('Next CMS link card body 102 assertions passed', result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
