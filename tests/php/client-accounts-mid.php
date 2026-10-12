<?php
declare(strict_types=1);
// Real pinned WordPress meta.php, entirely in-memory DB; no network or users.
define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');
class WP_User{public function __construct(public int $ID,public array $roles){} }
class MetaDb{
    public string $prefix='weactnew_',$usermeta='weactnew_usermeta';public array $rows=[];public int $writes=0;
    function prepare($sql,...$args){foreach($args as$a)$sql=preg_replace('/%d/',(string)(int)$a,$sql,1);return$sql;}
    function get_row($sql){preg_match('/WHERE umeta_id =?\s*([0-9]+)/',$sql,$m);$r=$this->rows[(int)($m[1]??0)]??false;return is_object($r)?clone$r:$r;}
    function update($table,$data,$where,...$unused){$id=$where['umeta_id'];if(!isset($this->rows[$id]))return false;$this->writes++;foreach($data as$k=>$v)$this->rows[$id]->$k=$v;return 1;}
    function delete($table,$where){$id=$where['umeta_id'];if(!isset($this->rows[$id]))return false;$this->writes++;unset($this->rows[$id]);return 1;}
}
$wpdb=new MetaDb();$actor=2;$users=[1=>new WP_User(1,['administrator']),2=>new WP_User(2,['weact_client'])];$filters=[];
function add_filter($hook,$callback,$priority=10,$accepted=1){global$filters;$filters[$hook][$priority][]=[$callback,$accepted];}
function has_filter($hook){global$filters;return!empty($filters[$hook]);}
function apply_filters($hook,$value,...$args){global$filters;$callbacks=$filters[$hook]??[];ksort($callbacks);foreach($callbacks as$list)foreach($list as[$fn,$count])$value=$fn(...array_slice([$value,...$args],0,$count));return$value;}
function add_action(...$a){}function do_action(...$a){}function wp_cache_delete(...$a){}function clean_user_cache(...$a){}
function wp_get_current_user(){global$users,$actor;return$users[$actor]??new WP_User(0,[]);}function get_current_user_id(){return wp_get_current_user()->ID;}
function get_userdata($id){global$users;return$users[$id]??false;}function user_can($u,$cap){return$cap==='manage_options' && $u->roles===['administrator'];}
function get_user_by($field,$id){return$field==='id'?get_userdata($id):false;}
function sanitize_key($s){return preg_replace('/[^a-z0-9_\-]/','',strtolower($s));}
function maybe_serialize($v){return is_array($v)||is_object($v)?serialize($v):$v;}function maybe_unserialize($v){return$v;}
require '/usr/src/wordpress/wp-includes/meta.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientPolicy.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientAccounts.php';
\Weact\ClientAccounts::register();$checks=0;
function check($ok,$label){global$checks;$checks++;if(!$ok)throw new RuntimeException($label);}
function row($id,$owner,$key){global$wpdb;$wpdb->rows[$id]=(object)['umeta_id'=>$id,'user_id'=>$owner,'meta_key'=>$key,'meta_value'=>'original'];}
$keys=[\Weact\ClientPolicy::META,'_weact_client_disabled','_weact_client_audit','weactnew_capabilities','weactnew_user_level'];
// RED reproduces actual core's independent by-mid path before registration fix.
row(100,2,$keys[0]);$before=$wpdb->writes;
check(update_metadata_by_mid('user',100,'attacker')===false && $wpdb->writes===$before,'Core by-mid policy update must be denied');
check(isset($filters['update_user_metadata_by_mid'][PHP_INT_MAX],$filters['delete_user_metadata_by_mid'][PHP_INT_MAX]),'Both by-mid hooks registered last');
foreach([1,2]as$owner)foreach($keys as$key){
    row(100,$owner,$key);$before=$wpdb->writes;
    check(update_metadata_by_mid('user',100,'attacker')===false,'Protected old key update denied');
    check(update_metadata_by_mid('user',100,'attacker','nickname')===false,'Protected old key cannot be renamed away');
    check(delete_metadata_by_mid('user',100)===false,'Protected old key delete denied');
    check($wpdb->writes===$before && $wpdb->rows[100]->meta_value==='original','Protected row and owner preserved');
    row(101,$owner,'nickname');$before=$wpdb->writes;
    check(update_metadata_by_mid('user',101,'attacker',$key)===false && $wpdb->writes===$before,'Ordinary row cannot become a protected key');
}
foreach($keys as$key){row(100,2,strtoupper($key));row(101,2,'nickname');
    check(update_metadata_by_mid('user',100,'attacker')===false,'Protected key casing cannot bypass old key fence');
    check(delete_metadata_by_mid('user',100)===false,'Protected key casing cannot bypass delete fence');
    check(update_metadata_by_mid('user',101,'attacker',strtoupper($key))===false,'Protected key casing cannot bypass new key fence');
    check(\Weact\ClientAccounts::protectedMeta(null,2,strtoupper($key),'attacker')===false,'Ordinary hook protected key casing cannot bypass fence');
}
// An earlier plugin's true short-circuit cannot authorize protected operations.
add_filter('update_user_metadata_by_mid',static fn()=>true,1,4);
add_filter('delete_user_metadata_by_mid',static fn()=>true,1,2);
foreach($keys as$key){row(100,2,$key);
    check(update_metadata_by_mid('user',100,'attacker')===false,'Earlier true cannot authorize protected update');
    check(delete_metadata_by_mid('user',100)===false,'Earlier true cannot authorize protected delete');
}
unset($filters['update_user_metadata_by_mid'][1],$filters['delete_user_metadata_by_mid'][1]);
// Filtered metadata reads cannot disguise the canonical database row.
row(100,1,$keys[0]);
add_filter('get_user_metadata_by_mid',static fn($v,$mid)=>(object)['umeta_id'=>$mid,'user_id'=>2,'meta_key'=>'nickname','meta_value'=>'original'],1,2);
check(update_metadata_by_mid('user',100,'attacker')===false,'Spoofed metadata read cannot hide protected key');
check(delete_metadata_by_mid('user',100)===false,'Spoofed metadata read cannot hide protected owner');
unset($filters['get_user_metadata_by_mid']);
$malformed=[false,(object)['umeta_id'=>999,'user_id'=>2,'meta_key'=>'nickname'],
    (object)['umeta_id'=>100,'user_id'=>999,'meta_key'=>'nickname'],
    (object)['umeta_id'=>100,'user_id'=>'2oops','meta_key'=>'nickname'],
    (object)['umeta_id'=>100,'user_id'=>true,'meta_key'=>'nickname'],
    (object)['umeta_id'=>100,'user_id'=>2,'meta_key'=>[]],
    (object)['umeta_id'=>100,'meta_key'=>'nickname'],(object)['umeta_id'=>100,'user_id'=>2]];
