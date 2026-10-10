"""Isolated native policy reads; no accounts, storage or Stage writes."""
import pathlib, subprocess, unittest

class ClientManagementTests(unittest.TestCase):
    def test_native_loader_and_client_bootstrap_route_are_connected(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        loader = (root/'wp-content/plugins/weact-core/weact-core.php').read_text()
        self.assertIn("'ClientManagementBridge'",loader)
        self.assertIn('\\Weact\\ClientManagementBridge::register();',loader)
        chrome = (root/'wp-content/plugins/weact-core/src/AdminChrome.php').read_text()
        self.assertIn('ClientManagementBridge::isBootstrapRequest()',chrome)
    def test_native_read_only_management_uses_explicit_authority_and_fresh_snapshots(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{root}:/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/next-cms-client-management.php'],capture_output=True,text=True,timeout=90)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertRegex(result.stdout,r'Client management bridge \d+ assertions passed')

if __name__ == '__main__': unittest.main()
