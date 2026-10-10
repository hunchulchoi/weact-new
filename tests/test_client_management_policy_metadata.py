import pathlib,subprocess,unittest
class ClientManagementMetadataTests(unittest.TestCase):
 def test_bounded_policy_before_serialization_and_whole_metadata_failure(self):
  root=pathlib.Path(__file__).resolve().parents[1]
  result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/client-management-policy-metadata.php'],capture_output=True,text=True,timeout=90)
  self.assertEqual(result.returncode,0,result.stdout+result.stderr)
  self.assertIn('Client management metadata 26 assertions passed',result.stdout)
