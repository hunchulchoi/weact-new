import pathlib
import subprocess
import unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
class CollectionGatesTests(unittest.TestCase):
    def test_refuses_unapproved_or_foreign_environment_before_reads(self):
        for kind in ('production','foreign-prefix','foreign-scope','missing-opt-in'):
            with self.subTest(kind=kind):
                r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','-w','/app','wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a','tests/php/collection-gates.php',kind],capture_output=True,text=True)
                self.assertEqual(r.returncode,0,r.stdout+r.stderr)
                self.assertIn('denied before file/database access',r.stdout)
if __name__=='__main__': unittest.main(verbosity=2)
