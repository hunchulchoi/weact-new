"""CP101 native metadata batch: pinned PHP, network disabled, no customer writes."""
import pathlib
import subprocess
import unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class AnimalThumbnailTests(unittest.TestCase):
    def test_scoped_metadata_batch_and_final_authority_fences(self):
        result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(ROOT)+':/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/next-cms-animal-thumbnails.php'],capture_output=True,text=True,timeout=90)
        self.assertEqual(result.returncode,0,'Offline animal thumbnail contract failed')
        self.assertRegex(result.stdout,r'Next CMS animal thumbnails \d+ assertions passed')
if __name__=='__main__':unittest.main(verbosity=2)
