"""Stage #7 state/history + #8 admin menu acceptance runner.

Own files only. Secrets / .env values never printed.
"""
from __future__ import annotations

import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PHP = ROOT / "tests" / "php" / "state-acceptance.php"


class StateAcceptanceTests(unittest.TestCase):
    def test_state_acceptance_script_exists(self):
        self.assertTrue(PHP.is_file(), "missing tests/php/state-acceptance.php")
        text = PHP.read_text(encoding="utf-8")
        self.assertNotRegex(
            text,
            r"(?m)^\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;",
            "state-acceptance.php must not use declare(strict_types=1)",
        )

    def test_stage_state_and_menu_acceptance(self):
        if os.getenv("WEACT_STAGE_TEST_ALLOW") != "1" or not (ROOT / ".env.runtime").exists():
            self.skipTest(
                "Stage state acceptance requires WEACT_STAGE_TEST_ALLOW=1 and .env.runtime"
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
                "/workspace/tests/php/state-acceptance.php",
            ],
            cwd=ROOT,
            text=True,
            capture_output=True,
            check=False,
        )
        out = (result.stdout or "") + (result.stderr or "")
        self.assertEqual(result.returncode, 0, out[-4000:])
        self.assertRegex(out, r"[1-9][0-9]* state acceptance assertions passed")
        self.assertIn("STATE_MENU_OBS", out)
        self.assertIn("weact-animals", out)
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")


if __name__ == "__main__":
    unittest.main(verbosity=2)
