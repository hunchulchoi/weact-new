import pathlib,subprocess,unittest
class NextCmsAnimalHistoryTests(unittest.TestCase):
 def test_native_domain_read_scope_and_online_fences(self):
  root=pathlib.Path(__file__).resolve().parents[1]
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/next-cms-animal-history.php'],capture_output=True,text=True,timeout=90)
  self.assertEqual(r.returncode,0,'Native domain animal contract failed');self.assertRegex(r.stdout,r'Next CMS animal history \d+ assertions passed')
