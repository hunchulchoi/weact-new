import pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class AnimalListingTabTests(unittest.TestCase):
 def test_public_tab_statuses_and_shared_predicates(self):
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','/app/tests/php/animal-listing-tabs.php'],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
