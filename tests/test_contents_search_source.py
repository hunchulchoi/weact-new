"""WordPress-free, network-free domain search source contract."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

class ContentsSearchSourceTests(unittest.TestCase):
    def test_public_document_source_without_wordpress_runtime(self):
        completed = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(ROOT)+':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/contents-search-source.php'], capture_output=True, text=True, timeout=30)
        self.assertEqual(completed.returncode, 0, 'Independent contents search source contract failed')
        self.assertIn('contents search source assertions passed', completed.stdout)

if __name__ == '__main__': unittest.main(verbosity=2)
