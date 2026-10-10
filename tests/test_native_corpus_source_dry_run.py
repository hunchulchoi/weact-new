"""Summary-only native corpus dry-run, typed synthetic PDO and zero network/DB."""
import pathlib
import subprocess
import unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"
class NativeCorpusSourceDryRunTests(unittest.TestCase):
    def run_php(self, path, extra_env=()):
        return subprocess.run(["docker", "run", "--rm", "--network", "none", "--entrypoint", "php", *extra_env, "-v", str(ROOT)+":/app:ro", "-w", "/app", IMAGE, path], capture_output=True, text=True, timeout=60)
    def test_same_readonly_transaction_and_summary_only_output(self):
        result = self.run_php("tests/php/native-corpus-source-dry-run.php")
        self.assertEqual(result.returncode, 0, "Native corpus dry-run protocol failed")
        self.assertRegex(result.stdout, r"native corpus dry-run assertions passed: \d+")
    def test_cli_configuration_denied_before_connection(self):
        result = self.run_php("scripts/search/native-corpus-source-dry-run.php")
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout.strip(), '{"result":"FAIL","phase":"configuration"}')
        self.assertEqual(result.stderr, '')
    def test_cli_invalid_host_hides_supplied_synthetic_secret(self):
        result = self.run_php("scripts/search/native-corpus-source-dry-run.php", (
            "-e", "WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW=1", "-e", "WEACT_SEARCH_SOURCE_REMOTE_ALLOW=1",
            "-e", "WEACT_SEARCH_SOURCE_ENVIRONMENT=staging", "-e", "WEACT_DATA_SCOPE=weact-new",
            "-e", "WEACT_SEARCH_SOURCE_TABLE_PREFIX=weactnew_", "-e", "WEACT_SEARCH_SOURCE_DB_HOST=localhost",
            "-e", "WEACT_SEARCH_SOURCE_DB_PASSWORD=SYNTHETIC_PRIVATE_PASSWORD"))
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout.strip(), '{"result":"FAIL","phase":"configuration"}')
        self.assertEqual(result.stderr, '')
