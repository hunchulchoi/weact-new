import pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
IMAGE='wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
class NativeSearchReaderRankingTests(unittest.TestCase):
 def test_actual_reader_uses_idf_and_conditional_fuzzy_before_current_projection(self):
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(ROOT)+':/app:ro','-w','/app',IMAGE,'tests/php/native-search-reader-ranking.php'],capture_output=True,text=True,timeout=60)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
  self.assertRegex(r.stdout,r'^Native search index reader assertions passed: \d+\nNative reader ranking integration assertions passed: \d+\n$')
  self.assertEqual(r.stderr,'')