foreach($malformed as$r){$wpdb->rows[100]=$r;$before=$wpdb->writes;
    check(update_metadata_by_mid('user',100,'attacker')===false,'Unknown or malformed by-mid update target fails closed');
    check(delete_metadata_by_mid('user',100)===false,'Unknown or malformed by-mid delete target fails closed');
    check($wpdb->writes===$before,'Unknown target never writes');
}
row(100,2,'nickname');
foreach([null,true,0,-1,'2oops','1e2','100.0',[],PHP_INT_MAX.'0']as$bad){
    check(apply_filters('update_user_metadata_by_mid',null,$bad,'attacker',false)===false,'Invalid metadata ID rejected');
    check(apply_filters('delete_user_metadata_by_mid',null,$bad)===false,'Invalid delete metadata ID rejected');
}
foreach([null,true,[],12]as$bad)check(update_metadata_by_mid('user',100,'attacker',$bad)===false,'Invalid new metadata key rejected');
row(100,2,'nickname');check(update_metadata_by_mid('user',100,'safe')===true,'Ordinary client metadata update remains supported');
check(delete_metadata_by_mid('user',100)===true,'Ordinary client metadata delete remains supported');
$actor=0;foreach($keys as$key){row(100,2,$key);check(update_metadata_by_mid('user',100,'attacker')===false,'Unauthenticated protected mid update denied');}
$actor=1;foreach($keys as$key){row(100,2,$key);
    check(update_metadata_by_mid('user',100,'developer')===true,'Developer protected maintenance supported');
    check(delete_metadata_by_mid('user',100)===true,'Developer protected deletion supported');
}
foreach($malformed as$r){$wpdb->rows[100]=$r;
    check(update_metadata_by_mid('user',100,'developer')===false,'Developer cannot bypass unresolved update target');
    check(delete_metadata_by_mid('user',100)===false,'Developer cannot bypass unresolved delete target');
}
row(100,2,$keys[0]);add_filter('update_user_metadata_by_mid',static fn()=>false,1,4);
check(update_metadata_by_mid('user',100,'developer')===false,'Explicit earlier denial preserved for developer');
echo "Client accounts native metadata assertions passed: $checks\n";
