"""CP83 read-only animal photo query: pinned PHP, no network or actual DB."""
import pathlib
import subprocess
import unittest


class NextCmsAnimalPhotoRepositoryTests(unittest.TestCase):
    def test_authorized_bounded_photo_rows_preserve_nonready_placeholders(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/domain-animal-photo-repository.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Offline animal photo repository behavior failed')
        self.assertRegex(result.stdout, r'Animal photo repository \d+ assertions passed')


if __name__ == '__main__': unittest.main()
