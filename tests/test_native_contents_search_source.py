"""WP-free SELECT-only native search adapter, no network and no database."""
import pathlib
import subprocess
import unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"
class NativeContentsSearchSourceTests(unittest.TestCase):
    def test_current_native_search_receipt_without_wordpress_runtime(self):
        result = subprocess.run(["docker", "run", "--rm", "--network", "none", "--entrypoint", "php", "-v", str(ROOT)+":/app:ro", "-w", "/app", IMAGE, "tests/php/native-contents-search-source.php"], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native SELECT search source contract failed")
        self.assertRegex(result.stdout, r"native contents search source assertions passed: \d+")
