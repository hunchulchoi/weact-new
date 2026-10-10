"""Independent PDO connector/summary-only CLI, no stage credentials or network."""
import pathlib
import subprocess
import unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class ContentsSearchPdoTests(unittest.TestCase):
    def test_pinned_native_connector_and_cli_protocol(self):
        r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(ROOT)+':/app:ro','-w','/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/contents-search-pdo.php'],capture_output=True,text=True,timeout=30)
        self.assertEqual(r.returncode,0,'Independent PDO/CLI offline protocol failed')
        self.assertRegex(r.stdout,r'Contents PDO \d+ assertions passed')
    def test_tool_image_is_pinned_nonroot_php_only(self):
        source=(ROOT/'scripts/search/Dockerfile').read_text()
        self.assertIn('FROM wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',source)
        self.assertIn('docker-php-ext-install pdo_mysql',source)
        self.assertIn('USER 33:33',source);self.assertIn('ENTRYPOINT ["php"]',source)
        self.assertNotIn('COPY',source);self.assertNotIn('mariadb-server',source);self.assertNotIn('apt-get',source)
    def test_cli_without_optin_outputs_only_fixed_failure(self):
        r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(ROOT)+':/app:ro','-w','/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','scripts/search/contents-source-dry-run.php'],capture_output=True,text=True,timeout=30)
        self.assertEqual(r.returncode,1);self.assertEqual(r.stdout.strip(),'{"result":"FAIL","phase":"configuration"}')
        self.assertEqual(r.stderr,'')
if __name__=='__main__':unittest.main(verbosity=2)
