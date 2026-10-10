<?php
declare(strict_types=1);
// Models official Relevanssi 4.28.4 indexing.php462/513/528/555/610/613.
// In particular, it refreshes the passed clone and can hide an INSERT error with a later metadata query.
const ARRAY_A = 'ARRAY_A';
const OBJECT = 'OBJECT';
class WP_Post {
    public int $ID = 1, $post_author = 7;
    public string $post_type='weact_story', $post_status='publish', $post_password='',
        $post_date_gmt='2020-01-01 00:00:00', $post_modified_gmt='2020-01-01 00:00:00',
        $post_name='fixture', $post_title='구조된 강아지 강아지',
        $post_excerpt='입양이 완료되었습니다.', $post_content='<p>새로운 가족을 만났습니다.</p>';
}
class WP_Query {
    public array $query_vars=[], $posts=[];
    public int $found_posts=0;
    public function parse_query($args): void { $this->query_vars=$args; }
    public function get($key) { return $this->query_vars[$key]??null; }
}
$posts=$meta=$options=$hooks=$events=$trace=$rows=[];
$assertions=0; $analysisCalls=0; $indexCalls=0; $removeCalls=0;
$duringAnalysis=$duringLock=$duringDml=$duringQuery=$beforePlan=$lockCasRace=$duringRemove=$duringMetaDelete=null;
$sqlFailure=false; $indexReturn=null; $markerFailure=false; $queryFailure=false; $removeFailure=false; $deleteFailure=false;
function check(bool $ok,string $message): void { global $assertions; ++$assertions; if(!$ok)throw new RuntimeException($message); }
function throws(callable $call,string $message): void { try{$call();}catch(Throwable $error){check(true,$message);return;}throw new RuntimeException($message); }
function add_filter($name,$callback,$priority=10,$args=1): void { global $hooks; $hooks[$name][$priority][]=$callback; }
function add_action(...$args): void { add_filter(...$args); }
function remove_filter($name,$callback,$priority=10): void { global $hooks; $hooks[$name][$priority]=array_values(array_filter($hooks[$name][$priority]??[],fn($v)=>$v!==$callback)); }
function remove_action(...$args): void { remove_filter(...$args); }
function apply_filters($name,$value,...$args) { global $hooks; $ordered=$hooks[$name]??[]; ksort($ordered); foreach($ordered as$list)foreach($list as$callback)$value=$callback($value,...$args); return $value; }
function get_post($id) { global $posts; return isset($posts[$id])?clone $posts[$id]:null; }
function clean_post_cache($id): void {}
function wp_cache_delete(...$args): void {}
function get_post_meta($id,$key,$single=true) { global $meta; return $meta[$id][$key]??''; }
function update_post_meta($id,$key,$value) { global $meta,$markerFailure,$wpdb; $wpdb->last_error=''; if($markerFailure && $key==='_weact_search_digest')return false; $meta[$id][$key]=$value; return true; }
function delete_post_meta($id,$key) { global $meta,$wpdb,$deleteFailure,$duringMetaDelete; apply_filters('query','DELETE FROM fixture_postmeta'); if(!$deleteFailure)unset($meta[$id][$key]); $wpdb->last_error=''; if($duringMetaDelete){$hook=$duringMetaDelete;$duringMetaDelete=null;$hook($id,$key);} return !$deleteFailure; }
function get_option($key,$default=false) { global $options; return apply_filters('pre_option_'.$key,false)!==false?apply_filters('pre_option_'.$key,false):($options[$key]??$default); }
function add_option($key,$value,$deprecated='',$autoload=false): bool { global $options,$duringLock; if(array_key_exists($key,$options))return false; $options[$key]=$value; if($duringLock){$hook=$duringLock;$duringLock=null;$hook();} return true; }
function delete_option($key): bool { global $options; unset($options[$key]); return true; }
function maybe_serialize($value): string { return serialize($value); }
function wp_generate_uuid4(): string { return 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; }
function wp_json_encode($value): string { return json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES); }
function wp_strip_all_tags($value): string { return strip_tags($value); }
function strip_shortcodes($value): string { return preg_replace('/\[[^\]]*\]/','',$value); }
function home_url($path=''): string { return 'https://site.invalid'.$path; }
function add_query_arg($key,$value,$url): string { return $url.'?'.rawurlencode($key).'='.rawurlencode($value); }
function wp_next_scheduled($name,$args) { global $events; return $events[$name.serialize($args)]['time']??false; }
function wp_schedule_single_event($time,$name,$args): bool { global $events; $events[$name.serialize($args)]=['time'=>$time,'name'=>$name,'args'=>$args]; return true; }
function wp_clear_scheduled_hook($name,$args): void { global $events; unset($events[$name.serialize($args)]); }
class FakeDb {
    public string $last_error='', $options='fixture_options', $prefix='fixture_';
    public function prepare($sql,...$args): string { return json_encode(['sql'=>$sql,'args'=>$args]); }
    public function query($prepared) {
        global $options,$lockCasRace;
        $data=json_decode($prepared,true);
        if(is_array($data) && str_contains($data['sql'],'DELETE FROM')){
            [$key,$snapshot]=$data['args'];
            if($lockCasRace){$hook=$lockCasRace;$lockCasRace=null;$hook($key);}
            if(!isset($options[$key]) || serialize($options[$key])!==$snapshot)return 0;
            unset($options[$key]);return 1;
        }
        throw new RuntimeException('Unexpected fixture SQL');
    }
    public function get_results($sql,$output=OBJECT): array {
        global $rows; $this->last_error='';
        return $output===ARRAY_A?$rows:array_map(fn($row)=>(object)$row,$rows);
    }
}
$wpdb=new FakeDb();
if(($argv[1]??'')!=='remove-missing'){function relevanssi_remove_doc($id,$links=false): void { global $rows,$trace,$removeCalls,$wpdb,$removeFailure,$duringRemove; apply_filters('query','DELETE FROM fixture_relevanssi'); ++$removeCalls; $trace[]='DELETE'; if($removeFailure)$wpdb->last_error='fixture remove failed';else{$rows=[];$wpdb->last_error='';} if($duringRemove)$duringRemove(); }}
function relevanssi_index_doc($input,$removeFirst=false,$fields='',$bypass=false) {
    global $indexCalls,$trace,$duringDml,$beforePlan,$sqlFailure,$indexReturn,$wpdb,$rows;
    ++$indexCalls;
    check($removeFirst===true && $fields==='' && $bypass===true,'Managed index uses correct native arguments');
    $post=get_post($input instanceof WP_Post?$input->ID:$input); // Native line462 discards passed clone text.
    $blocked=apply_filters('relevanssi_do_not_index',false,$post->ID,$post);
    if($removeFirst)relevanssi_remove_doc($post->ID,true);
    if($blocked)return 'donotindex';
    if($beforePlan)$beforePlan($post);
    $post=apply_filters('relevanssi_post_to_index',$post,$post); // Native line555 restores prepared plan.
    $map=[];
    foreach(['post_title'=>'title','post_content'=>'content','post_excerpt'=>'excerpt']as$field=>$context){
        foreach(preg_split('/\s+/u',trim($post->$field))as$term){
            if($term==='' || mb_strlen($term)<2)continue;
            $map[$term]??=['term'=>$term,'title'=>0,'content'=>0,'excerpt'=>0]; ++$map[$term][$context];
        }
    }
    $trace[]='INSERT';
    apply_filters('query','INSERT IGNORE INTO fixture_relevanssi');
    if($sqlFailure){$wpdb->last_error='fixture INSERT failed';$rows=[];}else{$rows=array_values($map);$wpdb->last_error='';}
    delete_post_meta($post->ID,'_relevanssi_noindex_reason'); // Successful native cleanup clears last_error.
    if($duringDml)$duringDml();
    return $indexReturn??count($map);
}
function relevanssi_do_query($query): void {
    global $posts,$duringQuery,$queryFailure,$wpdb;
    check($query->get('fields')==='ids' && $query->get('post_type')===['weact_page','weact_story'],'Native search bounded CMS fields');
    check($query->get('post_status')==='publish' && $query->get('has_password')===false,'Native search public filters');
    check(get_option('relevanssi_implicit_operator')==='AND' && get_option('relevanssi_disable_or_fallback')==='on','Native AND fallback disabled');
    check(get_option('relevanssi_fuzzy')==='always','Explicit service receives suggest fuzzy scope');
    check(apply_filters('relevanssi_fuzzy_query','default')==="relevanssi.term LIKE '#term#%' ",'Autocomplete prefix only');
    $hits=[];foreach($posts as$id=>$post)if(apply_filters('relevanssi_post_ok',true,$id))$hits[]=$id;
    $query->posts=$hits;$query->found_posts=count($hits);
    if($duringQuery)$duringQuery();
    if($queryFailure)$wpdb->last_error='fixture query failed';
}
require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/SearchText.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Nori.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsSearch.php';
\Weact\CmsSearch::register();
function seed(): void {
    global $posts,$meta,$options,$events,$trace,$rows,$analysisCalls,$indexCalls,$removeCalls,$wpdb;
    global $duringAnalysis,$duringLock,$duringDml,$duringQuery,$beforePlan,$lockCasRace,$duringRemove,$duringMetaDelete,$sqlFailure,$indexReturn,$markerFailure,$queryFailure,$removeFailure,$deleteFailure;
    $posts=[1=>new WP_Post()];$meta=[1=>['_weact_public_id'=>'11111111-1111-4111-8111-111111111111','_weact_search_digest'=>'previous-digest','_weact_search_pending'=>'1']];
    $options=$events=$trace=[];$rows=[['term'=>'previous','title'=>1,'content'=>0,'excerpt'=>0]];
    $analysisCalls=$indexCalls=$removeCalls=0;$wpdb->last_error='';
    $duringAnalysis=$duringLock=$duringDml=$duringQuery=$beforePlan=$lockCasRace=$duringRemove=$duringMetaDelete=null;$sqlFailure=$markerFailure=$queryFailure=$removeFailure=$deleteFailure=false;$indexReturn=null;
}
function service(): \Weact\CmsSearch {
    return new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',static function($body){
        global $analysisCalls,$trace,$duringAnalysis;
        ++$analysisCalls;check(!in_array('DELETE',$trace,true),'No remote analysis after index DELETE');$trace[]='ANALYZE';
        if($duringAnalysis)$duringAnalysis($analysisCalls,$body['text']);
        $text=$body['text'];
        $terms=str_contains($text,'강아지')?['구조','강아지','강아지']:(str_contains($text,'입양')?['입양','완료']:['새로운','가족','구조','소식']);
        return ['tokens'=>array_map(fn($term)=>['token'=>$term],$terms)];
    }));
}
seed();$case=$argv[1]??'';$search=service();
if($case==='prepared'){
    $snapshot=serialize($posts[1]);check($search->index(1),'Prepared native index succeeds');
    check(serialize($posts[1])===$snapshot,'Prepared tokens never persist in native post');
    $byTerm=array_column($rows,null,'term');check(isset($byTerm['구조'],$byTerm['강아지'],$byTerm['입양']),'Morphological native index terms');
    check($byTerm['강아지']['title']===2 && !isset($byTerm['구조된']),'Original frequency preserved, raw inflection absent');
    check($analysisCalls===3 && $indexCalls===1,'All fields analyzed before native DML');
    check(get_post_meta(1,'_weact_search_digest')===\Weact\CmsSearch::digest($posts[1]),'Current native digest acknowledged');
    check(!isset($options['weact_search_lock_1']) && get_post_meta(1,'_weact_search_pending')==='','Success clears owned lock and pending');
    check($search->index(1) && $indexCalls===1,'Unchanged native document no-op');
    check(apply_filters('relevanssi_do_not_index',false,1,$posts[1])===true,'Outside managed scope cannot index');
}elseif($case==='outage'){
    $beforeRows=$rows;$duringAnalysis=static function($n){if($n===2)throw new RuntimeException('fixture analyzer unavailable');};
    throws(fn()=>$search->index(1),'Analyzer failure must propagate');
    check($rows===$beforeRows && $indexCalls===0 && $removeCalls===0,'Outage occurs before destructive DML');
    check(get_post_meta(1,'_weact_search_digest')==='previous-digest' && get_post_meta(1,'_weact_search_pending')==='1','Previous digest and pending retained');
    check($options===[],'Preflight failure never creates a lock');
}elseif($case==='private'){
    foreach(['draft','private','future','pending','trash','auto-draft']as$status){seed();$posts[1]->post_status=$status;check($search->index(1),'Nonpublic cleanup completion acknowledged');check($removeCalls===1 && $analysisCalls===0 && $rows===[],'Nonpublic fence cleans old rows without analyzer');check(get_post_meta(1,'_weact_search_digest')==='' && get_post_meta(1,'_weact_search_pending')==='','Nonpublic marker removed');}
    foreach(['password','date','type','missing']as$reason){seed();if($reason==='password')$posts[1]->post_password='locked';if($reason==='date')$posts[1]->post_date_gmt='2999-01-01 00:00:00';if($reason==='type')$posts[1]->post_type='revision';if($reason==='missing')unset($posts[1]);check($search->index(1) && $analysisCalls===0,'Other nonpublic cleanup completes');}
    seed();$search=service();$posts[1]->post_status='private';$duringRemove=static function(){global $options;check(isset($options['weact_search_lock_1']),'Nonpublic DELETE shares native index lock');};check($search->index(1) && $options===[],'Verified cleanup releases owned lock');
}elseif($case==='races'){
    $duringAnalysis=static function($n){global $posts;if($n===3)$posts[1]->post_title='edited concurrently';};
    check(!$search->index(1) && $indexCalls===0,'Preflight stale digest refuses DELETE');
    seed();$search=service();$duringLock=static function(){global $posts;$posts[1]->post_status='draft';};
    check(!$search->index(1) && $indexCalls===0 && $options===[],'Post-lock public gate and lock release');
    seed();$search=service();$duringDml=static function(){global $posts;$posts[1]->post_title='changed after INSERT';};
    check(!$search->index(1),'Post-DML changed document refuses acknowledgment');
    check(get_post_meta(1,'_weact_search_digest')==='' && $options===[],'No marker on raced document after DML');
    seed();$search=service();$beforePlan=static function($post){$post->post_title='native refetch changed';};
    throws(fn()=>$search->index(1),'Refreshed source mismatch must refuse prepared plan');check($options===[],'Throw releases owned lock');
    seed();$search=service();$posts[1]->post_status='private';$duringLock=static function(){global $posts;$posts[1]->post_status='publish';};check(!$search->index(1) && $removeCalls===0,'Nonpublic to public lock race performs no DELETE');
    seed();$search=service();$posts[1]->post_status='private';$duringLock=static function(){global $posts;$posts[1]->post_title='new private version';};check(!$search->index(1) && $removeCalls===0,'Changed nonpublic digest before lock cannot clear search');
    seed();$search=service();$posts[1]->post_status='private';$duringRemove=static function(){global $posts;$posts[1]->post_status='publish';};check(!$search->index(1) && $options===[],'Nonpublic DML transition cannot acknowledge cleanup');
    seed();$search=service();$posts[1]->post_status='private';$duringMetaDelete=static function(){global $posts;$posts[1]->post_title='new body after marker deletion';};check(!$search->index(1) && $options===[],'Final nonpublic digest change refuses acknowledgment');
    seed();$search=service();$duringDml=static function(){global $posts,$rows,$removeCalls;$posts[1]->post_status='private';$previous=[$rows,$removeCalls];check(!service()->index(1),'Nonpublic cleanup waits for actual in-flight public DML');check([$rows,$removeCalls]===$previous,'Old public DML and private cleanup never overlap');};check(!$search->index(1),'Old public writer cannot acknowledge newly private document');$duringDml=null;check(service()->index(1) && $rows===[],'Private retry removes raced public rows after shared lock releases');
}elseif($case==='author'){
    $before=\Weact\CmsSearch::digest($posts[1]);$posts[1]->post_author=8;
    check(\Weact\CmsSearch::digest($posts[1])!==$before,'Author-only change at same timestamp changes digest');
    seed();$search=service();$duringDml=static function(){global $posts;++$posts[1]->post_author;};
    check(!$search->index(1) && get_post_meta(1,'_weact_search_digest')==='','Author race cannot acknowledge prepared index');
}elseif($case==='sql'){
    $sqlFailure=true;throws(fn()=>$search->index(1),'Native hidden INSERT error must fail closed');
    check(get_post_meta(1,'_weact_search_digest')==='' && $options===[],'Failed native SQL cannot retain digest; lock released');
    seed();$search=service();$posts[1]->post_status='private';$removeFailure=true;throws(fn()=>$search->index(1),'Nonpublic remove SQL failure propagates');check($options===[] && $rows!==[],'Nonpublic failed removal preserves retry proof and releases lock');
    seed();$search=service();$posts[1]->post_status='private';$deleteFailure=true;throws(fn()=>$search->index(1),'Nonpublic metadata readback failure propagates');check($options===[],'Nonpublic metadata failure releases lock');
}elseif($case==='force'){
    $digest=\Weact\CmsSearch::digest($posts[1]);$meta[1]['_weact_search_digest']=$digest;
    $sqlFailure=true;throws(fn()=>$search->index(1,true),'Forced native SQL failure must throw');
    check(get_post_meta(1,'_weact_search_digest')!==$digest,'DML failure invalidates previously matching digest');
    check($options===[],'Forced failure releases owned lock');
}elseif($case==='failures'){
    $indexReturn='donotindex';throws(fn()=>$search->index(1),'Native refusal is not a success');check($options===[],'Refusal releases lock');
    seed();$search=service();$markerFailure=true;throws(fn()=>$search->index(1),'Marker readback failure must throw');check($options===[],'Marker failure releases lock');
    seed();$search=service();$duringDml=static function(){throw new RuntimeException('fixture indexing interrupted');};throws(fn()=>$search->index(1),'Native exception propagates');check($options===[],'Native exception releases lock');
}elseif($case==='locks'){
    $options['weact_search_lock_1']=['token'=>'other-owner','expires'=>time()+30];check(!$search->index(1) && $indexCalls===0,'Live lock prevents native DML');check($options['weact_search_lock_1']['token']==='other-owner','Other owner lock preserved');
    seed();$search=service();$options['weact_search_lock_1']=['token'=>'old-owner','expires'=>time()-1];check($search->index(1) && $options===[],'Expired lock reclaimed and released');
    seed();$search=service();$options['weact_search_lock_1']=['token'=>'old-owner','expires'=>time()-1];$lockCasRace=static function($key){global $options;$options[$key]=['token'=>'new-owner','expires'=>time()+30];};check(!$search->index(1) && $options['weact_search_lock_1']['token']==='new-owner','Expired lock CAS preserves competing owner');
    seed();$search=service();$duringDml=static function(){global $options;$options['weact_search_lock_1']=['token'=>'other-owner','expires'=>time()+30];};check($search->index(1) && $options['weact_search_lock_1']['token']==='other-owner','Finally never deletes another token');
    seed();$search=service();$posts[1]->post_status='private';$options['weact_search_lock_1']=['token'=>'public-writer','expires'=>time()+30];$before=[$rows,$meta];check(!$search->index(1) && $removeCalls===0 && $analysisCalls===0,'Live public writer prevents nonpublic destructive cleanup');check([$rows,$meta]===$before && $options['weact_search_lock_1']['token']==='public-writer','Busy nonpublic cleanup preserves all state');
    seed();$search=service();$posts[1]->post_status='private';$options['weact_search_lock_1']=['token'=>'expired-writer','expires'=>time()-1];check($search->index(1) && $options===[],'Nonpublic cleanup reclaims expired lock');
    seed();$search=service();$duringDml=static function(){global $lockCasRace;$lockCasRace=static function($key){global $options;$options[$key]=['token'=>'new-owner-at-release','expires'=>time()+30];};};check($search->index(1) && ($options['weact_search_lock_1']['token']??null)==='new-owner-at-release','Release CAS preserves owner replacing just-read token');
    seed();$search=service();$duringLock=static function(){global $meta,$posts,$sqlFailure;$meta[1]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[1]);$sqlFailure=true;};check($search->index(1),'First writer completion during analysis remains successful after acquiring lock');check($indexCalls===0 && $removeCalls===0,'Duplicate worker does not DELETE or INSERT an already completed index');check(get_post_meta(1,'_weact_search_digest')===\Weact\CmsSearch::digest($posts[1]) && get_post_meta(1,'_weact_search_pending')==='' && $options===[],'Duplicate completion preserves matching digest, clears pending, releases lock');
    seed();$search=service();$meta[1]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[1]);$options['weact_search_lock_1']=['token'=>'private-cleanup','expires'=>time()+30];$snapshot=[$rows,$meta,$options];check(!$search->index(1),'Initially matching public digest cannot acknowledge during private cleanup lock');check([$rows,$meta,$options]===$snapshot && $analysisCalls===0 && $indexCalls===0 && $removeCalls===0,'Busy matching fast path preserves all state and never analyzes');
    seed();$search=service();$meta[1]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[1]);$duringLock=static function(){global $posts;$posts[1]->post_status='private';};check(!$search->index(1) && $analysisCalls===0 && $options===[] && get_post_meta(1,'_weact_search_pending')==='1','Initially matched lock status race refuses acknowledgement without clearing pending');
    seed();$search=service();$meta[1]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[1]);$duringLock=static function(){global $posts;$posts[1]->post_title='new source under matching fast path';};check(!$search->index(1) && $analysisCalls===0 && $options===[] && get_post_meta(1,'_weact_search_pending')==='1','Initially matched source race refuses acknowledgement');
    seed();$search=service();$meta[1]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[1]);check($search->index(1) && $analysisCalls===0 && $indexCalls===0 && $removeCalls===0 && $options===[] && get_post_meta(1,'_weact_search_pending')==='','Unchanged matched fast path completes under shared lock without analysis or native DML');
}elseif($case==='remove-missing'){
    $posts[1]->post_status='private';throws(fn()=>$search->index(1),'Missing remove function cannot acknowledge cleanup');check($removeCalls===0 && $analysisCalls===0 && get_post_meta(1,'_weact_search_digest')==='previous-digest','Missing remover preserves state without network');
}elseif($case==='queue'){
    $search->enqueue(1,$posts[1],true,null);$search->enqueue(1,$posts[1],true,null);check(count($events)===1 && $analysisCalls===0 && $indexCalls===0,'Native save queues once without analyzer/DML');
    $duringAnalysis=static function(){throw new RuntimeException('fixture offline');};foreach(range(0,3)as$attempt)$search->runQueued(1,$attempt);
    $attempts=array_map(fn($event)=>$event['args'][1],array_values($events));sort($attempts);check($attempts===[0,1,2,3] && $indexCalls===0,'Analyzer retry count bounded');
    seed();$search=service();$posts[1]->post_status='draft';$search->enqueue(1,$posts[1]);check($events===[] && $analysisCalls===0 && $rows===[],'Private native save immediately fences old index');
}elseif($case==='query'){
    foreach(range(1,8)as$id){$posts[$id]=new WP_Post();$posts[$id]->ID=$id;$meta[$id]=['_weact_public_id'=>sprintf('%08d-1111-4111-8111-111111111111',$id)];$meta[$id]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[$id]);}
    $posts[2]->post_status='draft';$posts[3]->post_password='locked';$posts[4]->post_date_gmt='2999-01-01 00:00:00';$posts[5]->post_type='revision';$meta[6]['_weact_search_digest']='stale';$meta[7]['_weact_public_id']='invalid';$meta[7]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[7]);
    $duringQuery=static function(){global $posts;$posts[8]->post_status='private';};$result=$search->search('구조된 강아지',1,'suggest');
    check(count($result['items'])===1,'Query final fresh gate removes newly private, stale, malformed UUID and all nonpublic records');
    check($result['items'][0]['url']==='https://site.invalid/?content=00000001-1111-4111-8111-111111111111','Immutable native URL used');
    check($result['items'][0]['title_html']==='<mark>구조</mark>된 <mark>강아지</mark> <mark>강아지</mark>','Highlight uses fresh escaped original text');
    check(get_option('relevanssi_fuzzy')===false && apply_filters('relevanssi_fuzzy_query','default')==='default','Scoped fuzzy options restored');
    $duringQuery=null;$queryFailure=true;throws(fn()=>$search->search('구조',1,'suggest'),'Search SQL failure refuses response');check(get_option('relevanssi_fuzzy')===false,'Query exception restores scope');
}else{throw new RuntimeException('Unknown test case');}
echo "CMS search index assertions passed ($case: $assertions)\n";
