import pathlib,subprocess,unittest
class CmsOrderTests(unittest.TestCase):
 def test_scoped_native_sql_preserves_source_identity_date_and_publication_fences(self):
  root=pathlib.Path(__file__).resolve().parents[1]
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{root}:/app:ro','-w','/app','wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a','tests/php/cms-order.php'],capture_output=True,text=True)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr);self.assertIn('CMS source ordering assertions passed',r.stdout)
 def test_only_native_public_list_uses_source_order_marker(self):
  source=(pathlib.Path(__file__).resolve().parents[1]/'wp-content/plugins/weact-core/src/Cms.php').read_text()
  start=source.index('public static function publicStories(');end=source.index('public static function resolve(',start)
  self.assertIn("'weact_cms_public_order'=>'source-v1'",source[start:end])
  self.assertNotIn('menu_order',source[start:end])
