<?php
declare(strict_types=1);
// Real WebP bytes and manifest, isolated offline actor/post/storage stubs.
require __DIR__.'/next-cms-media.php';
function serialize_block($block): string {
    $name=substr($block['blockName'],5);
    return '<!-- wp:'.$name.' '.json_encode($block['attrs'],JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE).' -->'.$block['innerHTML'].'<!-- /wp:'.$name.' -->';
}
function wp_strip_all_tags($value){return strip_tags((string)$value);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorBody.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorLinkCard.php';
class ThumbnailMediaRequest {
    public function __construct(private array $params){}
    public function get_url_params(){return $this->params;}
    public function get_header($name){return '';}
    public function get_param($name){return null;}
}

if(!defined('ARRAY_A'))define('ARRAY_A','ARRAY_A');
$publicFilters=[];
function add_filter($name,$callback,$priority=10,$argc=1){$GLOBALS['publicFilters'][$name]=$callback;}
function remove_filter($name,$callback,$priority=10){if(($GLOBALS['publicFilters'][$name]??null)===$callback)unset($GLOBALS['publicFilters'][$name]);}
function apply_filters($name,$value,...$args){return isset($GLOBALS['publicFilters'][$name])?($GLOBALS['publicFilters'][$name])($value,...$args):$value;}
// Current SELECT-only native snapshot model; no connection, caches or customer data.
class LinkThumbnailPublicDb {
    public string $prefix='weactnew_',$last_error='';public array $queries=[];public $onQuery=null;
    public function prepare(string $sql,...$params):string{foreach($params as$param){if(!is_int($param)||$param<1)throw new RuntimeException('Unexpected snapshot bind');$sql=preg_replace('/%d/',(string)$param,$sql,1);}return$sql;}
    public function get_results(string $sql,$mode):array{
        if($mode!==ARRAY_A||!str_starts_with($sql,'SELECT /* public_media_'))throw new RuntimeException('Unexpected snapshot query');
        $this->queries[]=$sql;if($this->onQuery)($this->onQuery)($sql);
        if(str_contains($sql,'public_media_metadata')){
            if(!preg_match('/post_id IN \(([1-9][0-9]*),([1-9][0-9]*)\)/',$sql,$ids))throw new RuntimeException('Missing metadata scope');
            $rows=[];$bytes=0;foreach(array_unique([(int)$ids[1],(int)$ids[2]])as$id)foreach($GLOBALS['meta'][$id]??[]as$key=>$value){
                if(!in_array($key,['_thumbnail_id','_weact_cms_media','_weact_cms_media_fenced','_wp_attached_file','_wp_attachment_image_alt'],true))continue;
                $raw=is_array($value)?serialize($value):(string)$value;$metaId=(string)(count($rows)+1);$bytes+=strlen((string)$id)+strlen($metaId)+strlen($key)+strlen($raw)+1;
                $rows[]=['post_id'=>(string)$id,'meta_id'=>$metaId,'meta_key'=>$key,'meta_value'=>$raw,'meta_oversized'=>'0'];
            }
            if(!preg_match('/bounds.total_bytes<=([0-9]+)/',$sql,$budget))throw new RuntimeException('Missing metadata byte bound');
            foreach($rows as&$row)if(count($rows)>10||$bytes>(int)$budget[1]||strlen($row['meta_value'])>($row['meta_key']==='_wp_attachment_image_alt'?8192:65536))$row=['post_id'=>null,'meta_id'=>null,'meta_key'=>null,'meta_value'=>null,'meta_oversized'=>'1'];unset($row);
            return array_slice($rows,0,11);
        }
        if(!preg_match('/WHERE ID=([1-9][0-9]*) LIMIT 2$/D',$sql,$ids))throw new RuntimeException('Missing native owner bound');
        $post=$GLOBALS['posts'][(int)$ids[1]]??null;if(!$post)return[];
        $owner=str_contains($sql,'public_media_owner');$keys=$owner?['ID','post_type','post_status','post_password','post_author','post_date','post_date_gmt','post_modified_gmt','post_name','post_title','post_excerpt','post_content']:['ID','post_type','post_status','post_parent','post_author','post_mime_type'];
        $row=[];$bytes=1;foreach($keys as$key){$row[$key]=(string)($post->$key??'');$bytes+=strlen($row[$key]);}
        if(!preg_match('/\)>([0-9]+)/',$sql,$budget))throw new RuntimeException('Missing owner byte bound');$over=$bytes>(int)$budget[1];
        if($owner)foreach(['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576]as$key=>$cap)$over=$over||strlen($row[$key])>$cap;
        if($over)foreach($row as&$value)$value=null;unset($value);$row['row_oversized']=$over?'1':'0';return[$row];
    }
}
$wpdb=new LinkThumbnailPublicDb();

$start=$checks;$authorized=true;$store->onRead=null;$store->bytes=$bytes;
$posts[10]->post_status='draft';$posts[10]->post_content='';$meta[10]['_thumbnail_id']='';unset($meta[3]['_weact_cms_media_fenced']);
$src='/api/cms/media?'.http_build_query(['resource'=>'stories.rescue','id'=>'wp:10','attachment'=>3,'uuid'=>$uuid,'version'=>1,'sha'=>$sha,'variant'=>'detail_960'],'','&',PHP_QUERY_RFC3986);
$figure='<figure data-weact-photo="1" data-attachment="3" data-uuid="'.$uuid.'" data-version="1" data-sha="'.$sha.'"><img src="'.htmlspecialchars($src,ENT_QUOTES,'UTF-8').'" alt="카드 사진"><figcaption></figcaption></figure>';
$wire='<aside data-weact-link-card="3" data-fetched-at="2026-10-10T06:00:00.000Z">'.$figure.'<a href="https://weact.org/"><strong>위액트</strong><span>weact.org</span><p>활동 설명</p></a></aside>';
$card=\Weact\CmsEditorLinkCard::fromWire($wire,$posts[10],'stories.rescue');
check(is_array($card) && \Weact\CmsEditorLinkCard::thumbnail($card,$posts[10])['id']===3,'real canonical owner-bound v3 card built');
$posts[10]->post_content=json_encode([$card]);
$r=$media->readForBridge($q);check($r instanceof WP_REST_Response && $r->data===$bytes,'private resource viewer reads saved card thumbnail without native edit');
check($r->headers['Vary']==='Cookie' && $r->headers['Cache-Control']==='private, no-store','private card media headers');
$lq=['resource'=>'stories.rescue','id'=>'10','page'=>'1','perPage'=>'20'];$reads=$store->reads;
$r=$media->libraryForBridge($lq);check(is_array($r) && $r['total']===1 && $r['items'][0]['id']===3,'saved card thumbnail listed');
check($r['items'][0]['image']['id']==='wp:10' && $r['items'][0]['image']['resource']==='stories.rescue','library identity bound to current owner/resource');
check($store->reads===$reads,'library never fetches private object bytes');
$posts[10]->post_content=json_encode([$card,$card,['blockName'=>'core/image','attrs'=>['id'=>3]]]);
check($media->libraryForBridge($lq)['total']===1,'card and ordinary photo references deduplicated');
$posts[10]->post_content=json_encode([$card]);$posts[10]->post_status='publish';
$request=new ThumbnailMediaRequest(['owner'=>'10','attachment'=>'3','uuid'=>$uuid,'version'=>'1','sha'=>$sha,'variant'=>'detail_960']);
$r=$media->serve($request);check($r instanceof WP_REST_Response && $r->data===$bytes,'public card derivative GET reads canonical saved reference');

$publicChecks=0;
function publicCheck($ok,$label){$GLOBALS['publicChecks']++;if(!$ok)throw new RuntimeException($label);}
publicCheck(count($wpdb->queries)===12,'positive public read uses both complete bounded native snapshots');
publicCheck($publicFilters===[],'scoped native metadata filters released after public success');
foreach($wpdb->queries as$sql){
    publicCheck(str_starts_with($sql,'SELECT ')&&!str_contains($sql,'SELECT *'),'public fixture observes SELECT-only bounded snapshots');
    if(str_contains($sql,'public_media_owner'))publicCheck(str_contains($sql,'CASE WHEN')&&str_contains($sql,'OCTET_LENGTH(COALESCE(post_content')&&str_ends_with($sql,'LIMIT 2'),'owner longtext bounded before row transport');
    if(str_contains($sql,'public_media_metadata'))publicCheck(str_contains($sql,'bounds.total_bytes<=')&&str_contains($sql,'per.key_count=1')&&str_contains($sql,'BINARY meta_key IN')&&str_ends_with($sql,'LIMIT 11'),'metadata bytes duplicates and fixed keys bounded in SQL');
}

$store->onRead=static function()use(&$posts){$posts[10]->post_status='draft';};
check($media->serve($request) instanceof WP_Error,'public publication revoked during storage read');$posts[10]->post_status='publish';
$store->onRead=static function()use(&$posts){$posts[10]->post_content='';};
check($media->serve($request) instanceof WP_Error,'public card reference removed during storage read');
$store->onRead=null;$posts[10]->post_status='draft';$posts[10]->post_content=json_encode([$card]);
$authorized=false;$reads=$store->reads;$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===403 && $store->reads===$reads,'view authority denied before storage');$authorized=true;
$store->onRead=static function()use(&$authorized){$authorized=false;};
$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===401,'private session revoked during card read');$authorized=true;
$store->onRead=static function()use(&$posts){$posts[10]->post_content='';};
$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===404,'private card removed during storage read');
$store->onRead=static function()use(&$meta){$meta[3]['_weact_cms_media_fenced']='1';};$posts[10]->post_content=json_encode([$card]);
$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===404,'card attachment fenced during storage read');
check($media->libraryForBridge($lq)['total']===0,'fenced card attachment omitted from library');unset($meta[3]['_weact_cms_media_fenced']);$store->onRead=null;
$posts[10]->post_content='';$reads=$store->reads;
check($media->readForBridge($q) instanceof WP_Error && $store->reads===$reads,'unreferenced attachment parent grants nothing');
check($media->libraryForBridge($lq)['total']===0,'removed card never listed');
$bad=$card;$bad['attrs']['thumbnail']['id']=4;
$extra=$card;$extra['attrs']['unsafe']=true;
$ownerMismatch=$card;$ownerMismatch['innerHTML']=str_replace('/cms-media/10/','/cms-media/11/',$ownerMismatch['innerHTML']);$ownerMismatch['innerContent']=[$ownerMismatch['innerHTML']];
$rawOnly=$card;$rawOnly['attrs']=[];
$versionOnly=$card;$versionOnly['attrs']=['weactNextCms'=>1,'weactLinkCard'=>2];
foreach([$bad,$extra,$ownerMismatch,$rawOnly,$versionOnly,['blockName'=>'core/html','attrs'=>['thumbnail'=>['id'=>3]],'innerHTML'=>'<img src="'.$src.'">','innerBlocks'=>[]]]as$invalid){
    $posts[10]->post_content=json_encode([$invalid]);$reads=$store->reads;
    $r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===404 && $store->reads===$reads,'unvalidated HTML cannot grant image access');
    check($media->libraryForBridge($lq)['total']===0,'unvalidated HTML cannot add inventory');
}
$posts[10]->post_content=json_encode([$card]);$metadataReads=0;
$GLOBALS['media_meta_hook']=static function($id,$key)use(&$metadataReads,&$posts){if($id===3 && $key==='_wp_attachment_image_alt' && ++$metadataReads===2)$posts[10]->post_content='';};
$r=$media->libraryForBridge($lq);check($r instanceof WP_Error && $r->data['status']===404,'card removed during second library metadata scan');unset($GLOBALS['media_meta_hook']);
$posts[10]->post_content=json_encode([$card]);$metadataReads=0;
$GLOBALS['media_meta_hook']=static function($id,$key)use(&$metadataReads,&$authorized){if($id===3 && $key==='_wp_attachment_image_alt' && ++$metadataReads===2)$authorized=false;};
$r=$media->libraryForBridge($lq);check($r instanceof WP_Error && $r->data['status']===401,'viewer revoked during second card library scan');unset($GLOBALS['media_meta_hook']);$authorized=true;
$posts[10]->post_status='trash';check($media->readForBridge($q) instanceof WP_Error && $media->libraryForBridge($lq) instanceof WP_Error,'trashed owner stays hidden');
echo 'Next CMS link thumbnail media '.($checks-$start)." assertions passed\n";

