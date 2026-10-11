<?php
declare(strict_types=1);
if(getenv('WEACT_PROVISION_MAIN_TEST')==='1'){
 define('WEACT_PRIVATE_PROVISION_LIBRARY_ONLY',true);
 $_SERVER=['SCRIPT_FILENAME'=>'/workspace/scripts/fixtures/next-cms-private-provision.php','argv'=>['/workspace/scripts/fixtures/next-cms-private-provision.php'],'argc'=>1];
 require '/workspace/scripts/fixtures/next-cms-private-provision.php';
 exit(NextCmsPrivateProvision::main());
}
define('WEACT_PRIVATE_READONLY_TEST_LIBRARY_ONLY',true);define('WP_CACHE',false);define('WP_USE_THEMES',false);
require __DIR__.'/next-cms-private-readonly.php';
use Weact\CmsPrivateFixtureReadonly as G;
function provisionSetup(string $mode='inspect'):void {
 setup();$_SERVER=['SCRIPT_FILENAME'=>'/workspace/scripts/fixtures/next-cms-private-provision.php','argv'=>['/workspace/scripts/fixtures/next-cms-private-provision.php'],'argc'=>1];
 $run=getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN');foreach(['WEACT_NEXT_CMS_WRITE_SCOPE'=>'disabled','WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW'=>'1','WEACT_NEXT_CMS_DRAFT_PILOT_RUN'=>$run,'WEACT_NEXT_CMS_WRITE_PILOT_ALLOW'=>'1','WEACT_NEXT_CMS_WRITE_PILOT_RUN'=>$run,'WEACT_STAGE_TEST_ALLOW'=>'1','WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE'=>$mode]as$k=>$v)putenv($k.'='.$v);
}
define('WEACT_PRIVATE_PROVISION_LIBRARY_ONLY',true);
require __DIR__.'/../../scripts/fixtures/next-cms-private-provision.php';
function ready():void {do_action('init');do_action('wp_loaded');}
function provisionRefused(callable $callback,string $label):void {try{$callback();check(false,$label.' accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture provisioning refused',$label.' fixed error');}}
foreach(['setup','inspect','cleanup','issue_session']as$mode){
 provisionSetup($mode);$driver=new mysqli_driver;mysqli_report(MYSQLI_REPORT_OFF);G::register();
 check($wpdb->tx===1,'fixed private CLI startup protected');check($driver->report_mode===(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT),'real mysqli driver strict while startup');
 $wpdb->query('SELECT 1');check($wpdb->tx===1,'ordinary startup read remains fenced');ready();G::releaseForProvisioning();
 check($wpdb->tx===0,'fixed private CLI release rolls back');check(count(array_filter($wpdb->executed,fn($s)=>$s==='ROLLBACK'))===1,'exactly one owned rollback');check($driver->report_mode===MYSQLI_REPORT_OFF,'driver reporting restored');check($wpdb->suppressed===false,'error suppression restored');
 check(array_filter($hooks['query'][PHP_INT_MAX]??[])===[],'query filter detached');$wpdb->query('UPDATE synthetic_fixture SET value=1');check(end($wpdb->executed)==='UPDATE synthetic_fixture SET value=1','fixed fixture transaction may start after handoff');
 refused(fn()=>G::releaseForProvisioning(),'duplicate CLI release');
}
// WordPress wp_fix_server_vars() adds an empty REQUEST_URI before MU plugins.
provisionSetup();$_SERVER=array_merge(['SERVER_SOFTWARE'=>'','REQUEST_URI'=>''],$_SERVER);G::register();
check($wpdb->tx===1,'real WordPress empty CLI URI remains startup fenced');ready();G::releaseForProvisioning();
check($wpdb->tx===0,'real WordPress empty CLI URI has fixed provisioning handoff');
$contextMethod=new ReflectionMethod(NextCmsPrivateProvision::class,'context');
provisionSetup();$before=$contextMethod->invoke(null);$_SERVER['REQUEST_URI']='';
provisionRefused(fn()=>$contextMethod->invoke(null),'raw entry empty URI');
check($contextMethod->invoke(null,true)===$before,'only completed bootstrap permits core empty URI');
foreach([null,false,0,'/','?',' ']as$uri){$_SERVER['REQUEST_URI']=$uri;provisionRefused(fn()=>$contextMethod->invoke(null,true),'post-bootstrap malformed URI');}
provisionSetup();G::register();ready();$_SERVER['REQUEST_URI']='/';refused(fn()=>G::releaseForProvisioning(),'late CLI HTTP URI');check($wpdb->tx===0,'late URI only owned rollback');
foreach([null,false,0,'/','?',' ']as$uri){provisionSetup();$_SERVER['REQUEST_URI']=$uri;refused(fn()=>G::register(),'malformed CLI URI');check($wpdb->executed===[],'malformed CLI URI before DB');}
foreach(['bad','Setup','inspect ','','issue-session']as$mode){provisionSetup($mode);refused(fn()=>G::register(),'invalid operation');check($wpdb->executed===[],'operation before DB');}
foreach([
 ['SCRIPT_FILENAME','/workspace/scripts/fixtures/../fixtures/next-cms-private-provision.php'],
 ['SCRIPT_FILENAME','/workspace/scripts/fixtures/next-cms-write-pilot.php'],
 ['SCRIPT_FILENAME',null],['argc',2],['argc','1'],['argv',[]],
 ['argv',['/workspace/scripts/fixtures/next-cms-private-provision.php','inspect']],
 ['argv',['/workspace/scripts/fixtures/../fixtures/next-cms-private-provision.php']],
 ['REQUEST_METHOD','GET'],['REQUEST_URI','/'],['QUERY_STRING','']
]as[$key,$value]){provisionSetup();$_SERVER[$key]=$value;refused(fn()=>G::register(),'noncanonical CLI');check($wpdb->executed===[],'CLI refusal before DB');}
foreach(['WEACT_NEXT_CMS_WRITE_SCOPE=fixture','WEACT_NEXT_CMS_WRITE_PILOT_ALLOW=0','WEACT_STAGE_TEST_ALLOW=0','WEACT_NEXT_CMS_WRITE_PILOT_RUN=b1421946-9047-4c01-b648-994433365967','WEACT_NEXT_CMS_DRAFT_PILOT_RUN=b1421946-9047-4c01-b648-994433365967','WEACT_WORKER_ENABLED=1','WEACT_DEMO=1','WEACT_NEXT_CMS_BRIDGE_ENABLED=0']as$env){provisionSetup();putenv($env);refused(fn()=>G::register(),'CLI environment');check($wpdb->executed===[],'bad environment before DB');}
foreach(['WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE','WEACT_NEXT_CMS_WRITE_PILOT_ALLOW','WEACT_NEXT_CMS_WRITE_PILOT_RUN','WEACT_STAGE_TEST_ALLOW']as$key){provisionSetup();putenv($key);refused(fn()=>G::register(),'missing CLI flag');check($wpdb->executed===[],'missing flag before DB');}
provisionSetup();G::register();refused(fn()=>G::releaseForProvisioning(),'before wp_loaded');check($wpdb->tx===0,'premature release rolls back');
foreach(['init','plugins_loaded','wp_loaded']as$hook){provisionSetup();G::register();if($hook!=='wp_loaded')do_action('wp_loaded');add_action($hook,fn()=>G::releaseForProvisioning());refused(fn()=>do_action($hook),'active startup hook');check($wpdb->tx===0,'active hook rollback');}
foreach(['WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE=cleanup','WEACT_NEXT_CMS_WRITE_PILOT_ALLOW=0','WEACT_STAGE_TEST_ALLOW=0','WEACT_NEXT_CMS_WRITE_PILOT_RUN=b1421946-9047-4c01-b648-994433365967','WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=0']as$env){provisionSetup();G::register();ready();putenv($env);refused(fn()=>G::releaseForProvisioning(),'late CLI context');check($wpdb->tx===0,'late context owned rollback');}
provisionSetup();G::register();ready();$_SERVER['argv'][]='cleanup';refused(fn()=>G::releaseForProvisioning(),'late argument');check($wpdb->tx===0,'late argument rollback');
provisionSetup();G::register();ready();foreach(['WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN','WEACT_NEXT_CMS_DRAFT_PILOT_RUN','WEACT_NEXT_CMS_WRITE_PILOT_RUN']as$key)putenv($key.'=b1421946-9047-4c01-b648-994433365967');refused(fn()=>G::releaseForProvisioning(),'all matching runs switched');check($wpdb->tx===0,'same-shape replacement rollback');
provisionSetup();G::register();$n=count($wpdb->executed);refused(fn()=>$wpdb->query('UPDATE synthetic_fixture SET value=1'),'startup DML');check(array_slice($wpdb->executed,$n)===['ROLLBACK'],'startup DML absent; only owned rollback');ready();refused(fn()=>G::releaseForProvisioning(),'poisoned release');
provisionSetup();$wpdb->tx=1;refused(fn()=>G::register(),'foreign transaction');check(!in_array('ROLLBACK',$wpdb->executed,true),'foreign transaction never rolled back');
foreach(['handle','thread','cache','rollback','detach']as$failure){provisionSetup();G::register();ready();switch($failure){case'handle':$wpdb->dbh=new mysqli;break;case'thread':$thread=12;break;case'cache':$failCache=true;break;case'rollback':$wpdb->breakRollback=true;break;case'detach':$failDetach=true;break;}refused(fn()=>G::releaseForProvisioning(),'CLI '.$failure);}
provisionSetup();G::register();do_action('shutdown');check($wpdb->tx===0,'unused CLI owned rollback');
provisionSetup();G::register();ready();refused(fn()=>do_action('admin_post_weact_cms_session'),'no CLI adminpost handoff');
provisionSetup();G::register();ready();$request=new class{function get_route(){return'/weact/v1/next-cms/detail';}function get_method(){return'GET';}};refused(fn()=>apply_filters('rest_pre_dispatch',null,null,$request),'no CLI REST handoff');
// Entry remains fixed-path and refuses before loading any WordPress/fixture in this DB-free model.
provisionSetup();provisionRefused(fn()=>NextCmsPrivateProvision::execute(),'missing readonly root');check($wpdb->executed===[],'entry refusal before DB');
provisionSetup();$_SERVER['SCRIPT_FILENAME']='/app/tests/php/next-cms-private-provision.php';provisionRefused(fn()=>NextCmsPrivateProvision::execute(),'entry path');check($wpdb->executed===[],'no arbitrary entry');
foreach([false,'','stdout','exec-ram-extra','1']as$channel){provisionSetup('issue_session');if($channel===false)putenv('WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL');else putenv('WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL='.$channel);ob_start();check(NextCmsPrivateProvision::main()===1,'CLI session refused');$printed=ob_get_clean();check($printed==='WEACT_PRIVATE_PROVISION_JSON={"result":"FAIL","code":"SOURCE_UNAVAILABLE","httpValidated":false}'.PHP_EOL,'CLI session fixed secret-free envelope');check($wpdb->executed===[],'CLI session never created');}
provisionSetup();G::register();ready();putenv('WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL=exec-ram');refused(fn()=>G::releaseForProvisioning(),'late private session channel');check($wpdb->tx===0,'session channel replacement rollback');
// Diagnostics are fixed observations, never a raw caught exception or authority.
$failureMethod=new ReflectionMethod(NextCmsPrivateProvision::class,'failure');
$phaseProperty=new ReflectionProperty(NextCmsPrivateProvision::class,'phase');
$guardFailure=new ReflectionProperty(G::class,'failure');
$base=['result'=>'FAIL','code'=>'SOURCE_UNAVAILABLE','httpValidated'=>false];
provisionSetup();putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=1');$guardFailure->setValue(null,null);
provisionRefused(fn()=>NextCmsPrivateProvision::execute(),'diagnostic missing readonly root');
check(($failureMethod->invoke(null)['diagnostic']['phase']??null)==='pre-core','physical pre-core rejection reports fixed phase');
provisionSetup();putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=1');G::register();
refused(fn()=>$wpdb->query('UPDATE synthetic_fixture SET value=1'),'diagnostic actual guard rejection');
$guard=G::diagnostic();check($guard===['stage'=>'readable','reason'=>'verb'],'actual first SQL rejection retained');
foreach(['entry-context','pre-core','bootstrap','post-bootstrap-context','readonly-release','fixture-load','fixture-execute','result-validation','session-validation']as$phase){
 $phaseProperty->setValue(null,$phase);check($failureMethod->invoke(null)===$base+['diagnostic'=>['phase'=>$phase,'readonly'=>$guard]],'fixed phase '.$phase);
}
foreach(['0','true','']as$flag){putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS='.$flag);check($failureMethod->invoke(null)===$base,'diagnostic not exact opt-in');}
putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS');check($failureMethod->invoke(null)===$base,'absent diagnostic unchanged');
putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=1');$phaseProperty->setValue(null,'private-canary');check($failureMethod->invoke(null)===$base,'unknown phase discarded');$phaseProperty->setValue(null,'bootstrap');
foreach([['stage'=>'readable','reason'=>'function','function'=>'version'],['stage'=>'readable','reason'=>'function','function'=>'utc_timestamp'],['stage'=>'readable','reason'=>'function','function'=>'other']]as$value){$guardFailure->setValue(null,$value);check($failureMethod->invoke(null)===$base+['diagnostic'=>['phase'=>'bootstrap','readonly'=>$value]],'known public function classification');}
foreach([[],['stage'=>'private-canary','reason'=>'verb'],['stage'=>'readable','reason'=>'private-canary'],['stage'=>'readable','reason'=>'function','function'=>'private-canary'],['stage'=>'readable','reason'=>'verb','function'=>'version'],['stage'=>'readable','reason'=>'verb','sql'=>'private-canary'],['stage'=>0,'reason'=>'verb']]as$value){$guardFailure->setValue(null,$value);$safe=$failureMethod->invoke(null);check($safe===$base,'malformed guard diagnostic retains generic base');check(!str_contains(json_encode($safe),'private-canary'),'private diagnostic canary never reflected');}
// main() catches Throwable itself, before PHP's global uncaught handler.
provisionSetup();putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=1');$guardFailure->setValue(null,['stage'=>'finish','reason'=>'transaction']);$_SERVER['SCRIPT_FILENAME']='invalid';
$uncaughtCalled=false;set_exception_handler(static function(Throwable $ignored)use(&$uncaughtCalled):void{$uncaughtCalled=true;});
ob_start();$exit=NextCmsPrivateProvision::main();$safe=ob_get_clean();restore_exception_handler();
check($exit===1&&!$uncaughtCalled,'caught callback failure does not invoke uncaught handler');
check($safe==='WEACT_PRIVATE_PROVISION_JSON='.json_encode($base+['diagnostic'=>['phase'=>'entry-context','readonly'=>['stage'=>'finish','reason'=>'transaction']]]).PHP_EOL,'main catch exact fixed diagnostic');
putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS');
echo 'Private CMS provisioning '.$checks." assertions passed\n";
