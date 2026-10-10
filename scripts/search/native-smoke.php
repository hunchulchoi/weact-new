<?php
declare(strict_types=1);
// Run through wp eval-file only after the serialized test window is explicitly opened.
// This fixture never installs/activates plugins and never changes existing CMS records.
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID')?:'';
if(PHP_SAPI!=='cli' || getenv('WEACT_SEARCH_TEST_ALLOW')!=='1'
    || wp_get_environment_type()!=='staging' || getenv('WEACT_DATA_SCOPE')!=='weact-new'
    || $wpdb->prefix!=='weactnew_' || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$run)) {
    throw new RuntimeException('Explicit native search fixture scope required');
}
if(!class_exists(\Weact\CmsSearch::class) || !function_exists('relevanssi_index_doc') || !function_exists('relevanssi_do_query')) {
    throw new RuntimeException('Native search dependencies unavailable');
}
$version=get_file_data(WP_PLUGIN_DIR.'/relevanssi/relevanssi.php',['Version'=>'Version']);
if(($version['Version']??'')!=='4.28.4')throw new RuntimeException('Native search vendor version mismatch');
$tag='weactsearchfixture'.strtr(str_replace('-','',$run),'0123456789abcdef','abcdefghijklmnop');
$uid=0;$owned=[];$assertions=0;$broadQueries=0;$broadItems=0;$originalUser=get_current_user_id();$oldSuppress=$wpdb->suppress_errors(true);
$check=static function(bool $ok,string $message)use(&$assertions){++$assertions;if(!$ok)throw new RuntimeException($message);};
$scalar=static function(string $sql)use($wpdb){$value=$wpdb->get_var($sql);if($wpdb->last_error || $value===null)throw new RuntimeException('Native search fixture query failed');return$value;};
$syncSnapshot=static function()use($wpdb){$row=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->options} WHERE BINARY option_name=%s",'weact_cms_sync_error'),ARRAY_A);if($wpdb->last_error)throw new RuntimeException('Native search sync snapshot failed');return$row;};
$oldSync=$syncSnapshot();
if($oldSync && !in_array(maybe_unserialize($oldSync['option_value']),[false,'','0',0,null],true))throw new RuntimeException('Existing CMS sync error must be resolved');
$domain=static function(string $uuid)use($wpdb){$row=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid),ARRAY_A);if($wpdb->last_error)throw new RuntimeException('Native search projection query failed');return$row;};
$refresh=static function(int $id)use(&$owned,$domain){clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id,ARRAY_A,'raw');if(!is_array($post))throw new RuntimeException('Native search fixture post missing');$owned[$id]['post']=$post;$owned[$id]['meta']=get_post_meta($id);$owned[$id]['domain']=$domain($owned[$id]['uuid']);};
$create=static function(string $name,string $type='weact_story',string $status='publish',string $password='',string $date='2020-01-01 00:00:00',string $animal='강아지')use(&$owned,&$uid,$tag,$refresh,$scalar,$wpdb){
    $uuid=wp_generate_uuid4();
    if((int)$scalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$uuid))!==0
        ||(int)$scalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid))!==0)throw new RuntimeException('Native search fixture UUID collision');
    $id=wp_insert_post(wp_slash(['post_type'=>$type,'post_status'=>$status,'post_author'=>$uid,
        'post_title'=>$tag.' '.$name.' 구조된 '.$animal.'가 입양되었습니다.','post_excerpt'=>$tag.' 입양이 완료되었습니다.',
        'post_content'=>'<!-- wp:paragraph --><p>'.$tag.' 새로운 가족을 만났습니다.</p><!-- /wp:paragraph -->',
        'post_password'=>$password,'post_date_gmt'=>$date,'post_date'=>get_date_from_gmt($date),
        'meta_input'=>['_weact_search_fixture_token'=>$tag,'_weact_public_id'=>$uuid,'_weact_board_tab'=>'rescue']]),true);
    if(is_wp_error($id) || !$id)throw new RuntimeException('Native search fixture creation failed');
    // Record ownership immediately so a later assertion failure can still clean this post.
    $owned[(int)$id]=['uuid'=>$uuid];$refresh((int)$id);return(int)$id;
};
$search=\Weact\CmsSearch::service();
try{
    if(username_exists($tag) || (int)$scalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key='_weact_search_fixture_token' AND BINARY meta_value=%s",$tag))!==0)throw new RuntimeException('Native search fixture token collision');
    $created=wp_insert_user(['user_login'=>$tag,'user_pass'=>wp_generate_password(32,true,true),'user_email'=>$tag.'@example.invalid','role'=>'weact_operator']);
    if(is_wp_error($created) || !$created)throw new RuntimeException('Native search fixture author creation failed');
    $uid=(int)$created;wp_set_current_user($uid);
    $public=$create('공개');$hide=$create('숨김변경');$page=$create('안내','weact_page');
    $distractor=$create('다른동물','weact_story','publish','','2020-01-01 00:00:00','고양이');
    $draft=$create('비공개초안','weact_story','draft');$private=$create('비밀','weact_story','private');
    $password=$create('암호','weact_story','publish','fixture-password');$future=$create('예약','weact_story','publish','','2999-01-01 00:00:00');
    $plaintext=[];foreach($owned as$id=>$snapshot)$plaintext[$id]=array_intersect_key($snapshot['post'],array_flip(['post_title','post_excerpt','post_content']));
    // Indexing owns only these metadata fields; capture its changes even if an assertion fails.
    $indexOwned=static function(int $id,bool $force=false)use($search,$refresh,&$owned){
        $snapshot=$owned[$id];
        try{return $search->index($id,$force);}
        finally{
            clean_post_cache($id);wp_cache_delete($id,'post_meta');$after=get_post($id,ARRAY_A,'raw');
            $beforeMeta=$snapshot['meta'];$afterMeta=get_post_meta($id);
            foreach(['_weact_search_digest','_weact_search_pending','_relevanssi_noindex_reason']as$key){unset($beforeMeta[$key],$afterMeta[$key]);}
            if($after!==$snapshot['post'] || $afterMeta!==$beforeMeta)throw new RuntimeException('Native index changed fixture source ownership');
            $refresh($id);
        }
    };
    foreach([$public,$hide,$page,$distractor]as$id)$check($indexOwned($id,true),'Public native morphology index failed');
    foreach([$draft,$private,$password,$future]as$id){
        $check($indexOwned($id),'Nonpublic native cleanup incomplete');
        $check((int)$scalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}relevanssi WHERE doc=%d OR item=%d",$id,$id))===0,'Nonpublic native index rows retained');
    }
    foreach($owned as$id=>$snapshot){$post=get_post($id,ARRAY_A,'raw');$check(array_intersect_key($post,$plaintext[$id])===$plaintext[$id],'Native plaintext was replaced with analyzer tokens');}
    $analyzer=new \Weact\Nori(getenv('WEACT_SEARCH_ENDPOINT')?:'');
    $check(in_array('강아지',$analyzer->tokens('강아지가'),true),'Native Nori Korean morphology missing');
    $urls=static fn(array $result)=>array_column($result['items'],'url');
    $expected=[\Weact\Cms::link(get_post($public)),\Weact\Cms::link(get_post($hide)),\Weact\Cms::link(get_post($page))];
    $result=$search->search($tag.' 강아지가',1,'results');$found=$urls($result);sort($found);$sorted=$expected;sort($sorted);
    $check($found===$sorted,'Native morphology query scope or public fences failed');
    $prefix=$search->search($tag.' 강아',1,'suggest');$found=$urls($prefix);sort($found);
    $check($found===$sorted,'Native prefix autocomplete failed');
    foreach($prefix['items']as$item){$check(str_contains($item['title_html'],'<mark>강아</mark>'),'Native prefix highlight missing');$check(!str_contains($item['title_html'],'<p>'),'Native highlight contains raw source HTML');}
    $body=$search->search($tag.' 가족을',1,'results');$found=$urls($body);sort($found);$bodyExpected=array_merge($expected,[\Weact\Cms::link(get_post($distractor))]);sort($bodyExpected);$check($found===$bodyExpected,'Native Korean body morphology query failed');
    // Preserve already indexed terms for this one owned post to prove the fresh public fence.
    $enqueue=[$search,'enqueue'];$registered=has_action('wp_after_insert_post',$enqueue);
    if($registered!==false)remove_action('wp_after_insert_post',$enqueue,(int)$registered);
    try{
        $changed=wp_update_post(['ID'=>$hide,'post_status'=>'draft'],true);
        if(is_wp_error($changed) || !$changed)throw new RuntimeException('Native hide transition failed');
        $refresh($hide);
    }finally{if($registered!==false)add_action('wp_after_insert_post',$enqueue,(int)$registered,4);}
    $after=$urls($search->search($tag.' 강아지가',1,'results'));
    $check(!in_array(\Weact\Cms::link(get_post($hide)),$after,true),'Fresh native state leaked hidden indexed post');
    $check(count($after)===2,'Fresh native hide affected unrelated public fixture results');
    $check($indexOwned($hide),'Hidden native post cleanup incomplete');
    $check((int)$scalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}relevanssi WHERE doc=%d OR item=%d",$hide,$hide))===0,'Hidden native post index rows retained');
    $check(get_post_meta($hide,'_weact_search_digest',true)==='','Hidden native search marker retained');
    // Use the full public corpus so per-candidate queries cannot hide behind the small fixture set.
    $beforeQueries=(int)$wpdb->num_queries;
    $broad=$search->search('구조',1,'suggest');
    $broadQueries=(int)$wpdb->num_queries-$beforeQueries;$broadItems=count($broad['items']);
    $check($broadQueries<80,'Native broad search regressed to per-candidate SQL');
    $check($broadItems>0 && $broadItems<=6,'Native broad autocomplete result bound failed');
}finally{
    $cleanupError=null;
    try{
        if($uid){
            $author=get_user_by('id',$uid);if(!$author || $author->user_login!==$tag)throw new RuntimeException('Native search author ownership changed; preserve');
            $authorPosts=$wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->posts} WHERE post_author=%d",$uid),ARRAY_A);
            if(!is_array($authorPosts) || $wpdb->last_error)throw new RuntimeException('Native search author audit failed');
            foreach($authorPosts as$row)if(!isset($owned[(int)$row['ID']]) && !($row['post_type']==='revision' && isset($owned[(int)$row['post_parent']])))throw new RuntimeException('Native search author has external posts; preserve');
            // Complete ownership audit before deleting any fixture record.
            foreach($owned as$id=>$snapshot){
                clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id,ARRAY_A,'raw');
                if(!is_array($post) || $post!==$snapshot['post'] || get_post_meta($id)!==$snapshot['meta'] || (int)$post['post_author']!==$uid
                    || get_post_meta($id,'_weact_search_fixture_token',true)!==$tag || $domain($snapshot['uuid'])!==$snapshot['domain'])throw new RuntimeException('Native search fixture ownership drift; preserve');
                $projection=$snapshot['domain'];if($projection){
                    if($projection['author_ref']!=='wp:'.$uid || $projection['slug']!=='cms-'.$snapshot['uuid'])throw new RuntimeException('Native search projection ownership changed');
                    foreach(['animal_content','content_media','external_links','source_records']as$table)if((int)$scalar($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_$table WHERE content_id=%d",$projection['id']))!==0)throw new RuntimeException('Native search fixture acquired external references; preserve');
                }
                if(get_option('weact_search_lock_'.$id,false)!==false)throw new RuntimeException('Native search fixture lock retained; preserve');
            }
            foreach($owned as$id=>$snapshot){
                foreach(range(0,3)as$attempt)wp_clear_scheduled_hook('weact_search_index_post',[$id,$attempt]);
                if(!wp_delete_post($id,true))throw new RuntimeException('Native search post cleanup failed');
                if($snapshot['domain'] && $wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$snapshot['domain']['id'],'public_id'=>$snapshot['uuid'],'author_ref'=>'wp:'.$uid])!==1)throw new RuntimeException('Native search projection cleanup failed');
                if(get_post($id) || $domain($snapshot['uuid']) || wp_next_scheduled('publish_future_post',[$id]))throw new RuntimeException('Native search post cleanup readback failed');
                foreach(range(0,3)as$attempt)if(wp_next_scheduled('weact_search_index_post',[$id,$attempt]))throw new RuntimeException('Native search scheduled fixture cleanup failed');
            }
            require_once ABSPATH.'wp-admin/includes/user.php';
            if(!wp_delete_user($uid) || get_user_by('id',$uid))throw new RuntimeException('Native search author cleanup failed');
        }
        $now=$syncSnapshot();
        if($now!==$oldSync){
            if($now && !in_array(maybe_unserialize($now['option_value']),[false,'','0',0,null],true))throw new RuntimeException('Native search sync option drift; preserve');
            if($now && $wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND BINARY option_name=%s AND BINARY option_value=%s AND BINARY autoload=%s",$now['option_id'],'weact_cms_sync_error',$now['option_value'],$now['autoload']))!==1)throw new RuntimeException('Native search sync baseline conflict');
            if($oldSync && $wpdb->insert($wpdb->options,$oldSync)!==1)throw new RuntimeException('Native search sync baseline restoration failed');
            foreach(['weact_cms_sync_error','alloptions','notoptions']as$key)wp_cache_delete($key,'options');
        }
        if($syncSnapshot()!==$oldSync)throw new RuntimeException('Native search sync baseline readback failed');
    }catch(Throwable $error){$cleanupError=$error;}
    finally{wp_set_current_user($originalUser);$wpdb->suppress_errors($oldSuppress);}
    if($cleanupError)throw new RuntimeException('Native search fixture cleanup refused; preserve owned records for audit');
}
echo 'Native search smoke assertions passed: '.$assertions.' fixtures='.count($owned).' cleanup=0posts/0projections/0users broad_queries='.$broadQueries.' broad_items='.$broadItems."\n";
