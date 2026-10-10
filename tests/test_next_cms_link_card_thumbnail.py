"""Offline v3 native serialization, owned photo proofs and pinned WordPress KSES."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class LinkCardThumbnailBody(unittest.TestCase):
    def test_canonical_thumbnail_save_and_restore_proofs(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE,
            'tests/php/next-cms-link-card-thumbnail-body.php',
        ], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertRegex(result.stdout, r'Next CMS link card thumbnail body [0-9]+ assertions passed')
        self.assertIn('Next CMS link card metadata body 114 assertions passed', result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
