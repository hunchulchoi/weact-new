<?php
declare(strict_types=1);
/** Test-owned account only. Never edit an existing real account or content. */
if(wp_get_environment_type()!=='staging' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $GLOBALS['wpdb']->prefix!=='weactnew_')throw new RuntimeException('Fixture scope rejected');
$mode=getenv('WEACT_CMS_FIXTURE_MODE');
if($mode==='create'){
    $login='nextcms_cp55_'.bin2hex(random_bytes(8));
    $id=wp_insert_user(['user_login'=>$login,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$login.'@example.invalid','display_name'=>'Next CMS 검증 운영자','role'=>'weact_client']);
    if(is_wp_error($id))throw new RuntimeException('Fixture creation failed');
    update_user_meta($id,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true]]]);
    $expiry=time()+600;$token=WP_Session_Tokens::get_instance($id)->create($expiry);
    $otherId=null;foreach(get_posts(['post_type'=>'weact_story','post_status'=>'publish','numberposts'=>1000])as$p)if(\Weact\CmsCategory::category($p)==='press'){$otherId=$p->ID;break;}
    echo json_encode(['nativeEditCap'=>user_can($id,'edit_weact_contents'),'otherPostId'=>$otherId,'id'=>$id,'login'=>$login,'cookieName'=>LOGGED_IN_COOKIE,'cookieValue'=>wp_generate_auth_cookie($id,$expiry,'logged_in',$token)],JSON_THROW_ON_ERROR);
}else{
    $id=filter_var(getenv('WEACT_CMS_FIXTURE_ID'),FILTER_VALIDATE_INT);$login=getenv('WEACT_CMS_FIXTURE_LOGIN');$user=$id?get_userdata($id):false;
    if(!$user || !is_string($login) || !preg_match('/^nextcms_cp55_[0-9a-f]{16}$/D',$login) || $user->user_login!==$login)throw new RuntimeException('Fixture ownership rejected');
    if($mode==='disable')update_user_meta($id,'_weact_client_disabled','1');
    elseif($mode==='enable')delete_user_meta($id,'_weact_client_disabled');
    elseif($mode==='revoke')WP_Session_Tokens::get_instance($id)->destroy_all();
    elseif($mode==='cleanup'){require_once ABSPATH.'wp-admin/includes/user.php';if(!wp_delete_user($id))throw new RuntimeException('Fixture cleanup failed');}
    else throw new RuntimeException('Fixture mode rejected');
    echo json_encode(['mode'=>$mode,'ok'=>true],JSON_THROW_ON_ERROR);
}
