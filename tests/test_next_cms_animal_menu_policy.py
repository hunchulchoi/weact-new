import pathlib, subprocess, unittest
class AnimalMenuPolicyTests(unittest.TestCase):
 def test_native_and_direct_api_menu_policy(self):
  root=pathlib.Path(__file__).resolve().parents[1]
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/next-cms-animal-menu-policy.php'],capture_output=True,text=True,timeout=90)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
  self.assertRegex(r.stdout,r'Next CMS animal menu policy \d+ assertions passed')
