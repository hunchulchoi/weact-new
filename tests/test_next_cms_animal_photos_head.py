import pathlib
import subprocess
import unittest

class NextCmsAnimalPhotosHeadTests(unittest.TestCase):
    def test_native_photo_callbacks_reject_head_before_storage_or_output(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/next-cms-animal-photos-head.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Native photo HEAD contract failed')
        self.assertRegex(result.stdout, r'Next CMS animal photos HEAD \d+ assertions passed')
