<?php
declare(strict_types=1);
namespace {
$demoScopeRows=[];$scopeUpdates=0;$failScopeWrite=false;$denyCreatedDetail=false;
function metadata_exists($type,$id,$key){return$type==='user'&&$key==='_weact_next_cms_demo_scope'&&array_key_exists($id,$GLOBALS['demoScopeRows']);}
function update_user_meta($id,$key,$value,$previous){$GLOBALS['scopeUpdates']++;if($GLOBALS['failScopeWrite']||$key!=='_weact_next_cms_demo_scope'||($GLOBALS['demoScopeRows'][$id]??null)!==[$previous])return false;$GLOBALS['demoScopeRows'][$id]=[$value];return true;}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsDemoScope.php';
require __DIR__.'/next-cms-create.php';
}
namespace Weact {class CmsCategory {static function category(\WP_Post $p){return \get_post_meta($p->ID,'_weact_board_tab',true);}}}
namespace {
use Weact\CmsCreate as C;
use Weact\CmsDemoScope as S;
$base=$checks;$oldId=$id;$oldUuid=$meta[$oldId]['_weact_public_id'];
$scope=['version'=>1,'actor'=>7,'run'=>$grant['run'],'expiresAt'=>time()+1800,'resources'=>['stories.rescue'=>[$oldId=>$oldUuid]]];$demoScopeRows[7]=[$scope];
$new=$input;$new['mutationId']='e1421946-9047-4c01-b648-994433365967';$new['title']='새 테스트 소식';
$made=C::create($new);
check(is_array($made),'scoped creation must return its readable new draft, not commit then 404');
$madeId=(int)substr($made['id'],3);$madeUuid=$meta[$madeId]['_weact_public_id'];
check(S::allowsPost($posts[$madeId],'stories.rescue'),'same actor can reopen assigned new owner');
check($demoScopeRows[7][0]['resources']['stories.rescue']===[$oldId=>$oldUuid,$madeId=>$madeUuid],'preserve exact prior allowlist and append only created UUID');
check($scopeUpdates===1,'one scope CAS inside creation');
check(C::create($new)['id']===$made['id']&&$scopeUpdates===1,'receipt replay keeps one owner and one scope update');
check($posts[$oldId]->post_title==='나중에 수정','previous authored content unchanged');
function state(){return serialize([$GLOBALS['posts'],$GLOBALS['meta'],$GLOBALS['options'],$GLOBALS['revisions'],$GLOBALS['wpdb']->projections,$GLOBALS['demoScopeRows']]);}
$next=$new;$next['mutationId']='f1421946-9047-4c01-b648-994433365967';
foreach(['failCommit','failScopeWrite','denyCreatedDetail']as$flag){$before=state();if($flag==='failCommit')$wpdb->failCommit=true;else$GLOBALS[$flag]=true;$failure=C::create($next);if($flag==='failCommit')$wpdb->failCommit=false;else$GLOBALS[$flag]=false;check($failure instanceof WP_Error,'failed scoped phase returns fixed error '.$flag);check(state()===$before,'rollback owner, revision, projection, receipt and scope together '.$flag);}
$before=state();$demoScopeRows[7][0]['expiresAt']=1;$expiredState=state();check(C::create($next) instanceof WP_Error,'expired scope cannot be widened');check(state()===$expiredState,'expired scope failure leaves no allocated owner');$demoScopeRows[7][0]['expiresAt']=$scope['expiresAt'];
check(in_array([7,'user_meta'],$evicted,true),'rollback evicts actor scope metadata cache');
echo 'Scoped CMS creation '.($checks-$base)." assertions passed\n";
}
