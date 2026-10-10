import pathlib
import subprocess
import unittest

class CmsCanonicalDetailTests(unittest.TestCase):
    def test_native_view_only_canonical_bytes_and_fresh_fences(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        r = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/next-cms-canonical-detail.php'],capture_output=True,text=True,timeout=30)
        self.assertEqual(r.returncode,0,'Native canonical detail contract failed')
        self.assertRegex(r.stdout,r'Canonical detail \d+ assertions passed')

if __name__=='__main__': unittest.main(verbosity=2)
