"""No-network PHP stubs for synthetic seed gates after collection publication."""
from pathlib import Path
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[1]
PHP_IMAGE = "wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a"


def run_php(script, *args):
    return subprocess.run([
        "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
        "-v", f"{ROOT}:/app:ro", "-w", "/app", PHP_IMAGE, script, *args,
    ], capture_output=True, text=True, timeout=60)


class CollectionSeedGatesTests(unittest.TestCase):
    def test_collection_option_blocks_all_three_seeds(self):
        for mode in ("live", "empty-array", "zero", "empty-string", "null", "false-value", "read-error", "missing-function"):
            with self.subTest(mode=mode):
                result = run_php("tests/php/collection-seed-gates.php", mode)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertIn(f"collection seed gates passed: {mode}", result.stdout)

    def test_missing_option_and_offline_wordpress_functions_remain_supported(self):
        for mode in ("missing", "no-wordpress"):
            with self.subTest(mode=mode):
                result = run_php("tests/php/collection-seed-gates.php", mode)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertIn(f"collection seed gates passed: {mode}", result.stdout)

    def test_original_standalone_selftests_remain_green(self):
        for seed in ("seed.php", "seed-media.php", "seed-contents.php"):
            with self.subTest(seed=seed):
                result = run_php(f"scripts/fixtures/{seed}", "--self-test")
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertIn("SELFTEST_PASSED", result.stdout)
                self.assertIn("NO_COLLECTION_BYTES" if seed == "seed-media.php" else "STUB_ONLY_NO_DB", result.stdout)


if __name__ == "__main__":
    unittest.main()
