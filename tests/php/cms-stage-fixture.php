<?php
// Root-owned stage test fixture. Never print credentials except captured fixture JSON.
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID');
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1'
    || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $wpdb->prefix!=='weactnew_'
    || !preg_match('/^[0-9a-f-]{36}$/D',$run?:''))throw new RuntimeException('Explicit CMS stage scope required');
$tag='cms-test-'.substr(str_replace('-','',$run),0,16);$key='weact_fixture_'.$tag;
$mode=getenv('WEACT_TEST_MODE')?:'setup';
if($mode==='board-mark'){
    $state=get_option($key);$user=$state?get_user_by('id',$state['user_id']):null;
    if(!$user || $user->user_login!==$tag || !array_key_exists('board_original',$state))throw new RuntimeException('CMS board fixture ownership mismatch');
    $value=\Weact\CmsBoard::sanitize(json_decode(getenv('WEACT_TEST_BOARD_LAYOUTS')?:'null',true));
    $state['board_owned_values'][]=$value;update_option($key,$state,false);echo "CMS board fixture change marked\n";return;
}
if($mode==='cleanup'){
    $state=get_option($key);if(!$state){echo "CMS fixture already clean\n";return;}
    $user=get_user_by('id',$state['user_id']);
    if(!$user || $user->user_login!==$tag)throw new RuntimeException('CMS fixture user ownership mismatch');
    foreach($state['posts'] as$id){
        $post=get_post($id);if(!$post)continue;
        if((int)$post->post_author!==$state['user_id'] || get_post_meta($id,'_weact_fixture_tag',true)!==$tag)throw new RuntimeException('CMS fixture post ownership mismatch');
    }
    $attachments=get_posts(['post_type'=>'attachment','post_status'=>['inherit','trash'],'author'=>$state['user_id'],'numberposts'=>100]);
    foreach($attachments as$attachment){
        if((int)$attachment->post_author!==$state['user_id'] || !str_starts_with($attachment->post_title,$tag))throw new RuntimeException('CMS fixture attachment ownership mismatch');
        $manifest=get_post_meta($attachment->ID,\Weact\CmsMedia::META,true);
        if($manifest){
            $store=new \Weact\Storage();
            foreach($manifest['variants'] as$v)$store->delete('derivatives',$v['key']);
            $store->delete('originals',$manifest['original']['key']);
        }
        wp_delete_attachment($attachment->ID,true);
    }
    foreach($state['posts'] as$id){
        $uuid=get_post_meta($id,'_weact_public_id',true);
        $row=$uuid?$wpdb->get_row($wpdb->prepare("SELECT id,author_ref,slug FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid),ARRAY_A):null;
        if($row && ($row['author_ref']!=='wp:'.$state['user_id'] || $row['slug']!=='cms-'.$uuid))throw new RuntimeException('CMS fixture read model ownership mismatch');
        if($row){
            foreach(['animal_content','content_media','external_links'] as$table)if((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_$table WHERE content_id=%d",$row['id'])))throw new RuntimeException('CMS fixture acquired external references');
        }
        wp_delete_post($id,true);
        if($row)$wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$row['id'],'author_ref'=>'wp:'.$state['user_id']]);
    }
    if(array_key_exists('board_original',$state)){
        $current=get_option('weact_board_layouts',null);
        if($current!==$state['board_original'] && !in_array($current,$state['board_owned_values'],true))throw new RuntimeException('CMS board setting acquired external changes');
        if($current!==$state['board_original']){
            \Weact\CmsBoard::sanitize($current);
            foreach($state['board_owned_values']as$owned)\Weact\CmsBoard::sanitize($owned);
            \Weact\CmsBoard::sanitize($state['board_baseline']);
            if($state['board_original']===null)delete_option('weact_board_layouts');
            else update_option('weact_board_layouts',$state['board_original'],false);
        }
        if(get_option('weact_board_layouts',null)!==$state['board_original'])throw new RuntimeException('CMS board fixture restore failed');
    }
    require_once ABSPATH.'wp-admin/includes/user.php';wp_delete_user($state['user_id']);delete_option($key);
    echo "CMS fixture cleanup complete\n";return;
}
if(!in_array($mode,['setup','setup-board'],true) || get_option($key) || username_exists($tag))throw new RuntimeException('CMS fixture duplicate/invalid mode');
\Weact\Cms::grantRoles();
$password=wp_generate_password(28,true,true);$uid=wp_create_user($tag,$password,$tag.'@example.invalid');
if(is_wp_error($uid))throw new RuntimeException('CMS fixture user creation failed');
(new WP_User($uid))->set_role('weact_operator');wp_set_current_user($uid);
$state=['user_id'=>(int)$uid,'posts'=>[],'attachment_id'=>0];update_option($key,$state,false);
if($mode==='setup-board'){
    $state['board_original']=get_option('weact_board_layouts',null);$state['board_owned_values']=[];
    $state['board_baseline']=\Weact\CmsBoard::sanitize(\Weact\CmsBoard::layouts());
    update_option($key,$state,false);
    $counts=[];foreach(\Weact\CmsBoard::TABS as$tab=>$label)$counts[$tab]=count(\Weact\Cms::publicStories(24,0,$tab));
    echo 'WEACT_CMS_FIXTURE_JSON='.wp_json_encode(['user'=>['username'=>$tag,'password'=>$password],'fixture_tag'=>$tag,
        'board_baseline'=>$state['board_baseline'],'board_tabs'=>array_keys(\Weact\CmsBoard::TABS),'category_counts'=>$counts])."\n";return;
}
$postId=wp_insert_post(['post_type'=>'weact_story','post_status'=>'draft','post_title'=>$tag.' story',
    'post_content'=>'<!-- wp:paragraph --><p>합성 CMS 본문</p><!-- /wp:paragraph -->','post_author'=>$uid,'meta_input'=>['_weact_fixture_tag'=>$tag]],true);
if(is_wp_error($postId))throw new RuntimeException('CMS fixture post creation failed');
$state['posts'][]=$postId;update_option($key,$state,false);
require_once ABSPATH.'wp-admin/includes/image.php';require_once ABSPATH.'wp-admin/includes/file.php';require_once ABSPATH.'wp-admin/includes/media.php';
$image=imagecreatetruecolor(96,64);imagefill($image,0,0,imagecolorallocate($image,8,104,114));ob_start();imagepng($image);$bytes=ob_get_clean();imagedestroy($image);
$upload=wp_upload_bits($tag.'.png',null,$bytes);if($upload['error'])throw new RuntimeException('CMS fixture upload failed');
$attachmentId=wp_insert_attachment(['post_mime_type'=>'image/png','post_title'=>$tag.' image','post_status'=>'inherit','post_author'=>$uid,'post_parent'=>$postId],$upload['file'],$postId,true);
if(is_wp_error($attachmentId))throw new RuntimeException('CMS fixture attachment creation failed');
$state['attachment_id']=$attachmentId;update_option($key,$state,false);
wp_update_attachment_metadata($attachmentId,wp_generate_attachment_metadata($attachmentId,get_attached_file($attachmentId)));
$data=['user'=>['username'=>$tag,'password'=>$password],'story_id'=>$postId,'public_id'=>get_post_meta($postId,'_weact_public_id',true),
    'attachment_id'=>$attachmentId,'test_image_base64'=>base64_encode($bytes),'preview_url'=>'/?content='.get_post_meta($postId,'_weact_public_id',true),'fixture_tag'=>$tag];
echo 'WEACT_CMS_FIXTURE_JSON='.wp_json_encode($data)."\n";
