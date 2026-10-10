"""Private snapshot/read-only native query composition, offline qualification."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeSearchQueryDryRunTests(unittest.TestCase):
    def run_php(self, path, env=()):
        return subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            *env, "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE, path,
        ], capture_output=True, text=True, timeout=60)

    def test_actual_private_file_service_and_current_sources(self):
        result = self.run_php("tests/php/native-search-query-dry-run.php")
        self.assertEqual(result.returncode, 0, "Native query dry-run contract failed")
        self.assertRegex(result.stdout, r"^Native search query dry-run assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")

    def test_cli_without_opt_in_is_sanitized(self):
        result = self.run_php("scripts/search/native-search-query-dry-run.php")
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, '{"result":"FAIL","phase":"configuration"}\n')
        self.assertEqual(result.stderr, "")

    def test_cli_invalid_query_hides_credentials_and_never_connects(self):
        result = self.run_php("scripts/search/native-search-query-dry-run.php", (
            "-e", "WEACT_SEARCH_QUERY_DRY_RUN_ALLOW=1",
            "-e", "WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW=1",
            "-e", "WEACT_SEARCH_SOURCE_REMOTE_ALLOW=1",
            "-e", "WEACT_SEARCH_SOURCE_ENVIRONMENT=staging",
            "-e", "WEACT_DATA_SCOPE=weact-new",
            "-e", "WEACT_SEARCH_SOURCE_TABLE_PREFIX=weactnew_",
            "-e", "WEACT_SEARCH_SOURCE_DB_HOST=stage.devfor.link",
            "-e", "WEACT_SEARCH_SOURCE_DB_NAME=synthetic_db",
            "-e", "WEACT_SEARCH_SOURCE_DB_USER=SYNTHETIC_USER",
            "-e", "WEACT_SEARCH_SOURCE_DB_PASSWORD=SYNTHETIC_PRIVATE_PASSWORD",
            "-e", "WEACT_SEARCH_ENDPOINT=http://opensearch-nori:9200",
            "-e", "WEACT_ALLOW_STAGE_HTTP=1",
            "-e", "WEACT_SEARCH_QUERY= ",
            "-e", "WEACT_SEARCH_SNAPSHOT_DIRECTORY=/tmp/PRIVATE_missing",
        ))
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, '{"result":"FAIL","phase":"configuration"}\n')
        self.assertEqual(result.stderr, "")
