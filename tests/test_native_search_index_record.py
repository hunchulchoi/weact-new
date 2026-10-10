"""WP-free index record preparation; no persistence/visibility/index grant."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeSearchIndexRecordTests(unittest.TestCase):
    def test_independent_plan_record(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", str(ROOT)+":/app:ro", "-w", "/app", IMAGE,
            "tests/php/native-search-index-record.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native index record contract failed")
        self.assertRegex(result.stdout, r"^Native search index record assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")


if __name__ == "__main__":
    unittest.main(verbosity=2)
