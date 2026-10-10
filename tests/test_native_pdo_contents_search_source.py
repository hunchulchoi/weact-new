"""Typed PDO transport qualification; pinned PHP, network-none and no database."""
import pathlib
import subprocess
import unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"

class NativePdoContentsSearchSourceTests(unittest.TestCase):
    def test_generated_native_sql_private_pdo_transport(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", str(ROOT)+":/app:ro", "-w", "/app", IMAGE,
            "tests/php/native-pdo-contents-search-source.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native generated-SQL PDO transport contract failed")
        self.assertRegex(result.stdout, r"^Native PDO contents search source assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")

if __name__ == "__main__":
    unittest.main(verbosity=2)
