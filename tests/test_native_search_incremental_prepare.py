"""Current-source incremental memory index preparation without network or DB."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeSearchIncrementalPrepareTests(unittest.TestCase):
    def test_atomic_current_source_increment(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE,
            "tests/php/native-search-incremental-prepare.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native incremental preparation contract failed")
        self.assertRegex(result.stdout, r"^Native incremental preparation assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")
