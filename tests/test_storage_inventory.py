"""WK158999-16: scoped S3 inventory + collector dry-run.

Drives the PHP eval-file suites inside the wpcli container. Stage scope is
enforced server-side (WEACT_STAGE_TEST_ALLOW=1, weactnew_, run uuid,
synthetic objects only). Secrets are never printed.
"""
import os
import pathlib
import subprocess
import unittest
import uuid as uuidlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".env.runtime"


class StorageInventoryTests(unittest.TestCase):
    def setUp(self):
        if os.getenv("WEACT_STAGE_TEST_ALLOW") != "1" \
                or not RUNTIME.exists():
            self.skipTest(
                "Stage integration requires WEACT_STAGE_TEST_ALLOW=1")

    def run_php(self, script):
        result = subprocess.run(
            ["docker", "compose", "--env-file", ".env",
             "--env-file", ".env.runtime", "run", "--rm", "--no-deps",
             "-v", "{}:/workspace:ro".format(ROOT),
             "-e", "WEACT_STAGE_TEST_ALLOW=1",
             "-e", "WEACT_TEST_RUN_ID=" + str(uuidlib.uuid4()),
             "wpcli", "eval-file", "/workspace/tests/php/" + script],
            cwd=ROOT, text=True, capture_output=True)
        self.assertEqual(result.returncode, 0,
                         result.stdout + result.stderr)
        return result.stdout

    def test_storage_inventory(self):
        self.assertIn("storage inventory assertions passed",
                      self.run_php("storage-inventory-integration.php"))

    def test_collector_dry_run(self):
        self.assertIn("collector assertions passed",
                      self.run_php("collector.php"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
