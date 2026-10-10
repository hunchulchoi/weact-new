"""Independent query preparation only; no DB, index or remote analyzer."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeSearchQueryPlanTests(unittest.TestCase):
    def test_independent_query_plan(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", str(ROOT)+":/app:ro", "-w", "/app", IMAGE,
            "tests/php/native-search-query-plan.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native query plan contract failed")
        self.assertRegex(result.stdout, r"^Native search query plan assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")


if __name__ == "__main__":
    unittest.main(verbosity=2)
