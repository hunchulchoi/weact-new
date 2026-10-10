"""Summary-only native source dry-run, offline synthetic PDO receipts."""
import pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
IMAGE="wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"
class NativeContentsSourceDryRunTests(unittest.TestCase):
    def run_php(self,path):
        return subprocess.run(["docker","run","--rm","--network","none","--entrypoint","php","-v",str(ROOT)+":/app:ro","-w","/app",IMAGE,path],capture_output=True,text=True,timeout=60)
    def test_private_summary_and_readonly_cleanup(self):
        r=self.run_php("tests/php/native-contents-source-dry-run.php")
        self.assertEqual(r.returncode,0,"Native dry-run protocol failed")
        self.assertRegex(r.stdout,r"native source dry-run assertions passed: \d+")
    def test_without_optin_refuses_before_connection(self):
        r=self.run_php("scripts/search/native-contents-source-dry-run.php")
        self.assertEqual(r.returncode,1)
        self.assertEqual(r.stdout.strip(),'{"result":"FAIL","phase":"configuration"}')
        self.assertEqual(r.stderr,'')
