<?php
// Definition only until root serializes explicit client-CMS stage test execution.
// Credentials are returned once to the capturing test runner; never log this output.
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID');$mode=getenv('WEACT_TEST_MODE')?:'setup';
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1'
    || getenv('WEACT_CLIENT_CMS_TEST_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new'
    || $wpdb->prefix!=='weactnew_' || !is_string($run)
    || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D',$run)
    || !class_exists(\Weact\ClientPolicy::class))throw new RuntimeException('Explicit client CMS stage scope required');
$tag='client-cms-'.str_replace('-','',$run);$key='weact_fixture_'.$tag;
$administrators=get_users(['role'=>'administrator','number'=>1]);
if(!$administrators)throw new RuntimeException('Client CMS fixture developer unavailable');
wp_set_current_user($administrators[0]->ID);
$ops=static fn(bool $view,bool $create=false,bool $edit=false,bool $delete=false):array=>compact('view','create','edit','delete');
$policies=[
    'editor'=>['version'=>1,'resources'=>['about'=>$ops(true,false,true),
        'stories.rescue'=>$ops(true,true,true),'adopt'=>$ops(true)],
        'accounts'=>['create'=>false,'delete'=>false],'donations'=>false],
    'viewer'=>['version'=>1,'resources'=>['about'=>$ops(true),'stories.press'=>$ops(true)],
        'accounts'=>['create'=>false,'delete'=>false],'donations'=>false],
];
$ownedState=static function()use($key,$tag,$run):array{
    $state=get_option($key);
    if(!is_array($state) || ($state['run_id']??null)!==$run || ($state['tag']??null)!==$tag)
        throw new RuntimeException('Client CMS fixture identity unavailable');
    foreach($state['users']as$name=>$id){
        $u=get_user_by('id',$id);
        if(!$u || $u->user_login!==$tag.'-'.$name || get_user_meta($id,'_weact_client_fixture_run',true)!==$run)
            throw new RuntimeException('Client CMS fixture user ownership mismatch');
    }
    return $state;
};
$saveState=static function(array $state)use($key):void{
    update_option($key,$state,false);
    if(get_option($key)!==$state)throw new RuntimeException('Client CMS fixture state write failed');
};
if(in_array($mode,['revoke','grant'],true)){
    $state=$ownedState();$uid=$state['users']['editor']??0;
    if(!$uid)throw new RuntimeException('Client CMS fixture editor unavailable');
    $policy=$mode==='grant'?$policies['editor']:['version'=>1,'resources'=>[],
        'accounts'=>['create'=>false,'delete'=>false],'donations'=>false];
    update_user_meta($uid,'_weact_client_permissions',$policy);clean_user_cache($uid);
    if(get_user_meta($uid,'_weact_client_permissions',true)!==$policy)
        throw new RuntimeException('Client CMS fixture policy write failed');
    $state['editor_revoked']=$mode==='revoke';$saveState($state);
    echo "Client CMS owned policy changed\n";return;
}
if($mode==='claim-post'){
    $state=$ownedState();$text=getenv('WEACT_TEST_POST_ID');
    if(!is_string($text) || !preg_match('/^[1-9][0-9]*$/D',$text))throw new RuntimeException('Client CMS fixture post identity invalid');
    $post=get_post((int)$text);
    if(!$post || !in_array($post->post_type,\Weact\Cms::TYPES,true)
        || !in_array((int)$post->post_author,$state['users'],true) || !str_starts_with($post->post_title,$tag.' ')
        || !in_array(get_post_meta($post->ID,'_weact_client_fixture_run',true),['',$run],true))
        throw new RuntimeException('Client CMS fixture new post ownership mismatch');
    update_post_meta($post->ID,'_weact_client_fixture_run',$run);
    update_post_meta($post->ID,'_weact_fixture_tag',$tag);
    $state['posts']['created-'.$post->ID]=['id'=>$post->ID,'public_id'=>get_post_meta($post->ID,'_weact_public_id',true),
        'author'=>(int)$post->post_author];$saveState($state);
    echo "Client CMS owned post claimed\n";return;
}
if($mode==='verify'){
    $state=$ownedState();
    foreach($state['users']as$name=>$uid){
        $user=get_user_by('id',$uid);
        if($name==='developer'){
            if($user->roles!==['administrator'] || !\Weact\ClientPolicy::isDeveloper($user))
                throw new RuntimeException('Client CMS fixture developer role changed unexpectedly');
            continue;
        }
        $expected=$policies[$name];
        if($name==='editor' && $state['editor_revoked'])$expected=['version'=>1,'resources'=>[],
            'accounts'=>['create'=>false,'delete'=>false],'donations'=>false];
        if($user->roles!==['weact_client'] || get_user_meta($uid,'_weact_client_permissions',true)!==$expected)
            throw new RuntimeException('Client CMS fixture account policy changed unexpectedly');
    }
    foreach(['about'=>'about','rescue'=>'stories.rescue','other'=>'stories.rescue',
        'press'=>'stories.press','unknown'=>null]as$name=>$expected){
        $post=get_post($state['posts'][$name]['id']);
        if(!$post || \Weact\ClientPolicy::resourceForPost($post)!==$expected)
            throw new RuntimeException('Client CMS fixture resource changed unexpectedly');
        if(in_array($name,['press','unknown'],true) && ($post->post_title!==$tag.' '.$name
            || $post->post_content!=='<!-- wp:paragraph --><p>합성 클라이언트 CMS</p><!-- /wp:paragraph -->'))
            throw new RuntimeException('Client CMS forbidden fixture content changed');
    }
    echo "Client CMS owned policy and scope verified\n";return;
}
if($mode==='verify-storage'){
    $state=$ownedState();$record=$state['posts']['rescue'];$post=get_post($record['id']);
    if(!$post || (int)$post->post_author!==$record['author']
        || get_post_meta($post->ID,'_weact_client_fixture_run',true)!==$run
        || get_post_meta($post->ID,'_weact_public_id',true)!==$record['public_id'])
        throw new RuntimeException('Client CMS stored post ownership mismatch');
    if(str_contains($post->post_content,'_wpnonce=') || str_contains($post->post_content,'preview_nonce='))
        throw new RuntimeException('Client CMS stored body contains transient token');
    foreach(['wp:paragraph','wp:table','wp:image','wp:gallery']as$block)
        if(!str_contains($post->post_content,$block))throw new RuntimeException('Client CMS stored body block missing');
    echo "Client CMS owned storage assertions passed: 6\n";return;
}
if($mode==='cleanup'){
    if(get_option($key,false)===false){echo "Client CMS fixture already clean\n";return;}
    $state=$ownedState();$uids=array_values($state['users']);
    $posts=get_posts(['post_type'=>['weact_page','weact_story','attachment','post','page'],
        'post_status'=>['publish','draft','pending','private','future','trash','auto-draft','inherit'],
        'author__in'=>$uids,'numberposts'=>200,'suppress_filters'=>true]);
    if(count($posts)>=200)throw new RuntimeException('Client CMS fixture cleanup bound exceeded');
    // Core Quick Draft creates an empty native auto-draft on a developer's
    // dashboard visit. Only adopt that incidental post from our temporary
    // developer, after the already recorded fixture IDs and creation time.
    $anchor=get_post($state['posts']['about']['id']);
    foreach($posts as$post){
        if(in_array($post->ID,array_column($state['posts'],'id'),true) || $post->post_type==='attachment')continue;
        if($post->post_type!=='post' || $post->post_status!=='auto-draft' || $post->post_parent!==0
            || (int)$post->post_author!==($state['users']['developer']??0)
            || $post->post_content!=='' || $post->post_excerpt!==''
            || !in_array($post->post_title,['Auto Draft',__('Auto Draft')],true)
            || get_post_meta($post->ID,'_weact_client_fixture_run',true)!==''
            || get_post_meta($post->ID,'_weact_fixture_tag',true)!==''
            || get_post_meta($post->ID,'_weact_public_id',true)!==''
            || !$anchor || $post->ID<=max(array_column($state['posts'],'id'))
            || $post->post_date<$anchor->post_date || $post->post_date>current_time('mysql'))
            throw new RuntimeException('Client CMS fixture acquired unknown posts');
        update_post_meta($post->ID,'_weact_client_fixture_run',$run);update_post_meta($post->ID,'_weact_fixture_tag',$tag);
        $state['posts']['native-auto-'.$post->ID]=['id'=>$post->ID,'public_id'=>'','author'=>(int)$post->post_author];
        $saveState($state);
    }
    foreach($posts as$post){
        if($post->post_type==='attachment'){
            if(!str_starts_with($post->post_title,$tag.' ') || !in_array((int)$post->post_parent,array_column($state['posts'],'id'),true))
                throw new RuntimeException('Client CMS fixture attachment ownership mismatch');
        }elseif(!in_array($post->ID,array_column($state['posts'],'id'),true)
            || get_post_meta($post->ID,'_weact_client_fixture_run',true)!==$run || get_post_meta($post->ID,'_weact_fixture_tag',true)!==$tag){
            throw new RuntimeException('Client CMS fixture acquired unknown posts');
        }
    }
    foreach($state['posts']as$record){
        $post=get_post($record['id']);if(!$post)continue;
        if((int)$post->post_author!==$record['author'] || get_post_meta($post->ID,'_weact_public_id',true)!==$record['public_id'])
            throw new RuntimeException('Client CMS fixture post ownership mismatch');
    }
    $projections=[];
    foreach($state['posts']as$record){
        $native=get_post($record['id']);
        if($native && !in_array($native->post_type,\Weact\Cms::TYPES,true)){$projections[$record['id']]=null;continue;}
        $row=$wpdb->get_row($wpdb->prepare("SELECT id,author_ref,slug FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$record['public_id']),ARRAY_A);
        if($row){
            if($row['author_ref']!=='wp:'.$record['author'] || $row['slug']!=='cms-'.$record['public_id'])
                throw new RuntimeException('Client CMS fixture projection ownership mismatch');
            foreach(['animal_content','content_media','external_links']as$table)
                if((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_$table WHERE content_id=%d",$row['id'])))
                    throw new RuntimeException('Client CMS fixture acquired external references');
        }
        $projections[$record['id']]=$row;
    }
    // Validate every private manifest before deleting any object.
    $attachments=array_filter($posts,static fn($p)=>$p->post_type==='attachment');
    foreach($attachments as$a){
        $manifest=get_post_meta($a->ID,\Weact\CmsMedia::META,true);
        if($manifest && empty((new \Weact\CmsMedia())->metadata([],$a->ID)))
            throw new RuntimeException('Client CMS fixture attachment manifest unavailable');
        if($manifest){
            $original=$manifest['original']??[];$ext=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$original['mime']??'']??null;
            if(!$ext || ($original['key']??'')!=="cms/originals/{$manifest['uuid']}/v{$manifest['version']}/source.$ext"
                || !preg_match('/^[0-9a-f]{64}$/D',$original['sha256']??'') || !is_int($original['bytes']??null)
                || $original['bytes']<12 || $original['bytes']>\Weact\ImageProcessor::LIMIT)
                throw new RuntimeException('Client CMS fixture original manifest unavailable');
        }
    }
    foreach($attachments as$a){
        $manifest=get_post_meta($a->ID,\Weact\CmsMedia::META,true);
        if($manifest){$store=new \Weact\Storage();foreach($manifest['variants']as$v)$store->delete('derivatives',$v['key']);
            $store->delete('originals',$manifest['original']['key']);}
        wp_delete_attachment($a->ID,true);
    }
    foreach($state['posts']as$record){
        $id=$record['id'];$row=$projections[$id];
        wp_delete_post($id,true);
        if(get_post($id))throw new RuntimeException('Client CMS fixture post cleanup failed');
        if($row && $wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$row['id'],'public_id'=>$record['public_id'],
            'author_ref'=>'wp:'.$record['author'],'slug'=>'cms-'.$record['public_id']])!==1)
            throw new RuntimeException('Client CMS fixture projection cleanup failed');
    }
    require_once ABSPATH.'wp-admin/includes/user.php';
    foreach($uids as$uid){if(!wp_delete_user($uid) || get_user_by('id',$uid))throw new RuntimeException('Client CMS fixture user cleanup failed');}
    delete_option($key);if(get_option($key,false)!==false)throw new RuntimeException('Client CMS fixture state cleanup failed');
    echo "Client CMS owned fixture cleanup complete\n";return;
}
if($mode!=='setup' || get_option($key,false)!==false)throw new RuntimeException('Client CMS fixture duplicate or invalid mode');
$state=['run_id'=>$run,'tag'=>$tag,'users'=>[],'posts'=>[],'editor_revoked'=>false];$saveState($state);$credentials=[];
foreach($policies as$name=>$policy){
    $login=$tag.'-'.$name;if(username_exists($login))throw new RuntimeException('Client CMS fixture user already exists');
    $password=wp_generate_password(32,true,true);$uid=wp_insert_user(['user_login'=>$login,'user_pass'=>$password,
        'user_email'=>$login.'@example.invalid','display_name'=>$tag.' '.$name,'role'=>'weact_client']);
    if(is_wp_error($uid))throw new RuntimeException('Client CMS fixture user creation failed');
    $state['users'][$name]=(int)$uid;$saveState($state);update_user_meta($uid,'_weact_client_fixture_run',$run);
    update_user_meta($uid,'_weact_client_permissions',$policy);
    if(get_user_meta($uid,'_weact_client_permissions',true)!==$policy)throw new RuntimeException('Client CMS fixture policy write failed');
    $credentials[$name]=['id'=>(int)$uid,'username'=>$login,'password'=>$password];
}
$name='developer';$login=$tag.'-'.$name;
if(username_exists($login))throw new RuntimeException('Client CMS fixture developer already exists');
$password=wp_generate_password(32,true,true);
$uid=wp_insert_user(['user_login'=>$login,'user_pass'=>$password,'user_email'=>$login.'@example.invalid',
    'display_name'=>$tag.' '.$name,'role'=>'administrator']);
if(is_wp_error($uid))throw new RuntimeException('Client CMS fixture developer creation failed');
$state['users'][$name]=(int)$uid;$saveState($state);update_user_meta($uid,'_weact_client_fixture_run',$run);
$credentials[$name]=['id'=>(int)$uid,'username'=>$login,'password'=>$password];
foreach(['about'=>['weact_page','editor','about'],'rescue'=>['weact_story','editor','rescue'],
    'other'=>['weact_story','viewer','rescue'],'press'=>['weact_story','viewer','press'],
    'unknown'=>['weact_page','viewer','']]as$name=>[$type,$author,$resource]){
    $meta=['_weact_client_fixture_run'=>$run,'_weact_fixture_tag'=>$tag];
    if($type==='weact_page' && $resource!=='')$meta['_weact_menu_resource']=$resource;
    if($type==='weact_story'){$meta['_weact_board_tab']=$resource;$meta['_weact_content_kind']='story';}
    $id=wp_insert_post(['post_type'=>$type,'post_status'=>'draft','post_name'=>$tag.'-'.$name,
        'post_title'=>$tag.' '.$name,'post_content'=>'<!-- wp:paragraph --><p>합성 클라이언트 CMS</p><!-- /wp:paragraph -->',
        'post_author'=>$state['users'][$author],'meta_input'=>$meta],true);
    if(is_wp_error($id))throw new RuntimeException('Client CMS fixture post creation failed');
    $state['posts'][$name]=['id'=>(int)$id,'public_id'=>get_post_meta($id,'_weact_public_id',true),
        'author'=>$state['users'][$author]];$saveState($state);
}
echo 'WEACT_CLIENT_CMS_FIXTURE_JSON='.wp_json_encode(['run_id'=>$run,'fixture_tag'=>$tag,'users'=>$credentials,
    'posts'=>$state['posts']])."\n";
