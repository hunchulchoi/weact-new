import pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
IMAGE='wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
class SearchCoreTests(unittest.TestCase):
 def php(self,name):
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','-w','/app',IMAGE,'tests/php/'+name],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
 def test_bounded_query_plaintext_highlighting_and_excerpt(self): self.php('search-text.php')
 def test_actual_nori_transport_contract_and_response_bounds(self): self.php('search-nori.php')

 def test_relevanssi_nori_public_scope_and_fresh_highlights(self): self.php('cms-search.php')
