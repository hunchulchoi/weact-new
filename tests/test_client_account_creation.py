import pathlib,subprocess,unittest
class ClientAccountCreationTests(unittest.TestCase):
 def test_fixture_native_creation_atomic_orchestration(self):
  root=pathlib.Path(__file__).resolve().parents[1]
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/client-account-creation.php'],capture_output=True,text=True,timeout=90)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
  self.assertIn('Client account creation',r.stdout)
