"""Offline native planning only: no WordPress services or index writes."""
import pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
IMAGE='wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
class CmsSearchReindexPlanTests(unittest.TestCase):
 def test_bounded_source_plan_counts_fingerprint_and_strict_records(self):
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','-w','/app',IMAGE,'tests/php/cms-search-reindex-plan.php'],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr);self.assertIn('CMS search reindex plan assertions passed:',r.stdout)
 def test_cli_refuses_unbootstrapped_runtime_before_data_access(self):
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','-w','/app',IMAGE,'scripts/search/reindex-plan.php'],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,1);self.assertEqual(r.stdout,'');self.assertEqual(r.stderr,'')
 def cli(self,case):
  return subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','-w','/app',IMAGE,'tests/php/cms-search-reindex-plan-cli.php',case],capture_output=True,text=True,timeout=30)
 def test_actual_cli_counts_without_exposing_source_or_index_writes(self):
  import json
  r=self.cli('valid');self.assertEqual(r.returncode,0,r.stdout+r.stderr);v=json.loads(r.stdout)
  self.assertEqual(v['result'],'PASS');self.assertEqual(v['plan']['current'],1);self.assertEqual(v['plan']['stale'],1);self.assertEqual(v['plan']['repairCandidates'],1)
  self.assertEqual(v['customerWrites'],0);self.assertEqual(v['indexWrites'],0);self.assertEqual(v['markerWrites'],0);self.assertFalse(v['sourceRowsPersisted']);self.assertNotIn('PRIVATE',r.stdout);self.assertEqual(r.stderr,'')
 def test_cli_refuses_wrong_scope_and_changed_or_oversized_source(self):
  import json
  for case in ['scope','repair-enabled','worker-enabled','production','prefix','external-cache','cohort-bound','count-race','body-bound','meta-bound','negative-bound','malformed-bound','string-id','duplicate-id','duplicate-marker','status-race','sql-error','printed-error']:
   with self.subTest(case=case):
    r=self.cli(case);self.assertEqual(r.returncode,1,r.stdout+r.stderr);self.assertEqual(json.loads(r.stdout),{'result':'FAIL','code':'SEARCH_AUDIT_UNAVAILABLE'});self.assertEqual(r.stderr,'')
if __name__=='__main__':unittest.main(verbosity=2)
