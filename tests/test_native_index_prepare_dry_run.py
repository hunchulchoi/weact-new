"""Native read/analysis/record/memory integration; summary output, offline only."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeIndexPrepareDryRunTests(unittest.TestCase):
    def run_php(self, path, env=()):
        return subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            *env, "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE, path,
        ], capture_output=True, text=True, timeout=60)

    def test_actual_classes_prepare_and_current_recheck(self):
        result = self.run_php("tests/php/native-index-prepare-dry-run.php")
        self.assertEqual(result.returncode, 0, "Native preparation dry-run contract failed")
        self.assertRegex(result.stdout, r"^Native index preparation assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")

    def test_cli_without_opt_in_fails_before_connection(self):
        result = self.run_php("scripts/search/native-index-prepare-dry-run.php")
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, '{"result":"FAIL","phase":"configuration"}\n')
        self.assertEqual(result.stderr, "")

    def test_cli_external_analyzer_hides_supplied_secret(self):
        result = self.run_php("scripts/search/native-index-prepare-dry-run.php", (
            "-e", "WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW=1",
            "-e", "WEACT_SEARCH_INDEX_PREPARE_DRY_RUN_ALLOW=1",
            "-e", "WEACT_SEARCH_SOURCE_REMOTE_ALLOW=1",
            "-e", "WEACT_SEARCH_SOURCE_ENVIRONMENT=staging",
            "-e", "WEACT_DATA_SCOPE=weact-new",
            "-e", "WEACT_SEARCH_SOURCE_TABLE_PREFIX=weactnew_",
            "-e", "WEACT_SEARCH_SOURCE_DB_HOST=stage.devfor.link",
            "-e", "WEACT_SEARCH_SOURCE_DB_NAME=synthetic_db",
            "-e", "WEACT_SEARCH_SOURCE_DB_USER=SYNTHETIC_USER",
            "-e", "WEACT_SEARCH_SOURCE_DB_PASSWORD=SYNTHETIC_PRIVATE_PASSWORD",
            "-e", "WEACT_SEARCH_ENDPOINT=https://external.invalid/PRIVATE",
            "-e", "WEACT_ALLOW_STAGE_HTTP=1",
        ))
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, '{"result":"FAIL","phase":"configuration"}\n')
        self.assertEqual(result.stderr, "")
