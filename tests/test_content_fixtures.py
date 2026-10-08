"""Synthetic contents.json + seed-contents self-test (no stage DB write)."""
from __future__ import annotations

import json
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENTS = ROOT / "fixtures" / "contents.json"
SEED = ROOT / "scripts" / "fixtures" / "seed-contents.php"
PHP_UNIT = ROOT / "tests" / "php" / "content-fixtures.php"
WP_IMAGE = (
    "wordpress@sha256:b99fac444f68b8d41b23c6496c7c036082d86a2f6a2b669217d0987a06ef775f"
)
FIXED_UUIDS = {
    "fe3d4c23-18bf-5f20-8069-2d097fd0a031",
    "49cca613-fccb-5de9-8ddc-f568cec8aeee",
    "cb260134-e43c-56b1-8765-d8476464eb36",
}
LINKED_ANIMAL = "5f662280-656e-56a5-9b5b-2dae498e8a05"


def _run_php(script: pathlib.Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "-v",
            f"{ROOT}:/workspace:ro",
            "-w",
            "/workspace",
            "-e",
            "WEACT_ROOT=/workspace",
            WP_IMAGE,
            "php",
            str(pathlib.PurePosixPath("/workspace") / script.relative_to(ROOT)),
            *args,
        ],
        cwd=ROOT,
        text=True,
        capture_output=True,
        check=False,
    )


class ContentFixtureFileTests(unittest.TestCase):
    def test_contents_json_shape(self):
        self.assertTrue(CONTENTS.is_file())
        doc = json.loads(CONTENTS.read_text(encoding="utf-8"))
        self.assertEqual(doc.get("fixture_origin"), "synthetic")
        rows = doc.get("contents") or []
        self.assertEqual(len(rows), 3)
        ids = {row["public_id"] for row in rows}
        self.assertEqual(ids, FIXED_UUIDS)
        linked = [row for row in rows if row.get("relation")]
        self.assertEqual(len(linked), 1)
        self.assertEqual(linked[0]["relation"], "adoption_review")
        self.assertEqual(linked[0]["animal_public_id"], LINKED_ANIMAL)
        self.assertEqual(linked[0]["slug"], "synthetic-news-new-home")
        for row in rows:
            self.assertTrue(row["slug"].startswith("synthetic-news-"))
            self.assertNotRegex(row["body_html"], r"<[^>]+>")
            self.assertNotRegex(row["title"], r"<[^>]+>")
            self.assertNotRegex(row["summary"], r"<[^>]+>")

    def test_seed_contents_php_exists_without_strict_types(self):
        self.assertTrue(SEED.is_file())
        text = SEED.read_text(encoding="utf-8")
        self.assertNotRegex(
            text,
            r"(?m)^\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;",
        )
        self.assertIn("WEACT_STAGE_SEED_ALLOW", text)
        self.assertIn("synthetic-content-seed", text)
        self.assertIn("START TRANSACTION", text)

    def test_php_content_fixture_unit(self):
        result = _run_php(PHP_UNIT)
        out = (result.stdout or "") + (result.stderr or "")
        self.assertEqual(result.returncode, 0, out[-2000:])
        self.assertRegex(out, r"[1-9][0-9]* content fixture assertions passed")
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")

    def test_seed_contents_selftest_no_db(self):
        result = _run_php(SEED, "--self-test")
        out = (result.stdout or "") + (result.stderr or "")
        self.assertEqual(result.returncode, 0, out[-3000:])
        self.assertIn("SELFTEST_PASSED", out)
        self.assertIn("created=3", out)
        self.assertIn("skipped=3", out)
        self.assertIn("RERUN_SKIP_OK", out)
        self.assertIn("RELATION_IDEMPOTENT", out)
        self.assertIn("CONFLICT_ROLLBACK", out)
        self.assertIn("ROLLBACK_CLEAN", out)
        self.assertIn("REJECT_HTML_BODY", out)
        self.assertIn("REJECT_INVALID_DATE", out)
        self.assertIn("REJECT_OVERSIZE_SUMMARY", out)
        self.assertIn("REJECT_WRONG_ANIMAL_NAME", out)
        self.assertIn("REJECT_DB_ANIMAL_NAME", out)
        self.assertIn("DB_ANIMAL_NAME_ROLLBACK", out)
        self.assertIn("GATE_ACCEPT_STAGING", out)
        self.assertIn("STUB_ONLY_NO_DB", out)
        self.assertIn("AUTHOR_synthetic-content-seed", out)
        self.assertNotIn("mysqli_connect", out)
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")


if __name__ == "__main__":
    unittest.main(verbosity=2)
