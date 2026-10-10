import pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
IMAGE='wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
class NativeSearchQueryFallbackTests(unittest.TestCase):
 def test_planner_and_registered_runtime_bound_empty_analysis_fallback(self):
  result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(ROOT)+':/app:ro','-w','/app',IMAGE,'tests/php/native-search-query-fallback.php'],capture_output=True,text=True,timeout=30)
  self.assertEqual(result.returncode,0,result.stdout+result.stderr)
  self.assertRegex(result.stdout,r'^Native query fallback assertions passed: \d+\n$')
  self.assertEqual(result.stderr,'')
