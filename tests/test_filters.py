"""Stage public filter boundary / leak runner (WK158999-10). Local DB/S3 forbidden."""
from __future__ import annotations

import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PHP = ROOT / "tests" / "php" / "filter-integration.php"


class FilterIntegrationTests(unittest.TestCase):
    def test_filter_script_exists(self):
        self.assertTrue(PHP.is_file(), "missing tests/php/filter-integration.php")
        text = PHP.read_text(encoding="utf-8")
        self.assertNotRegex(
            text,
            r"(?m)^\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;",
            "filter-integration.php must not use declare(strict_types=1) for wp eval-file",
        )

    def test_stage_filter_boundaries(self):
        if os.getenv("WEACT_STAGE_TEST_ALLOW") != "1" or not (ROOT / ".env.runtime").exists():
            self.skipTest(
                "Stage filters require WEACT_STAGE_TEST_ALLOW=1 and .env.runtime"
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
                "/workspace/tests/php/filter-integration.php",
            ],
            cwd=ROOT,
            text=True,
            capture_output=True,
            check=False,
        )
        out = (result.stdout or "") + (result.stderr or "")
        self.assertEqual(result.returncode, 0, out[-4000:])
        self.assertRegex(out, r"[1-9][0-9]* filter assertions passed")
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")


if __name__ == "__main__":
    unittest.main(verbosity=2)
