<?php
declare(strict_types=1);
/** Short-lived actor-owned draft fixtures only. Secrets are captured in the test process, never logged. */
if(wp_get_environment_type()!=='staging' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $GLOBALS['wpdb']->prefix!=='weactnew_')throw new RuntimeException('Fixture scope rejected');
$mode=getenv('WEACT_CMS_FIXTURE_MODE');global $wpdb;
if($mode==='create'){
    $login='nextcms_cp56_'.bin2hex(random_bytes(8));$run=wp_generate_uuid4();
    $id=wp_insert_user(['user_login'=>$login,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$login.'@example.invalid','display_name'=>'Next 저장 검증 운영자','role'=>'weact_client']);
    if(is_wp_error($id))throw new RuntimeException('Fixture actor failed');
    $post=0;
    try {
        update_user_meta($id,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>true]]]);
        $post=wp_insert_post(wp_slash(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$id,'post_title'=>'CP56 테스트 초안','post_content'=>'<p>보존할 원문</p>']),true);
        if(is_wp_error($post))throw new RuntimeException('Fixture draft failed');
        update_post_meta($post,'_weact_board_tab','rescue');update_post_meta($post,'_weact_next_cms_fixture_run',$run);
        $expiry=time()+900;$token=WP_Session_Tokens::get_instance($id)->create($expiry);
        echo json_encode(['id'=>$id,'login'=>$login,'postId'=>$post,'run'=>$run,'nativeEditCap'=>user_can($id,'edit_weact_contents'),'publicId'=>get_post_meta($post,'_weact_public_id',true),'cookieName'=>LOGGED_IN_COOKIE,'cookieValue'=>wp_generate_auth_cookie($id,$expiry,'logged_in',$token)],JSON_THROW_ON_ERROR);
    }catch(Throwable $e){if(is_int($post) && $post>0)wp_delete_post($post,true);require_once ABSPATH.'wp-admin/includes/user.php';wp_delete_user($id);throw new RuntimeException('Fixture setup failed');}
    return;
}
$id=filter_var(getenv('WEACT_CMS_FIXTURE_ID'),FILTER_VALIDATE_INT);$postId=filter_var(getenv('WEACT_CMS_FIXTURE_POST_ID'),FILTER_VALIDATE_INT);$login=getenv('WEACT_CMS_FIXTURE_LOGIN');$run=getenv('WEACT_CMS_FIXTURE_RUN');
$user=$id?get_userdata($id):false;$post=$postId?get_post($postId):null;
if(!$user || !is_string($login) || !preg_match('/^nextcms_cp56_[a-f0-9]{16}$/D',$login) || $user->user_login!==$login || !$post instanceof WP_Post || $post->post_type!=='weact_story' || (int)$post->post_author!==$id || get_post_meta($postId,'_weact_next_cms_fixture_run',true)!==$run)throw new RuntimeException('Fixture ownership rejected');
if($mode==='inspect'){
    $revisions=wp_get_post_revisions($postId);$bodies=array_map(static fn($r)=>hash('sha256',$r->post_content),array_values($revisions));
    $projection=$wpdb->get_row($wpdb->prepare("SELECT title,body_html,publication_status FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",get_post_meta($postId,'_weact_public_id',true)),ARRAY_A);
    echo json_encode(['originalBodyHash'=>is_array($snapshot=get_post_meta($postId,'_weact_next_cms_original_snapshot',true))?hash('sha256',$snapshot['html']):null,'bodyHash'=>hash('sha256',$post->post_content),'revisionHashes'=>$bodies,'revisionCount'=>count($revisions),'counter'=>(int)get_post_meta($postId,'_weact_next_cms_version',true),'receiptCount'=>count((array)get_post_meta($postId,'_weact_next_cms_mutation_receipts',true)),
        'projectionMatches'=>$projection && $projection['title']===$post->post_title && $projection['body_html']===$post->post_content && $projection['publication_status']==='draft','version'=>\Weact\CmsBridge::version($post)],JSON_THROW_ON_ERROR);
}elseif($mode==='native-guard'){
    wp_set_current_user($id);$updated=wp_update_post(['ID'=>$postId,'post_title'=>'Native bypass'],true);
    echo json_encode(['blocked'=>is_wp_error($updated)],JSON_THROW_ON_ERROR);
}elseif($mode==='revoke-edit'){
    update_user_meta($id,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>false]]]);echo '{"ok":true}';
}elseif(in_array($mode,['connection-fault','receipt-fault','policy-race','token-race'],true)){
    // Direct service fault tests use a fresh real logged-in session, still owned by this fixture actor.
    $expiry=time()+300;$token=WP_Session_Tokens::get_instance($id)->create($expiry);
    $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($id,$expiry,'logged_in',$token);wp_set_current_user($id);
    if(!\Weact\CmsMutation::enabled())throw new RuntimeException('Fixture writer required');
    $beforeVersion=\Weact\CmsBridge::version($post);$created=[];$hit=false;$tokens=get_user_meta($id,'session_tokens',true);
    $track=static function($revisionId,$revision)use($postId,&$created){if($revision->post_type==='revision' && (int)$revision->post_parent===$postId)$created[]=(int)$revisionId;};
    add_action('wp_insert_post',$track,1000,2);
    $fault=static function($sql)use($mode,$postId,$id,$wpdb,&$hit){
        if($hit)return$sql;
        if($mode==='connection-fault' && preg_match('/^UPDATE `?'.preg_quote($wpdb->posts,'/').'`? /i',$sql)){$hit=true;mysqli_close($wpdb->dbh);}
        elseif($mode==='receipt-fault' && preg_match('/^(INSERT|UPDATE) /i',$sql) && str_contains($sql,'_weact_next_cms_mutation_receipts')){$hit=true;throw new RuntimeException('Injected metadata fault');}
        elseif(in_array($mode,['policy-race','token-race'],true) && str_contains($sql,'FOR UPDATE')){
            $hit=true;$other=new wpdb(DB_USER,DB_PASSWORD,DB_NAME,DB_HOST);$other->suppress_errors(true);
            $value=serialize(['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>false]]]);
            if(($mode==='token-race'?$other->query($other->prepare("DELETE FROM {$wpdb->usermeta} WHERE user_id=%d AND meta_key='session_tokens'",$id)):$other->query($other->prepare("UPDATE {$wpdb->usermeta} SET meta_value=%s WHERE user_id=%d AND meta_key='_weact_client_permissions'",$value,$id)))===false)throw new RuntimeException('Fixture race injection failed');
            $other->close();
        }
        return$sql;
    };
    add_filter('query',$fault,100);
    $result=\Weact\CmsMutation::save(['id'=>'wp:'.$postId,'resource'=>'stories.rescue','version'=>$beforeVersion,'title'=>'Fault-test title','html'=>'<p>Fault-test body</p>','category'=>'rescue','intent'=>'draft','mutationId'=>wp_generate_uuid4()]);
    remove_filter('query',$fault,100);remove_action('wp_insert_post',$track,1000);
    if($mode==='connection-fault')$wpdb->db_connect(false);
    clean_post_cache($postId);wp_cache_delete($postId,'post_meta');
    $unchanged=\Weact\CmsBridge::version(get_post($postId))===$beforeVersion;
    $evicted=true;foreach($created as$revisionId)if(get_post($revisionId)!==null)$evicted=false;
    if($mode==='token-race')update_user_meta($id,'session_tokens',$tokens);
    if($mode==='policy-race')update_user_meta($id,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>true]]]);
    echo json_encode(['injected'=>$hit,'status'=>is_wp_error($result)?($result->get_error_data()['status']??null):200,'unchanged'=>$unchanged,'rolledBackRevisionsEvicted'=>$evicted],JSON_THROW_ON_ERROR);
}elseif($mode==='cleanup'){
    $uuid=get_post_meta($postId,'_weact_public_id',true);
    if(!wp_delete_post($postId,true))throw new RuntimeException('Fixture draft cleanup failed');
    if($wpdb->delete($wpdb->prefix.'weact_contents',['public_id'=>$uuid,'author_ref'=>'wp:'.$id])===false)throw new RuntimeException('Fixture projection cleanup failed');
    require_once ABSPATH.'wp-admin/includes/user.php';if(!wp_delete_user($id))throw new RuntimeException('Fixture actor cleanup failed');
    echo '{"ok":true}';
}else throw new RuntimeException('Fixture mode rejected');
