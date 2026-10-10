import pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
IMAGE='wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
class NativeSearchModuleLoaderTests(unittest.TestCase):
 def test_repository_graph_without_main_database_or_wp(self):
  r=subprocess.run(['docker','run','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--entrypoint','php','-v',str(ROOT)+':/app:ro',IMAGE,'/app/tests/php/native-search-module-loader.php'],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
  self.assertEqual(r.stdout,'Native search module graph passed without bootstrap\n');self.assertEqual(r.stderr,'')
 def test_deployed_layout_graph_without_wordpress_volume(self):
  code="foreach(['WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY','WEACT_NATIVE_CORPUS_SEARCH_DRY_RUN_LIBRARY_ONLY','WEACT_NATIVE_INDEX_PREPARE_DRY_RUN_LIBRARY_ONLY','WEACT_NATIVE_SEARCH_QUERY_DRY_RUN_LIBRARY_ONLY']as$n)define($n,true);foreach(['native-contents-source-dry-run.php','native-corpus-source-dry-run.php','native-index-prepare-dry-run.php','native-search-query-dry-run.php']as$n)require_once '/workspace/scripts/search/'.$n;require_once NativeSearchModuleLoader::directory().'NativeSearchHttpRuntime.php';if(NativeSearchModuleLoader::directory()!=='/opt/weact/plugins/weact-core/src/'||!class_exists('Weact\\\\NativeSearchHttpRuntime',false)||defined('ABSPATH'))throw new RuntimeException('graph');echo 'PASS';"
  r=subprocess.run(['docker','run','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--user','33:33','--entrypoint','php','-v',str(ROOT/'scripts')+':/workspace/scripts:ro','-v',str(ROOT/'wp-content/plugins/weact-core/src')+':/opt/weact/plugins/weact-core/src:ro',IMAGE,'-r',code],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr);self.assertEqual(r.stdout,'PASS');self.assertEqual(r.stderr,'')
 def test_missing_trusted_roots_refuses_without_bootstrap(self):
  code="require '/workspace/scripts/search/native-module-loader.php';try{NativeSearchModuleLoader::directory();exit(1);}catch(RuntimeException $e){if($e->getMessage()!=='Native search modules unavailable'||defined('ABSPATH'))exit(2);echo 'PASS';}"
  r=subprocess.run(['docker','run','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--entrypoint','php','-v',str(ROOT/'scripts')+':/workspace/scripts:ro',IMAGE,'-r',code],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr);self.assertEqual(r.stdout,'PASS');self.assertEqual(r.stderr,'')
