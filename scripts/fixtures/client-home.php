<?php
// Owned client-home fixture. Mutates only tagged snapshot of canonical home; never seed live site outside opt-in.
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID');$mode=getenv('WEACT_TEST_MODE')?:'setup';
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1'
    || getenv('WEACT_CLIENT_HOME_TEST_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new'
    || $wpdb->prefix!=='weactnew_' || !is_string($run)
    || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D',$run)
    || !class_exists(\Weact\ClientHome::class))throw new RuntimeException('Explicit client home stage scope required');
$tag='client-home-'.str_replace('-','',$run);$key='weact_fixture_'.$tag;
$ownedState=static function()use($key,$tag,$run):array{
    $state=get_option($key);
    if(!is_array($state) || ($state['run_id']??null)!==$run || ($state['tag']??null)!==$tag)
        throw new RuntimeException('Client home fixture identity unavailable');
    return $state;
};
$saveState=static function(array $state)use($key):void{
    update_option($key,$state,false);
    if(get_option($key)!==$state)throw new RuntimeException('Client home fixture state write failed');
};
$homePost=static function():?\WP_Post{
    $posts=get_posts(['post_type'=>'weact_page','name'=>'home','post_status'=>'any','numberposts'=>1,'suppress_filters'=>true]);
    return $posts[0]??null;
};
if($mode==='cleanup'){
    $state=$ownedState();$post=get_post((int)$state['home_id']);
    if($post && $post->post_type==='weact_page' && $post->post_name==='home'){
        $snap=$state['snapshot'];
        wp_update_post(['ID'=>$post->ID,'post_title'=>$snap['title'],'post_excerpt'=>$snap['excerpt'],'post_content'=>$snap['content'],'post_status'=>$snap['status']]);
        delete_post_meta($post->ID,'_weact_client_home_fixture_run');
        delete_post_meta($post->ID,'_weact_fixture_tag');
    }
    delete_option($key);
    echo "Client home fixture cleaned\n";return;
}
if($mode==='verify'){
    $state=$ownedState();$post=get_post((int)$state['home_id']);
    if(!$post || $post->post_name!=='home' || get_post_meta($post->ID,'_weact_client_home_fixture_run',true)!==$run
        || get_post_meta($post->ID,'_weact_fixture_tag',true)!==$tag
        || $post->post_title!==$state['fixture_title'] || $post->post_excerpt!==$state['fixture_excerpt']
        || $post->post_content!==$state['fixture_content'])
        throw new RuntimeException('Client home fixture ownership mismatch');
    echo "Client home fixture verified\n";return;
}
if($mode!=='setup')throw new RuntimeException('Unsupported client home fixture mode');
if(get_option($key))throw new RuntimeException('Client home fixture already active');
\Weact\ClientHome::ensure();
$post=$homePost();
if(!$post)throw new RuntimeException('Canonical home unavailable after ensure');
$fixtureTitle=$tag." 홈\n제목";
$fixtureExcerpt=$tag." 요약\n둘째 줄";
$fixtureContent='<!-- wp:paragraph --><p>'.$tag.' body</p><!-- /wp:paragraph -->';
$snapshot=['title'=>$post->post_title,'excerpt'=>$post->post_excerpt,'content'=>$post->post_content,'status'=>$post->post_status];
$updated=wp_update_post(['ID'=>$post->ID,'post_title'=>$fixtureTitle,'post_excerpt'=>$fixtureExcerpt,'post_content'=>$fixtureContent,'post_status'=>'publish'],true);
if(is_wp_error($updated))throw new RuntimeException('Client home fixture update failed');
update_post_meta($post->ID,'_weact_client_home_fixture_run',$run);
update_post_meta($post->ID,'_weact_fixture_tag',$tag);
$state=['run_id'=>$run,'tag'=>$tag,'home_id'=>$post->ID,'snapshot'=>$snapshot,
    'fixture_title'=>$fixtureTitle,'fixture_excerpt'=>$fixtureExcerpt,'fixture_content'=>$fixtureContent];
$saveState($state);
echo 'CLIENT_HOME_FIXTURE '.json_encode([
    'run_id'=>$run,'fixture_tag'=>$tag,'home_id'=>$post->ID,
    'title'=>$fixtureTitle,'excerpt'=>$fixtureExcerpt,
],JSON_UNESCAPED_UNICODE)."\n";
