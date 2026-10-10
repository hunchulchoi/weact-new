"""Native personal metadata ambiguity must not confer CMS authority."""
import pathlib, subprocess, unittest
class NextCmsPolicyMetadataTests(unittest.TestCase):
    def test_rows_shape_sql_failures_and_native_publication_predicates(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{root}:/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/next-cms-policy-metadata.php'],capture_output=True,text=True,timeout=90)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertRegex(result.stdout,r'CMS policy metadata \d+ assertions passed')
if __name__=='__main__':unittest.main()
