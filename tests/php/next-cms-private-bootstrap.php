<?php
declare(strict_types=1);
namespace {
$checks=0;$hooks=[];$writes=[];$roles=[];$users=[];$registeredTypes=[];$wpdb=(object)['prefix'=>'weactnew_'];$environment='staging';
if(getenv('WEACT_BOOTSTRAP_TEST_CRON')!=='missing')define('DISABLE_WP_CRON',getenv('WEACT_BOOTSTRAP_TEST_CRON')==='false'?false:(getenv('WEACT_BOOTSTRAP_TEST_CRON')==='string'?'1':true));
class WP_User {public array $roles=['weact_client'];public string $display_name='wrong original label';public function __construct(public int $ID){}public function set_role($role){$GLOBALS['writes'][]='existing-role';$this->roles=[$role];}}
class Role {public array $caps=['read'=>true];public function has_cap($cap){return isset($this->caps[$cap]);}public function add_cap($cap){$this->caps[$cap]=true;$GLOBALS['writes'][]='role-cap';}}
class WP_Query {public int $found_posts=0;public function __construct($query){}}
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
function add_action($hook,$callback,$priority=10,$args=1){$GLOBALS['hooks'][$hook][$priority][]=$callback;}
function add_filter($hook,$callback,$priority=10,$args=1){add_action($hook,$callback,$priority,$args);}
function remove_action($hook,$callback,$priority=10){foreach($GLOBALS['hooks'][$hook][$priority]??[]as$i=>$value)if($value===$callback){unset($GLOBALS['hooks'][$hook][$priority][$i]);return true;}return false;}
function has_action($hook,$callback){foreach($GLOBALS['hooks'][$hook]??[]as$priority=>$values)foreach($values as$value)if($value===$callback)return$priority;return false;}
function do_action($hook){$priorities=array_keys($GLOBALS['hooks'][$hook]??[]);sort($priorities);foreach($priorities as$priority)foreach($GLOBALS['hooks'][$hook][$priority]??[]as$cb)call_user_func($cb);}
function wp_get_environment_type(){return$GLOBALS['environment'];}
function get_role($role){return$GLOBALS['roles'][$role]??null;}
function add_role($role,$label,$caps){$GLOBALS['writes'][]='role-option';$GLOBALS['roles'][$role]=new Role();return$GLOBALS['roles'][$role];}
function get_user_by($key,$value){return$GLOBALS['users'][$value]??false;}
function wp_insert_user($input){$GLOBALS['writes'][]='demo-create';return 12;}
function wp_update_user($input){$GLOBALS['writes'][]='demo-profile';return$input['ID'];}
function wp_generate_password(...$args){return'synthetic';}
function is_wp_error($value){return false;}
function register_post_type($type,$args){$GLOBALS['registeredTypes'][]=$type;}
function register_post_meta(...$args){}
function get_posts(...$args){return[];}
function did_action($hook){return 0;}
function fixtureEnv():void {putenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW');putenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN');foreach(['WEACT_NEXT_CMS_PRIVATE_FIXTURE'=>'1','WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN'=>'a1421946-9047-4c01-b648-994433365967','WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN'=>'http://127.0.0.1:18082','WEACT_NEXT_CMS_WRITE_SCOPE'=>'fixture','WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1','WEACT_DATA_SCOPE'=>'weact-new','WEACT_WORKER_ENABLED'=>'0','WEACT_DEMO'=>'0','WEACT_SEARCH_HTTP_SERVE_ALLOW'=>'0']as$key=>$value)putenv($key.'='.$value);$GLOBALS['environment']='staging';$GLOBALS['wpdb']->prefix='weactnew_';}
function resetHooks():void {$GLOBALS['hooks']=$GLOBALS['writes']=$GLOBALS['registeredTypes']=[];$GLOBALS['roles']=['administrator'=>new Role(),'weact_operator'=>new Role()];$GLOBALS['users']=['weact-admin1'=>new WP_User(10)];Weact\AdminChrome::register();Weact\DemoLogin::register();Weact\Cms::register();Weact\CmsVisibility::register();Weact\CmsEffects::register();}
}
namespace Weact {class CmsMutation {static function enabled(){return getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture';}}}
namespace {
foreach(['AdminChrome','DemoLogin','Cms','CmsVisibility','CmsEffects']as$class)require __DIR__.'/../../wp-content/plugins/weact-core/src/'.$class.'.php';
resetHooks();putenv('WEACT_DEMO');do_action('init');check(count($writes)>0,'actual original init can change customer roles/accounts');check(in_array('demo-profile',$writes,true)&&in_array('demo-create',$writes,true)&&in_array('role-cap',$writes,true),'three real automatic write paths reproduce');
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsPrivateFixtureBootstrap.php';
use Weact\CmsPrivateFixtureBootstrap as G;
if(getenv('WEACT_BOOTSTRAP_TEST_CRON')!==false){fixtureEnv();try{G::register(true);check(false,'invalid cron accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','missing/false/nonboolean cron refused');}echo "Private cron guard passed\n";exit;}
resetHooks();fixtureEnv();check(G::register(true),'clone guard registered');do_action('plugins_loaded');do_action('init');check($writes===[],'private clone suppresses known automatic native writes');check($registeredTypes===['weact_page','weact_story'],'CMS native types still registered');
foreach([['Weact\\AdminChrome','ensureRole',5],['Weact\\DemoLogin','ensureUsers',20],['Weact\\Cms','grantRoles',20],['Weact\\CmsVisibility','reconcile',30],['Weact\\CmsEffects','reconcile',31]]as[$class,$method,$priority])check(has_action('init',[$class,$method])===false,'exact callback removed '.$method);
check(has_action('save_post',['Weact\\Cms','syncPost'])===30,'CMS explicit save projection hook retained');check(has_action('rest_api_init',['not-present','irrelevant'])===false,'no endpoint fabricated');
resetHooks();putenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE');check(G::register()===false,'normal runtime absent flag unchanged');putenv('WEACT_DEMO');do_action('init');check(count($writes)>0,'ordinary customer registration behavior unchanged');
foreach(['','0','2','true']as$flag){resetHooks();fixtureEnv();putenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE='.$flag);try{G::register(true);check(false,'bad required flag accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','required flag fixed error');}check($writes===[],'configuration refusal executes no init writes');}
foreach(['WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN'=>'bad-secret-run','WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN'=>'https://weact-new.devfor.link','WEACT_NEXT_CMS_WRITE_SCOPE'=>'disabled','WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'0','WEACT_DATA_SCOPE'=>'customer','WEACT_WORKER_ENABLED'=>'1','WEACT_DEMO'=>'1','WEACT_SEARCH_HTTP_SERVE_ALLOW'=>'1']as$key=>$value){resetHooks();fixtureEnv();putenv($key.'='.$value);try{G::register(true);check(false,'bad config accepted '.$key);}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','generic config error '.$key);}check($writes===[],'rejected before callbacks '.$key);}
foreach(['environment','prefix']as$change){resetHooks();fixtureEnv();if($change==='environment')$environment='production';else$wpdb->prefix='wp_';try{G::register(true);check(false,'bad native context accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','native context failed closed');}}
resetHooks();fixtureEnv();G::register(true);putenv('WEACT_DEMO=1');try{do_action('plugins_loaded');check(false,'late config accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','late configuration abort');}check($writes===[],'late plugins_loaded guard before native init writes');
resetHooks();fixtureEnv();G::register(true);do_action('plugins_loaded');putenv('WEACT_WORKER_ENABLED=1');try{do_action('init');check(false,'late init config accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','late init config abort');}check($writes===[],'init guard abort before callbacks');
resetHooks();fixtureEnv();G::register(true);G::register(true);do_action('plugins_loaded');do_action('init');check($writes===[],'repeated registration safe');
resetHooks();fixtureEnv();G::register(true);add_action('init',static function(){$GLOBALS['writes'][]='unrelated-plugin';},15);do_action('plugins_loaded');do_action('init');check($writes===['unrelated-plugin'],'guard does not pretend to suppress arbitrary plugin writes');
resetHooks();fixtureEnv();define('ABSPATH','/app/');define('WP_PLUGIN_DIR',__DIR__.'/../../wp-content/plugins');try{require __DIR__.'/../../scripts/fixtures/next-cms-private-bootstrap.php';check(false,'MU entry missing pre-core readonly prerequisites accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','actual MU entry requires pre-core readonly prerequisites');}
resetHooks();putenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE');try{require __DIR__.'/../../scripts/fixtures/next-cms-private-bootstrap.php';check(false,'clone entry missing flag accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','MU entry required even when optional import inert');}

function draftPilotEnv():void {fixtureEnv();putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');putenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1');putenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN='.getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN'));}
resetHooks();draftPilotEnv();check(G::register(true),'dedicated disabled draft pilot registers');do_action('plugins_loaded');do_action('init');check($writes===[],'draft pilot prunes all known startup writes');check($registeredTypes===['weact_page','weact_story'],'draft pilot still registers CMS types');check(has_action('save_post',['Weact\\Cms','syncPost'])===30,'pilot explicit content projection retained');

foreach(['WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=0','WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=true','WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=2','WEACT_NEXT_CMS_DRAFT_PILOT_RUN=bad','WEACT_NEXT_CMS_DRAFT_PILOT_RUN=A1421946-9047-4c01-b648-994433365967','WEACT_NEXT_CMS_DRAFT_PILOT_RUN=b1421946-9047-4c01-b648-994433365967']as$env){resetHooks();draftPilotEnv();putenv($env);try{G::register(true);check(false,'invalid pilot accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','invalid pilot generic refusal');}check($writes===[],'invalid pilot no startup writes');}
foreach(['WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW','WEACT_NEXT_CMS_DRAFT_PILOT_RUN']as$key){resetHooks();draftPilotEnv();putenv($key);try{G::register(true);check(false,'absent pilot accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','absent pilot generic refusal');}}
foreach(['WEACT_NEXT_CMS_WRITE_SCOPE=fixture','WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=0','WEACT_NEXT_CMS_DRAFT_PILOT_RUN=b1421946-9047-4c01-b648-994433365967']as$env){
 foreach(['plugins_loaded','init']as$boundary){resetHooks();draftPilotEnv();G::register(true);if($boundary==='init')do_action('plugins_loaded');putenv($env);try{do_action($boundary);check(false,'late pilot transition accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','late pilot/mode generic refusal');}check($writes===[],'late pilot/mode executes no callback writes');}
}
resetHooks();fixtureEnv();putenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1');putenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN=unused-legacy');check(G::register(true),'legacy fixture remains independent of pilot flags');do_action('plugins_loaded');do_action('init');check($writes===[],'legacy fixture pruning unchanged');
resetHooks();fixtureEnv();G::register(true);putenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1');try{do_action('plugins_loaded');check(false,'unused flag change accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','even legacy snapshot pins unused pilot fields');}
resetHooks();draftPilotEnv();G::register(true);$other='b1421946-9047-4c01-b648-994433365967';putenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN='.$other);putenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN='.$other);try{do_action('plugins_loaded');check(false,'matching late changed runs accepted');}catch(RuntimeException $error){check($error->getMessage()==='Private CMS fixture bootstrap refused','same new pair cannot replace captured run');}
echo 'Private CMS fixture bootstrap '.$checks." assertions passed\n";
}
