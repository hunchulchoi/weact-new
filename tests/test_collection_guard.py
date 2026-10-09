"""Pure PHP collection ownership guards; no WordPress, database or network."""
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
PHP_IMAGE = "wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a"


class CollectionGuardTests(unittest.TestCase):
    def test_pure_guard_assertions(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", f"{ROOT}:/app:ro", "-w", "/app", PHP_IMAGE,
            "tests/php/collection-guard.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertRegex(result.stdout, r"collection guard \d+ assertions passed")


if __name__ == "__main__":
    unittest.main()
