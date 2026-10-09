import pathlib,subprocess,unittest
class CmsCategoryTests(unittest.TestCase):
 def test_source_taxonomy_editor_override_and_query_fences(self):
  root=pathlib.Path(__file__).resolve().parents[1]
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{root}:/app:ro','-w','/app','wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a','tests/php/cms-category.php'],capture_output=True,text=True)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr);self.assertIn('CMS category assertions passed',r.stdout)
