<?php
declare(strict_types=1);
// Reuse the real WebP manifest and offline CMS/session stubs; independent library assertions follow.
require __DIR__.'/next-cms-media.php';
function wp_strip_all_tags($value){return strip_tags((string)$value);}
class LibraryPost extends WP_Post {public string $post_excerpt='';}
$posts[3]=new LibraryPost(3,'attachment','inherit',10);
$posts[10]->post_status='draft';$posts[10]->post_content=json_encode([['blockName'=>'core/gallery','attrs'=>['ids'=>[3,3]]]]);
$posts[3]->post_excerpt='<b>원본 캡션</b>';$meta[3]['_wp_attachment_image_alt']='구조 동물';
$lq=['resource'=>'stories.rescue','id'=>'10','page'=>'1','perPage'=>'20'];$start=$checks;$storageReads=$store->reads;
$r=$media->libraryForBridge($lq);
check(is_array($r) && $r['total']===1 && count($r['items'])===1 && !$r['hasMore'],'saved IDs deduplicated');
$item=$r['items'][0];check($item['alt']==='구조 동물' && $item['caption']==='원본 캡션','safe native display text');
foreach(['thumbnail'=>'card_320','image'=>'detail_960']as$key=>$variant){$i=$item[$key];check($i['resource']==='stories.rescue' && $i['id']==='wp:10' && $i['attachment']===3 && $i['variant']===$variant && $i['sha']===$sha,'resource bound derivative identities');}
check(!preg_match('/weact-cms-private|derivatives|originals|_wpnonce|restNonce|"key"/',json_encode($r)),'no private key or credential');
check($store->reads===$storageReads,'metadata library never reads object storage');
foreach([['actor'=>'7'],['id'=>'01'],['page'=>'0'],['page'=>'100001'],['perPage'=>'51'],['perPage'=>['20']],['resource'=>'animals']]as$bad){$r=$media->libraryForBridge(array_merge($lq,$bad));check($r instanceof WP_Error && $r->data['status']===400,'strict library query');}
$authorized=false;$r=$media->libraryForBridge($lq);check($r instanceof WP_Error && $r->data['status']===403,'view permission required');$authorized=true;
$posts[4]=new LibraryPost(4,'attachment','inherit',10);$meta[4]=$meta[3];$posts[4]->post_excerpt='다음 사진';
check($media->libraryForBridge($lq)['total']===1,'unreferenced parent not listed');
$posts[10]->post_content=json_encode([['blockName'=>'core/gallery','attrs'=>['ids'=>[4,3,4]]]]);
$r=$media->libraryForBridge(array_merge($lq,['perPage'=>'1']));check($r['total']===2 && count($r['items'])===1 && $r['items'][0]['id']===4 && $r['hasMore'],'saved order pagination');
$r=$media->libraryForBridge(array_merge($lq,['perPage'=>'1','page'=>'2']));check($r['items'][0]['id']===3 && !$r['hasMore'],'second page');
$meta[4]['_weact_cms_media_fenced']='1';check($media->libraryForBridge($lq)['total']===1,'fenced attachment omitted');unset($meta[4]['_weact_cms_media_fenced']);
$posts[3]->post_status='trash';check($media->libraryForBridge($lq)['total']===1,'trashed attachment omitted');$posts[3]->post_status='inherit';
$posts[10]->post_status='trash';$r=$media->libraryForBridge($lq);check($r instanceof WP_Error && $r->data['status']===404,'trashed owner denied');$posts[10]->post_status='draft';
$posts[10]->post_content='';$r=$media->libraryForBridge($lq);check($r['total']===0 && $r['items']===[],'removed refs hidden');
$posts[10]->post_content=json_encode([['blockName'=>'core/image','attrs'=>['id'=>3]]]);
$metadataReads=0;$GLOBALS['media_meta_hook']=static function($id,$key)use(&$metadataReads,&$authorized){
    if($id===3 && $key==='_wp_attachment_image_alt' && ++$metadataReads===2)$authorized=false;
};
$r=$media->libraryForBridge($lq);check($metadataReads===2 && $r instanceof WP_Error && $r->data['status']===401,'token revoked during second metadata scan');
$authorized=true;unset($GLOBALS['media_meta_hook']);
$metadataReads=0;$original=$posts[10];$GLOBALS['media_meta_hook']=static function($id,$key)use(&$metadataReads,&$posts){
    if($id===3 && $key==='_wp_attachment_image_alt' && ++$metadataReads===2){$posts[10]=clone $posts[10];$posts[10]->post_content='';}
};
$r=$media->libraryForBridge($lq);check($r instanceof WP_Error && $r->data['status']===404,'reference removed during second metadata scan');
$posts[10]=$original;unset($GLOBALS['media_meta_hook']);
$posts[10]->post_content='';$meta[10]['_thumbnail_id']=3;$metadataReads=0;
$GLOBALS['media_meta_hook']=static function($id,$key)use(&$metadataReads,&$meta){
    if($id===3 && $key==='_wp_attachment_image_alt' && ++$metadataReads===2)$meta[10]['_thumbnail_id']='';
};
$r=$media->libraryForBridge($lq);check($r instanceof WP_Error && $r->data['status']===404,'thumbnail removed during second metadata scan');
unset($GLOBALS['media_meta_hook']);$posts[10]->post_content=json_encode([['blockName'=>'core/image','attrs'=>['id'=>3]]]);
$meta[3]['_wp_attachment_image_alt']=str_repeat('가',1999).'😀';
$r=$media->libraryForBridge($lq);check(strlen(mb_convert_encoding($r['items'][0]['alt'],'UTF-16LE','UTF-8'))<=4000 && mb_check_encoding($r['items'][0]['alt'],'UTF-8'),'UTF16 unit limit never splits emoji');
$posts[10]->post_content=json_encode([['blockName'=>'core/image','attrs'=>['id'=>3]]]);
foreach(['uuid','sha']as$bad){
    $meta[3][\Weact\CmsMedia::META]=$manifest;
    if($bad==='uuid')$meta[3][\Weact\CmsMedia::META]['uuid']=['malformed'];else $meta[3][\Weact\CmsMedia::META]['variants']['detail_960']['sha256']=['malformed'];
    check($media->libraryForBridge($lq)['total']===0,'malformed manifest scalar type omitted');
}
$meta[3][\Weact\CmsMedia::META]=$manifest;
foreach([['blockName'=>'core/cover','attrs'=>['id'=>3]],['blockName'=>'core/media-text','attrs'=>['mediaId'=>3]],['blockName'=>'core/gallery','innerBlocks'=>[['blockName'=>'core/image','attrs'=>['id'=>3]]]]]as$block){
    $posts[10]->post_content=json_encode([$block]);check($media->libraryForBridge($lq)['items'][0]['id']===3,'cover media-text nested references listed');
}
$posts[10]->post_content=json_encode([['blockName'=>'core/gallery','attrs'=>['ids'=>range(1,1001)]]]);
$capacity=false;try{$media->libraryForBridge($lq);}catch(RuntimeException $e){$capacity=true;}check($capacity,'over-capacity list fails closed before inventory enumeration');
$meta[10]['_thumbnail_id']=3;
$featured=$media->featuredForBridge($posts[10],'stories.rescue');
check($featured['id']===3 && $featured['image']['id']==='wp:10','featured reads native thumbnail without traversing oversized body');
$posts[10]->post_content='';
check($featured['alt']===$media->libraryForBridge(array_merge($lq,['id'=>'10']))['items'][0]['alt'],'featured safe text matches library');
$meta[3]['_weact_cms_media_fenced']='1';check($media->featuredForBridge($posts[10],'stories.rescue')===null,'fenced featured hidden');unset($meta[3]['_weact_cms_media_fenced']);
$meta[10]['_thumbnail_id']='';check($media->featuredForBridge($posts[10],'stories.rescue')===null,'absent featured is explicit null');
echo 'Next CMS library '.($checks-$start)." assertions passed\n";
