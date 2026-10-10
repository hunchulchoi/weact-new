<?php
declare(strict_types=1);

// Pure model of the committed, fixture-scoped search outbox; no WordPress/DB/network boot.
namespace {
    class WP_Post {
        public int $ID=10, $post_author=7;
        public string $post_type='weact_story', $post_status='publish', $post_password='',
            $post_title='구조 소식', $post_content='<p>원문과 사진은 변경하지 않습니다.</p>',
            $post_excerpt='원문 요약', $post_name='fixture',
            $post_date_gmt='2026-10-10 01:00:00', $post_modified_gmt='2026-10-10 02:00:00';
    }
    class WP_Error {
        public function __construct(public string $code,public string $message='',public array $data=[]) {}
    }
    const EFFECT_MARKER='_weact_next_cms_effect_pending';
    const EFFECT_HOOK='weact_next_cms_reconcile_effect';
    $checks=0; $clock=1800000000; $enabled=true;
    $posts=$meta=$jobs=$searchRows=$hooks=$queryLog=[];
    $indexCalls=$deleteCalls=$scheduleCalls=$clearCalls=$queryCalls=0;
    $indexMode='success'; $scheduleMode='success'; $failDelete=false; $failCount=false; $failRead=false;
    $duringIndex=$duringDelete=$duringSchedule=null;

