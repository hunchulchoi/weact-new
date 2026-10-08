"""Stage permissions matrix runner (WK158999-17). Local DB/MinIO forbidden."""
from __future__ import annotations

import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PHP = ROOT / "tests" / "php" / "permissions-integration.php"


class PermissionsIntegrationTests(unittest.TestCase):
    def test_permissions_script_exists(self):
        self.assertTrue(PHP.is_file(), "missing tests/php/permissions-integration.php")

    def test_stage_permissions_matrix(self):
        if os.getenv("WEACT_STAGE_TEST_ALLOW") != "1" or not (ROOT / ".env.runtime").exists():
            self.skipTest(
                "Stage permissions require WEACT_STAGE_TEST_ALLOW=1 and .env.runtime"
            )
        result = subprocess.run(
            [
                "docker",
                "compose",
                "--env-file",
                ".env",
                "--env-file",
                ".env.runtime",
                "run",
                "--rm",
                "--no-deps",
                "-v",
                f"{ROOT}:/workspace:ro",
                "-e",
                "WEACT_STAGE_TEST_ALLOW=1",
                "-T",
                "wpcli",
                "eval-file",
                "/workspace/tests/php/permissions-integration.php",
            ],
            cwd=ROOT,
            text=True,
            capture_output=True,
            check=False,
        )
        out = (result.stdout or "") + (result.stderr or "")
        self.assertEqual(result.returncode, 0, out[-4000:])
        self.assertRegex(out, r"[1-9][0-9]* permissions assertions passed")
        # never dump secrets
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")


if __name__ == "__main__":
    unittest.main(verbosity=2)
