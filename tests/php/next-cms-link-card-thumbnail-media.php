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
