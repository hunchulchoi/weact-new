"""WP-free, SELECT-only native page search documents; pinned PHP without network/DB."""
import pathlib
import subprocess
import unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"
class NativePagesSearchSourceTests(unittest.TestCase):
    def test_native_public_page_search_receipt_without_wordpress_runtime(self):
        result = subprocess.run(["docker", "run", "--rm", "--network", "none", "--entrypoint", "php", "-v", str(ROOT)+":/app:ro", "-w", "/app", IMAGE, "tests/php/native-pages-search-source.php"], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native SELECT page search source contract failed")
        self.assertRegex(result.stdout, r"native pages search source assertions passed: \d+")
