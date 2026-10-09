<?php
// Native WP fixture, authorized local staging only. Never print credentials/source bodies.
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID');
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1'
    || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $wpdb->prefix!=='weactnew_'
    || !preg_match('/^[0-9a-f]{8}-[0-9a-f-]{27}$/D',$run?:''))throw new RuntimeException('Explicit CMS source native scope required');
foreach(['CmsOrder','CmsRedirect']as$class)if(!class_exists('Weact\\'.$class))require_once __DIR__.'/../../wp-content/plugins/weact-core/src/'.$class.'.php';
$orderAlreadyRegistered=has_filter('posts_clauses',[\Weact\CmsOrder::class,'clauses'])!==false;
if(!$orderAlreadyRegistered)\Weact\CmsOrder::register();
$tag='cms-source-'.substr(str_replace('-','',$run),0,16);$uid=0;$owned=[];$assertions=0;$scope=null;
$originalUser=get_current_user_id();$oldSync=get_option('weact_cms_sync_error',$run);
if($oldSync!==$run && !in_array($oldSync,[false,'','0',0,null],true))throw new RuntimeException('Existing CMS sync error must be resolved first');
$syncSnapshot=static function()use($wpdb){$row=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->options} WHERE option_name=%s",'weact_cms_sync_error'),ARRAY_A);if($wpdb->last_error)throw new RuntimeException('CMS source fixture sync snapshot failed');return$row;};
$oldSyncRow=$syncSnapshot();
$queryScalar=static function(string $sql)use($wpdb){$value=$wpdb->get_var($sql);if($wpdb->last_error || $value===null)throw new RuntimeException('CMS source fixture query failed');return$value;};
$check=static function(bool $ok,string $message)use(&$assertions){++$assertions;if(!$ok)throw new RuntimeException($message);};
$base=2100000000+random_int(0,1000000);
$paths=[16=>'/base/board/act_read.php',18=>'/base/board/thehome_read.php',19=>'/base/board/press_read.php',7=>'/base/board/news_read.php',8=>'/default/board/donateHistory_read.php'];
$source=static fn(int $board,int $idx)=>'https://weactkorea.org'.$paths[$board].'?com_board_basic=read_form&com_board_idx='.$idx.'&com_board_id='.$board;
$domain=static function(string $uuid)use($wpdb){$row=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid),ARRAY_A);if($wpdb->last_error)throw new RuntimeException('CMS source fixture projection lookup failed');return$row;};
$refresh=static function(int $id)use(&$owned,$domain){clean_post_cache($id);$post=get_post($id);$owned[$id]['post']=(array)$post;$owned[$id]['meta']=get_post_meta($id);$owned[$id]['domain']=$domain($owned[$id]['uuid']);};
$create=static function(string $label,int $board,int $idx,?string $sourceDate,string $nativeDate='2020-01-01 00:00:00',bool $imported=true,string $status='publish')use(&$owned,&$uid,$tag,$source,$refresh,$queryScalar,$wpdb){
    $uuid=wp_generate_uuid4();
    if((int)$queryScalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}postmeta WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$uuid))!==0
        || (int)$queryScalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid))!==0)throw new RuntimeException('CMS source fixture UUID collision');
    $meta=['_weact_source_native_token'=>$tag,'_weact_public_id'=>$uuid,'_weact_source_url'=>$source($board,$idx),
        '_weact_cms_import_source_url'=>$source($board,$idx),'_weact_source_published_at'=>$sourceDate??'','_weact_content_kind'=>'story'];
    if($imported)$meta['_weact_cms_imported']=true;
    $id=wp_insert_post(wp_slash(['post_type'=>'weact_story','post_status'=>$status,'post_author'=>$uid,'post_title'=>$tag.'-'.$label,
        'post_content'=>'<!-- wp:paragraph --><p>합성 정렬·리다이렉트 검증</p><!-- /wp:paragraph -->',
        'post_date_gmt'=>$nativeDate,'post_date'=>get_date_from_gmt($nativeDate),'meta_input'=>$meta]),true);
    if(is_wp_error($id) || !$id)throw new RuntimeException('CMS source native fixture creation failed');
    $owned[$id]=['uuid'=>$uuid];$refresh($id);return(int)$id;
};
try{
    // Each test reserves its own unused source range; both immutable and editable keys are checked.
    foreach($paths as$board=>$path){
        $prefix='https://weactkorea.org'.$path.'?';
        $sql=$wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}postmeta WHERE meta_key IN ('_weact_cms_import_source_url','_weact_source_url') AND BINARY meta_value LIKE %s AND meta_value REGEXP %s",$wpdb->esc_like($prefix).'%',
            'com_board_idx=('.implode('|',range($base,$base+200)).')(&|$)');
        $check((int)$queryScalar($sql)===0,'Reserved fixture source range already exists');
    }
    if(username_exists($tag))throw new RuntimeException('CMS source fixture user collision');
    $created=wp_create_user($tag,wp_generate_password(32,true,true),$tag.'@example.invalid');
    if(is_wp_error($created))throw new RuntimeException('CMS source fixture user creation failed');$uid=(int)$created;wp_set_current_user($uid);
    // Reverse insertion order demonstrates that source order is independent of native IDs/import time.
    $unknownHigh=$create('unknown-high',16,$base+100,null,'2010-01-01 00:00:00');
    $unknownLow=$create('unknown-low',16,$base+50,null,'2026-01-01 00:00:00');
    $knownOld=$create('known-old',16,$base+2,'2022-01-01 00:00:00');
    $tieHigh=$create('tie-high',16,$base+21,'2023-01-01 00:00:00');
    $tieLow=$create('tie-low',16,$base+20,'2023-01-01 00:00:00');
    $knownNew=$create('known-new',16,$base+1,'2024-01-01 00:00:00');
    $native=$create('native',16,$base+3,null,'2025-01-01 00:00:00',false);
    $tieDuplicate=$create('tie-id',16,$base+21,'2023-01-01 00:00:00');
    $expected=[$native,$knownNew,$tieDuplicate,$tieHigh,$tieLow,$knownOld,$unknownHigh,$unknownLow];
    // A duplicate metadata row must not multiply result rows at pagination boundaries.
    add_post_meta($knownNew,'_weact_source_published_at','2024-01-01 00:00:00');$refresh($knownNew);
    $orderIds=$expected;
    $scope=static function($query)use(&$orderIds){
        if($query->get('weact_cms_public_order')!=='source-v1' || $query->get('post_type')!=='weact_story')return;
        $original=$query->get('post__in');$allowed=is_array($original)&&$original?array_values(array_intersect($original,$orderIds)):$orderIds;
        $query->set('post__in',$allowed?:[0]);
    };
    add_action('pre_get_posts',$scope,100);
    $ids=static fn($rows)=>array_map(static fn($post)=>(int)$post->ID,$rows);
    // Reproduce the original ordering defect in this CLI process only.
    remove_filter('posts_clauses',[\Weact\CmsOrder::class,'clauses'],100);
    try{$check($ids(\Weact\Cms::publicStories(100,0,'rescue'))!==$expected,'Native old ordering RED not reproduced');}
    finally{add_filter('posts_clauses',[\Weact\CmsOrder::class,'clauses'],100,2);}
    $check($ids(\Weact\Cms::publicStories(100,0,'rescue'))===$expected,'Native source date/unknown/idx/ID ordering mismatch');
    $check($ids(\Weact\Cms::publicStories(3,0,'rescue'))===array_slice($expected,0,3),'Native first source page mismatch');
    $check($ids(\Weact\Cms::publicStories(3,3,'rescue'))===array_slice($expected,3,3),'Native second source page mismatch');
    $check($ids(\Weact\Cms::publicStories(3,6,'rescue'))===array_slice($expected,6,3),'Native final source page mismatch');
    $check(\Weact\Cms::publicStories(3,9,'rescue')===[],'Native empty source page mismatch');
    $check($ids(\Weact\Cms::publicStories(100,0,''))===$expected,'Internal all source ordering mismatch');
    $permutations=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
    foreach($paths as$board=>$path){
        $id=$create('board-'.$board,$board,$base+150,'2021-01-01 00:00:00');$uuid=$owned[$id]['uuid'];$target=\Weact\Cms::link(get_post($id));
        $parts=['com_board_basic=read_form','com_board_idx='.($base+150),'com_board_id='.$board];
        foreach($permutations as$order)$check(\Weact\CmsRedirect::target($path,implode('&',array_map(static fn($n)=>$parts[$n],$order)))===$target,'Native board query permutation mismatch');
        $query='com_board_idx='.($base+150).'&com_board_id='.$board;
        $check(\Weact\CmsRedirect::target($path,$query)===$target,'Native two-argument source mismatch');
        update_post_meta($id,'_weact_source_url',$source($board,$base+151));$refresh($id);
        $check(\Weact\CmsRedirect::target($path,$query)===$target,'Editable source change displaced immutable source');
        $check(\Weact\CmsRedirect::target($path,'com_board_idx='.($base+151).'&com_board_id='.$board)===null,'Editable source created second immutable redirect');
        delete_post_meta($id,'_weact_cms_import_source_url');update_post_meta($id,'_weact_source_url',$source($board,$base+150));$refresh($id);
        $check(\Weact\CmsRedirect::target($path,$query)===$target,'Initial native fallback source unsupported');
        update_post_meta($id,'_weact_cms_import_source_url',' ');$refresh($id);
        $check(\Weact\CmsRedirect::target($path,$query)===null,'PAD SPACE immutable source permitted editable fallback');
        update_post_meta($id,'_weact_cms_import_source_url',$source($board,$base+150));$refresh($id);
    }
    $rejects=[];
    foreach(['draft','private','pending','trash']as$offset=>$state)$rejects[$create($state,16,$base+160+$offset,'2021-01-01 00:00:00','2020-01-01 00:00:00',true,$state)]=$base+160+$offset;
    $password=$create('password',16,$base+165,'2021-01-01 00:00:00');wp_update_post(['ID'=>$password,'post_password'=>'synthetic-owned']);$refresh($password);$rejects[$password]=$base+165;
    $future=$create('future',16,$base+166,'2021-01-01 00:00:00','2999-01-01 00:00:00');$rejects[$future]=$base+166;
    foreach($rejects as$id=>$idx)$check(\Weact\CmsRedirect::target($paths[16],'com_board_idx='.$idx.'&com_board_id=16')===null,'Native nonpublic source redirected');
    $duplicate=$create('duplicate-hidden',16,$base+1,'2024-01-01 00:00:00','2020-01-01 00:00:00',true,'draft');
    $check(\Weact\CmsRedirect::target($paths[16],'com_board_idx='.($base+1).'&com_board_id=16')===null,'Native duplicate published/draft composite redirected');
    $check(\Weact\CmsRedirect::target($paths[16],'com_board_idx='.($base+199).'&com_board_id=16')===null,'Native unknown source redirected');
    $check(\Weact\CmsRedirect::target($paths[16],'com_board_idx='.($base+150).'&com_board_idx='.($base+151).'&com_board_id=16')===null,'Native duplicate query argument redirected');
}finally{
    if($scope)remove_action('pre_get_posts',$scope,100);
    if(!$orderAlreadyRegistered)remove_filter('posts_clauses',[\Weact\CmsOrder::class,'clauses'],100);
    if($uid){
        $user=get_user_by('id',$uid);if(!$user || $user->user_login!==$tag)throw new RuntimeException('CMS source fixture user ownership changed');
        $authorPosts=$wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->prefix}posts WHERE post_author=%d",$uid),ARRAY_A);
        if(!is_array($authorPosts) || $wpdb->last_error)throw new RuntimeException('CMS source fixture author audit failed');
        foreach($authorPosts as$row)if(!isset($owned[(int)$row['ID']]) && !($row['post_type']==='revision' && isset($owned[(int)$row['post_parent']])))throw new RuntimeException('Fixture user acquired external posts; preserve');
        foreach($owned as$id=>$saved){
            clean_post_cache($id);$post=get_post($id);
            if(!$post || (array)$post!==$saved['post'] || get_post_meta($id)!==$saved['meta'] || (int)$post->post_author!==$uid
                || get_post_meta($id,'_weact_source_native_token',true)!==$tag || $domain($saved['uuid'])!==$saved['domain'])throw new RuntimeException('CMS source fixture snapshot ownership changed; preserve');
            $row=$saved['domain'];if($row){
                if($row['author_ref']!=='wp:'.$uid || $row['slug']!=='cms-'.$saved['uuid'])throw new RuntimeException('CMS source fixture projection ownership changed');
                foreach(['animal_content','content_media','external_links','source_records']as$table)
                    if((int)$queryScalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_$table WHERE content_id=%d",$row['id']))!==0)throw new RuntimeException('CMS source fixture acquired external references; preserve');
            }
        }
        foreach($owned as$id=>$saved){
            if(!wp_delete_post($id,true))throw new RuntimeException('CMS source fixture post deletion failed');
            if($saved['domain'] && $wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$saved['domain']['id'],'public_id'=>$saved['uuid'],'author_ref'=>'wp:'.$uid])!==1)throw new RuntimeException('CMS source fixture projection cleanup failed');
            if(get_post($id) || $domain($saved['uuid']) || wp_next_scheduled('publish_future_post',[$id]))throw new RuntimeException('CMS source fixture cleanup readback failed');
        }
        require_once ABSPATH.'wp-admin/includes/user.php';
        if(!wp_delete_user($uid) || get_user_by('id',$uid))throw new RuntimeException('CMS source fixture user cleanup failed');
    }
    // WP caches false but persists it as ''; compare the exact stored baseline instead.
    $currentSyncRow=$syncSnapshot();
    if($currentSyncRow!==$oldSyncRow){
        if($currentSyncRow && !in_array(maybe_unserialize($currentSyncRow['option_value']),[false,'','0',0,null],true))throw new RuntimeException('CMS source fixture sync option drift; preserve');
        if($currentSyncRow && $wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND option_name=%s AND BINARY option_value=%s AND BINARY autoload=%s",
            $currentSyncRow['option_id'],'weact_cms_sync_error',$currentSyncRow['option_value'],$currentSyncRow['autoload']))!==1)throw new RuntimeException('CMS source fixture sync restoration conflict');
        if($oldSyncRow && $wpdb->insert($wpdb->options,$oldSyncRow)!==1)throw new RuntimeException('CMS source fixture sync restoration failed');
        wp_cache_delete('weact_cms_sync_error','options');wp_cache_delete('alloptions','options');wp_cache_delete('notoptions','options');
    }
    if($syncSnapshot()!==$oldSyncRow)throw new RuntimeException('CMS source fixture sync baseline restore failed');
    wp_set_current_user($originalUser);
}
echo'CMS source native assertions passed: '.$assertions.' fixtures='.count($owned)." cleanup=0posts/0projections/0users\n";