// Additional current-SQL proof retains the original private/public assertion set.
function resetPublicCard(){
    $GLOBALS['posts'][10]->post_status='publish';$GLOBALS['posts'][10]->post_content=json_encode([$GLOBALS['card']]);$GLOBALS['store']->bytes=$GLOBALS['bytes'];$GLOBALS['store']->onRead=null;$GLOBALS['wpdb']->onQuery=null;$GLOBALS['wpdb']->queries=[];$GLOBALS['publicFilters']=[];
    unset($GLOBALS['meta'][3]['_weact_cms_media_fenced']);$GLOBALS['meta'][3][\Weact\CmsMedia::META]=$GLOBALS['manifest'];
}
foreach(['owner_before_storage','manifest_before_storage','sql_failure']as$case){
    resetPublicCard();$metadataQueries=0;$wpdb->onQuery=static function($sql)use($case,&$metadataQueries){
        if($case==='sql_failure')throw new RuntimeException('Synthetic source unavailable');
        if(!str_contains($sql,'public_media_metadata'))return;$metadataQueries++;
        if($case==='owner_before_storage'&&$metadataQueries===1)$GLOBALS['posts'][10]->post_content='';
        if($case==='manifest_before_storage'&&$metadataQueries===2)$GLOBALS['meta'][3][\Weact\CmsMedia::META]['version']=2;
    };
    $reads=$store->reads;$r=$media->serve($request);publicCheck($r instanceof WP_Error&&$r->data['status']===404,'fresh SQL source drift is hidden');publicCheck($store->reads===$reads&&$publicFilters===[],'pre-storage drift refuses bytes and cleans scoped filters');
}
resetPublicCard();$store->onRead=static function(){publicCheck($GLOBALS['publicFilters']===[],'metadata filter does not leak into storage callback');$GLOBALS['posts'][10]->post_title='changed synthetic owner';};
$r=$media->serve($request);publicCheck($r instanceof WP_Error&&$r->data['status']===404&&$publicFilters===[],'whole owner snapshot drift after storage never emits bytes');
resetPublicCard();$posts[10]->post_content=str_repeat('x',1048577);$reads=$store->reads;$r=$media->serve($request);publicCheck($r instanceof WP_Error&&$store->reads===$reads&&$publicFilters===[],'oversized owner row is refused before bytes');
resetPublicCard();$meta[3][\Weact\CmsMedia::META]=str_repeat('x',65537);$reads=$store->reads;$r=$media->serve($request);publicCheck($r instanceof WP_Error&&$store->reads===$reads&&$publicFilters===[],'oversized metadata row is refused before bytes');
foreach(['owner'=>'11','version'=>'2','uuid'=>'b1421946-9047-4c01-b648-994433365967','sha'=>str_repeat('0',64)]as$key=>$value){resetPublicCard();$params=['owner'=>'10','attachment'=>'3','uuid'=>$uuid,'version'=>'1','sha'=>$sha,'variant'=>'detail_960'];$params[$key]=$value;$reads=$store->reads;$r=$media->serve(new ThumbnailMediaRequest($params));publicCheck($r instanceof WP_Error&&$r->data['status']===404&&$store->reads===$reads&&$publicFilters===[],'stale canonical public identity grants no bytes');}
resetPublicCard();$r=$media->serve($request);publicCheck($r instanceof WP_REST_Response&&$r->data===$bytes&&$publicFilters===[],'fresh canonical card succeeds after failed reads');
echo 'Next CMS link thumbnail snapshots '.$publicChecks." assertions passed\n";