    function check(bool $ok,string $message): void {
        ++$GLOBALS['checks']; if(!$ok)throw new \RuntimeException($message);
    }
    function get_post($id) {return isset($GLOBALS['posts'][$id])?clone $GLOBALS['posts'][$id]:null;}
    function get_post_meta($id,$key,$single=true) {
        if($GLOBALS['failRead'])$GLOBALS['wpdb']->last_error='fixture metadata read failed';
        $rows=$GLOBALS['meta'][$id][$key]??[]; return $single?($rows[0]??''):$rows;
    }
    function clean_post_cache($id): void {}
    function wp_cache_delete(...$args): void {}
    function add_action($hook,$callback,$priority=10,$arguments=1): void {
        $GLOBALS['hooks'][$hook][]=[$callback,$priority,$arguments];
    }
    function is_wp_error($value): bool {return $value instanceof WP_Error;}
    function wp_next_scheduled($hook,$args) {return $GLOBALS['jobs'][$hook.serialize($args)]['at']??false;}
    function wp_schedule_single_event($at,$hook,$args,$returnError=false) {
        ++$GLOBALS['scheduleCalls'];
        if($GLOBALS['duringSchedule']){ $f=$GLOBALS['duringSchedule']; $GLOBALS['duringSchedule']=null; $f(); }
        if($GLOBALS['scheduleMode']==='false')return false;
        if($GLOBALS['scheduleMode']==='error')return new WP_Error('cron_failed');
        if($GLOBALS['scheduleMode']==='unconfirmed')return true;
        $GLOBALS['jobs'][$hook.serialize($args)]=['at'=>$at,'hook'=>$hook,'args'=>$args]; return true;
    }
    function wp_clear_scheduled_hook($hook,$args,$returnError=false) {
        ++$GLOBALS['clearCalls']; $key=$hook.serialize($args);
        if(!isset($GLOBALS['jobs'][$key]))return 0;
        unset($GLOBALS['jobs'][$key]); return 1;
    }
    // WP metadata deletion first selects IDs, then fires its deletion hook. A hook can
    // replace a selected row's value; deleting those IDs still removes the replacement.
    function delete_post_meta($id,$key,$value='') {
        ++$GLOBALS['deleteCalls']; $selected=[];
        foreach($GLOBALS['meta'][$id][$key]??[] as $i=>$row)if($value==='' || $row===$value)$selected[]=$i;
        if($GLOBALS['duringDelete']){ $f=$GLOBALS['duringDelete']; $GLOBALS['duringDelete']=null; $f(); }
        if($GLOBALS['failDelete']){ $GLOBALS['wpdb']->last_error='fixture deletion failed'; return false; }
        foreach($selected as $i)unset($GLOBALS['meta'][$id][$key][$i]);
        $GLOBALS['meta'][$id][$key]=array_values($GLOBALS['meta'][$id][$key]??[]);
        return (bool)$selected;
    }
    function inventory(array $q): array {
        return array_values(array_filter($GLOBALS['posts'],static function($p)use($q){
            if(isset($q['post_type']) && !in_array($p->post_type,(array)$q['post_type'],true))return false;
            if(isset($q['post_status']) && !in_array($p->post_status,(array)$q['post_status'],true))return false;
            if(isset($q['meta_key']) && !($GLOBALS['meta'][$p->ID][$q['meta_key']]??[]))return false;
            foreach($q['meta_query']??[] as $condition){
                if(!is_array($condition))continue;
                if(($condition['compare']??'')==='EXISTS' && !($GLOBALS['meta'][$p->ID][$condition['key']]??[]))return false;
            }
            return true;
        }));
    }
    class WP_Query {
        public int $found_posts=0;
        public function __construct(array $q=[]) {
            ++$GLOBALS['queryCalls']; $GLOBALS['queryLog'][]=['count',$q]; $this->found_posts=count(inventory($q));
        }
    }
    function get_posts(array $q): array {
        ++$GLOBALS['queryCalls']; $GLOBALS['queryLog'][]=['page',$q];
        $items=inventory($q); usort($items,static fn($a,$b)=>$a->ID<=>$b->ID);
        $limit=$q['numberposts']??$q['posts_per_page']??5;
        $items=array_slice($items,$q['offset']??0,$limit);
        return ($q['fields']??null)==='ids'?array_map(static fn($p)=>$p->ID,$items):$items;
    }
    class EffectsDb {
        public string $prefix='weactnew_', $postmeta='weactnew_postmeta', $last_error='';
        public array $countQueries=[], $casQueries=[];
        public function prepare(string $sql,...$args): string {return json_encode(['sql'=>$sql,'args'=>$args],JSON_THROW_ON_ERROR);}
        public function get_var(string $prepared) {
            $q=json_decode($prepared,true,512,JSON_THROW_ON_ERROR); $this->countQueries[]=$q;
            check(str_contains(strtolower($q['sql']),'count('),'search absence uses a bounded SQL count');
            check(preg_match('/\bdoc\s*=\s*%d/i',$q['sql'])===1 && preg_match('/\bitem\s*=\s*%d/i',$q['sql'])===1 && str_contains(strtoupper($q['sql']),' OR '),'search absence checks both Relevanssi doc and item identities');
            check(count($q['args'])===2 && $q['args'][0]===$q['args'][1] && is_int($q['args'][0]),'search row identity is prepared twice as a native integer');
            if($GLOBALS['failCount']){ $this->last_error='fixture count failed'; return null; }
            $this->last_error=''; $id=$q['args'][0];
            return (string)count(array_filter($GLOBALS['searchRows'],static fn($r)=>$r['doc']===$id || $r['item']===$id));
        }
        public function query(string $prepared) {
            $q=json_decode($prepared,true,512,JSON_THROW_ON_ERROR); $this->casQueries[]=$q; ++$GLOBALS['deleteCalls'];
            check(preg_match('/^DELETE\s+FROM\s+weactnew_postmeta\b/i',$q['sql'])===1,'only exact marker metadata is deleted');
            check(preg_match('/\bpost_id\s*=\s*%d/i',$q['sql'])===1 && str_contains($q['sql'],'meta_key') && str_contains($q['sql'],'meta_value'),'marker deletion binds owner, key and value');
            check(preg_match('/BINARY\s+meta_value\s*=\s*%s/i',$q['sql'])===1,'version comparison is byte-exact under database collation');
            check(preg_match('/BINARY\s+meta_key\s*=\s*%s/i',$q['sql'])===1,'coordination key comparison is byte-exact under database collation');
            check(count($q['args'])===3 && is_int($q['args'][0]) && $q['args'][1]===EFFECT_MARKER && preg_match('/^sha256:[a-f0-9]{64}$/D',$q['args'][2])===1,'CAS deletion uses only exact marker tuple');
            if($GLOBALS['duringDelete']){ $f=$GLOBALS['duringDelete']; $GLOBALS['duringDelete']=null; $f(); }
            if($GLOBALS['failDelete']){ $this->last_error='fixture deletion failed'; return false; }
            [$id,$key,$version]=$q['args']; $removed=0; $remaining=[];
            foreach($GLOBALS['meta'][$id][$key]??[] as $row){if($row===$version)++$removed;else $remaining[]=$row;}
            $GLOBALS['meta'][$id][$key]=$remaining; $this->last_error=''; return $removed;
        }
    }
    $wpdb=new EffectsDb(); $relevanssi_variables=['relevanssi_table'=>'weactnew_relevanssi'];
    function seed(string $status='publish'): string {
        $GLOBALS['enabled']=true; $GLOBALS['clock']=1800000000;
        $p=new WP_Post(); $p->post_status=$status; $GLOBALS['posts']=[10=>$p];
        $GLOBALS['meta']=[10=>['_weact_next_cms_fixture_run'=>['a1421946-9047-4c01-b648-994433365967'],
            '_weact_public_id'=>['b1421946-9047-4c01-b648-994433365967'],'_weact_board_tab'=>['rescue'],
            '_weact_next_cms_version'=>[1], '_thumbnail_id'=>[123], '_weact_next_cms_mutation_receipts'=>[['immutable'=>'receipt']],
            '_weact_next_cms_original_snapshot'=>[['title'=>'원문','html'=>'<p>원문</p>']]]];
        $v=\Weact\CmsBridge::version($p); $GLOBALS['meta'][10][EFFECT_MARKER]=[$v];
        $GLOBALS['meta'][10]['_weact_search_digest']=['old-digest']; $GLOBALS['meta'][10]['_weact_search_pending']=['1'];
        $GLOBALS['jobs']=$GLOBALS['queryLog']=[]; $GLOBALS['searchRows']=[['doc'=>10,'item'=>0]];
        foreach(['indexCalls','deleteCalls','scheduleCalls','clearCalls','queryCalls']as $key)$GLOBALS[$key]=0;
        $GLOBALS['indexMode']=$GLOBALS['scheduleMode']='success'; $GLOBALS['failDelete']=$GLOBALS['failCount']=$GLOBALS['failRead']=false;
        $GLOBALS['duringIndex']=$GLOBALS['duringDelete']=$GLOBALS['duringSchedule']=null;
        $GLOBALS['wpdb']=new EffectsDb(); return $v;
    }
    function canonicalState(): string {
        $m=$GLOBALS['meta']; foreach($m as &$rows)foreach([EFFECT_MARKER,'_weact_search_digest','_weact_search_pending']as $key)unset($rows[$key]);
        return serialize([$GLOBALS['posts'],$m]);
    }
    function advanceOwner(): string {
        ++$GLOBALS['meta'][10]['_weact_next_cms_version'][0]; $GLOBALS['posts'][10]->post_title='후속 저장';
        $v=\Weact\CmsBridge::version($GLOBALS['posts'][10]); $GLOBALS['meta'][10][EFFECT_MARKER]=[$v]; return $v;
    }
    function retryEvent(string $version): ?array {return $GLOBALS['jobs'][EFFECT_HOOK.serialize([10,$version])]??null;}
}
namespace Weact {
    function time(): int {return $GLOBALS['clock'];}
    class CmsMutation {public static function enabled(): bool {return $GLOBALS['enabled'];}}
    class CmsCategory {const TABS=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고'];public static function category(\WP_Post $p): string {return \get_post_meta($p->ID,'_weact_board_tab',true);}}
    class CmsBridge {
        public static function version(\WP_Post $p): string {
            return 'sha256:'.hash('sha256',serialize([$p,\get_post_meta($p->ID,'_weact_public_id',true),\get_post_meta($p->ID,'_weact_next_cms_version',true)]));
        }
    }
    class Cms {public static function isPublicPost($p): bool {return $p instanceof \WP_Post && $p->post_type==='weact_story' && $p->post_status==='publish' && $p->post_password==='';}}
    class CmsSearch {
        public static function service(): self {return new self();}
        public static function digest(\WP_Post $p): string {return hash('sha256',serialize($p));}
        public function index(int $id): bool {
            ++$GLOBALS['indexCalls']; $p=\get_post($id); $mode=$GLOBALS['indexMode'];
            if($mode==='throw')throw new \RuntimeException('fixture analyzer unavailable');
            if($mode==='false')return false;
            if(Cms::isPublicPost($p)){
                $GLOBALS['meta'][$id]['_weact_search_digest']=[$mode==='stale'?'wrong-digest':self::digest($p)];
                unset($GLOBALS['meta'][$id]['_weact_search_pending']); $GLOBALS['searchRows']=[['doc'=>$id,'item'=>0]];
            }else{
                if($mode!=='sticky')unset($GLOBALS['meta'][$id]['_weact_search_digest'],$GLOBALS['meta'][$id]['_weact_search_pending']);
                if($mode!=='rows')$GLOBALS['searchRows']=[];
            }
            if($GLOBALS['duringIndex']){ $f=$GLOBALS['duringIndex']; $GLOBALS['duringIndex']=null; $f(); }
            return true;
        }
    }
}
namespace {
    require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEffects.php';
    use Weact\CmsEffects as E;
    check(E::MARKER===EFFECT_MARKER && E::HOOK===EFFECT_HOOK,'effect identity constants are fixed');
    $v=seed(); $before=canonicalState();
    check(E::enqueue(10),'valid committed effect schedules once');
    check(retryEvent($v)['at']===$clock+1,'initial exact-version effect runs after one second');
    check(E::enqueue(10) && $scheduleCalls===1 && $indexCalls===0,'enqueue is idempotent and never indexes');
    check(get_post_meta(10,EFFECT_MARKER,false)===[$v] && canonicalState()===$before,'enqueue preserves marker and every canonical field');
    foreach(['false','error','unconfirmed']as $mode){
        $v=seed(); $scheduleMode=$mode; check(!E::enqueue(10),'scheduler '.$mode.' is not acknowledged');
        check(get_post_meta(10,EFFECT_MARKER,false)===[$v] && $indexCalls===0,'scheduler failure leaves durable marker');
    }
    foreach(['missing','type','author','password','status','category','duplicateCategory','customer','run','duplicateRun','publicId','duplicatePublicId','marker','duplicateMarker','stale']as $bad){
        $v=seed();
        switch($bad){
            case 'missing': unset($posts[10]); break;
            case 'type': $posts[10]->post_type='weact_page'; break;
            case 'author': $posts[10]->post_author=0; break;
            case 'password': $posts[10]->post_password='locked'; break;
            case 'status': $posts[10]->post_status='pending'; break;
            case 'category': $meta[10]['_weact_board_tab']=['unknown']; break;
            case 'duplicateCategory': $meta[10]['_weact_board_tab'][]='rescue'; break;
            case 'customer': unset($meta[10]['_weact_next_cms_fixture_run']); break;
            case 'run': $meta[10]['_weact_next_cms_fixture_run']=['aaaaaaaa-aaaa-1aaa-8aaa-aaaaaaaaaaaa']; break;
            case 'duplicateRun': $meta[10]['_weact_next_cms_fixture_run'][]=$meta[10]['_weact_next_cms_fixture_run'][0]; break;
            case 'publicId': $meta[10]['_weact_public_id']=['invalid']; break;
            case 'duplicatePublicId': $meta[10]['_weact_public_id'][]=$meta[10]['_weact_public_id'][0]; break;
            case 'marker': $meta[10][EFFECT_MARKER]=['sha256:'.str_repeat('A',64)]; break;
            case 'duplicateMarker': $meta[10][EFFECT_MARKER][]=$v; break;
            case 'stale': ++$meta[10]['_weact_next_cms_version'][0]; break;
        }
        $before=serialize([$posts,$meta]);
        check(!E::enqueue(10) && !E::run(10,$v),'invalid scope '.$bad.' refuses side effects');
        check($indexCalls===0 && $deleteCalls===0 && $jobs===[] && serialize([$posts,$meta])===$before,'invalid scope '.$bad.' preserves native data');
    }
    foreach(['stories.rescue'=>'rescue','stories.animal_updates'=>'animal_updates','stories.press'=>'press','stories.notice'=>'notice','stories.report'=>'report']as $resource=>$category){
        seed(); $meta[10]['_weact_board_tab']=[$category]; $meta[10][EFFECT_MARKER]=[Weact\CmsBridge::version($posts[10])];
        check(E::enqueue(10),'known scoped category '.$resource.' queues');
    }
    $v=seed(); $before=canonicalState(); E::enqueue(10);
    $other='sha256:'.str_repeat('d',64); $jobs[EFFECT_HOOK.serialize([10,$other])]=['at'=>$clock+5,'hook'=>EFFECT_HOOK,'args'=>[10,$other]];
    check(E::run(10,$v),'matching published digest completes');
    check($indexCalls===1 && get_post_meta(10,EFFECT_MARKER,false)===[] && retryEvent($v)===null,'completed effect deletes exact marker and exact job');
    check(isset($jobs[EFFECT_HOOK.serialize([10,$other])]) && canonicalState()===$before,'unrelated scheduled version and canonical body remain intact');
    check(!E::run(10,$v) && $indexCalls===1,'completed callback cannot duplicate indexing');
    foreach(['draft','private','future','trash']as $status){
        $v=seed($status); $before=canonicalState();
        check(E::run(10,$v),'nonpublic '.$status.' completes after verified successful cleanup');
        check($searchRows===[] && get_post_meta(10,'_weact_search_digest',false)===[] && get_post_meta(10,'_weact_search_pending',false)===[] && get_post_meta(10,EFFECT_MARKER,false)===[],'nonpublic '.$status.' index and markers are absent');
        check(canonicalState()===$before,'nonpublic '.$status.' does not change owner, status or media');
    }
    foreach(['throw','false','stale']as $mode){
        $v=seed(); $indexMode=$mode; $before=canonicalState();
        check(!E::run(10,$v),'published index '.$mode.' remains unacknowledged');
        check(get_post_meta(10,EFFECT_MARKER,false)===[$v] && retryEvent($v)['at']===$clock+30,'consumed failed published task retries exact version after 30 seconds');
        check(canonicalState()===$before,'published index failure preserves canonical state');
    }
    foreach(['sticky','rows','count']as $mode){
        $v=seed('private'); $indexMode=$mode==='count'?'success':$mode; $failCount=$mode==='count';
        check(!E::run(10,$v),'nonpublic incomplete removal '.$mode.' cannot acknowledge');
        check(get_post_meta(10,EFFECT_MARKER,false)===[$v] && retryEvent($v)['at']===$clock+30,'nonpublic incomplete removal '.$mode.' retries exact version');
    }
    $v=seed('private'); unset($meta[10]['_weact_search_digest'],$meta[10]['_weact_search_pending']); $searchRows=[]; $indexMode='false';
    check(!E::run(10,$v) && get_post_meta(10,EFFECT_MARKER,false)===[$v] && retryEvent($v)['at']===$clock+30,'nonpublic busy index false cannot acknowledge even when old rows happen to be absent');
    $v=seed(); $meta[10]['_weact_search_digest']=[Weact\CmsSearch::digest($posts[10])]; unset($meta[10]['_weact_search_pending']); $indexMode='false';
    check(!E::run(10,$v) && get_post_meta(10,EFFECT_MARKER,false)===[$v],'public busy index false cannot acknowledge an old matching digest');
    $v=seed('draft'); $indexMode='rows'; $searchRows=[['doc'=>0,'item'=>10]];
    check(!E::run(10,$v) && get_post_meta(10,EFFECT_MARKER,false)===[$v],'item-only Relevanssi residue blocks nonpublic acknowledgment');
    $v=seed(); $failDelete=true;
    check(!E::run(10,$v) && get_post_meta(10,EFFECT_MARKER,false)===[$v] && retryEvent($v)['at']===$clock+30,'CAS deletion failure retains marker and retries');
    $v=seed(); $new=null; $duringIndex=static function()use(&$new){$new=advanceOwner();};
    check(!E::run(10,$v),'owner changed during indexing is not acknowledged');
    check(get_post_meta(10,EFFECT_MARKER,false)===[$new] && $deleteCalls===0 && retryEvent($v)===null,'newer owner marker survives stale index without an old-version retry');
    check(E::enqueue(10) && retryEvent($new)!==null,'newer committed version can independently enqueue');
    $v=seed(); $new=null; $duringDelete=static function()use(&$new){$new=advanceOwner();};
    check(!E::run(10,$v),'new marker appearing inside deletion cannot be reported complete');
    check(get_post_meta(10,EFFECT_MARKER,false)===[$new] && retryEvent($v)===null,'exact SQL CAS preserves replacement marker in native metadata-delete race');
    $v=seed(); $duringIndex=static function(){unset($GLOBALS['meta'][10]['_weact_next_cms_fixture_run']);};
    check(!E::run(10,$v) && get_post_meta(10,EFFECT_MARKER,false)===[$v] && $jobs===[],'scope removed during indexing prevents acknowledgment and rescheduling');
    $v=seed(); $indexMode='throw'; $scheduleMode='false';
    check(!E::run(10,$v) && get_post_meta(10,EFFECT_MARKER,false)===[$v] && $jobs===[],'retry scheduler outage still retains committed outbox');
    $indexMode=$scheduleMode='success'; E::reconcile();
    check(retryEvent($v)!==null,'bounded reconciliation recovers missing retry after scheduler outage');
    $v=seed(); $enabled=false; $before=serialize([$posts,$meta]);
    check(!E::enqueue(10) && !E::run(10,$v),'disabled fixture writer refuses effect processing'); E::reconcile();
    check($indexCalls===0 && $deleteCalls===0 && $jobs===[] && $queryCalls===0 && serialize([$posts,$meta])===$before,'disabled reconciliation is a complete no-op');
    $v=seed(); $failRead=true;
    check(!E::enqueue(10) && !E::run(10,$v) && $indexCalls===0 && $deleteCalls===0 && $jobs===[],'candidate metadata SQL error fails closed before indexing');
    seed();
    foreach(range(11,310)as $id){$p=clone $posts[10];$p->ID=$id;$posts[$id]=$p;$meta[$id]=$meta[10];$meta[$id][EFFECT_MARKER]=[Weact\CmsBridge::version($p)];}
    $visited=[];
    foreach(range(0,3)as $window){$clock=1800000000+$window*30;$jobs=[];$queryLog=[];E::reconcile();
        $count=array_values(array_filter($queryLog,static fn($q)=>$q[0]==='count'));$page=array_values(array_filter($queryLog,static fn($q)=>$q[0]==='page'));
        check(count($count)===1 && count($page)===1,'reconcile uses one count and one bounded page per request');
        $q=$page[0][1]; check(($q['numberposts']??$q['posts_per_page']??0)===100 && ($q['fields']??'')==='ids' && ($q['orderby']??'')==='ID' && strtoupper($q['order']??'')==='ASC','reconcile fetches only 100 stable ordered owner IDs');
        check(($q['offset']??-1)===(intdiv($clock,30)%4)*100,'reconcile rotates bounded inventory by 30-second window');
        check($indexCalls===0 && count($jobs)<=100,'reconcile only enqueues current candidates');
        foreach($jobs as $event)$visited[$event['args'][0]]=true;
    }
    check(count($visited)===301 && isset($visited[310]),'rotating reconciliation reaches owners beyond the first hundred');
    seed(); E::register();
    check(isset($hooks['init'],$hooks[EFFECT_HOOK]),'register binds bounded initialization and exact effect callback');
    $callback=$hooks[EFFECT_HOOK][0][0]; $v=get_post_meta(10,EFFECT_MARKER,true); $callback(10,$v);
    check(get_post_meta(10,EFFECT_MARKER,false)===[],'registered effect callback runs exact native integer and version');
    echo 'Next CMS effects '.$checks." assertions passed\n";
}
