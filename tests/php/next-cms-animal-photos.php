<?php
declare(strict_types=1);
namespace Weact {final class Storage {public static $after=null;public static int $reads=0;public function get($kind,$key){self::$reads++;if(self::$after)(self::$after)();return $GLOBALS['photoBytes'];}}}
namespace {require __DIR__.'/next-cms-animals.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalPhotoBridge.php';
use Weact\Repository as R;use Weact\Storage as S;use Weact\DomainAnimalPhotoBridge as P;
reset_actor();R::$rows=[$row];$count=0;
$image=imagecreatetruecolor(2,2);ob_start();imagewebp($image,null,82);$photoBytes=ob_get_clean();imagedestroy($image);
$asset='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';$sha=hash('sha256',$photoBytes);
function photo_rows($asset,$sha,$bytes){$base=['asset_id'=>'10','asset_public_id'=>$asset,'asset_version'=>'1','processing_status'=>'ready','rights_status'=>'pending','alt_text'=>"사진\n설명",'position'=>'0','derivative_version'=>'1','mime_type'=>'image/webp','byte_size'=>(string)strlen($bytes),'width_px'=>'2','height_px'=>'2','sha256'=>$sha];return [array_replace($base,['derivative_id'=>'21','variant'=>'card_320','object_key'=>"derivatives/$asset/v1/webp-v1/card_320.webp"]),array_replace($base,['derivative_id'=>'22','variant'=>'detail_960','object_key'=>"derivatives/$asset/v1/webp-v1/detail_960.webp"])];}
$photos=photo_rows($asset,$sha,$photoBytes);R::$photoRows=$photos;
$list=P::listing($uuid,'3');check(array_keys($list)===['id','version','items'] && $list['id']===$uuid && $list['version']===3);check(count($list['items'])===1);$item=$list['items'][0];check(array_keys($item)===['assetId','assetVersion','alt','processingStatus','rightsStatus','variants']);check($item['assetId']===$asset && $item['assetVersion']===1 && $item['alt']==="사진\n설명" && $item['rightsStatus']==='pending');check(array_keys($item['variants'])===['card_320','detail_960'] && $item['variants']['card_320']===['sha'=>$sha,'width'=>2,'height'=>2,'byteSize'=>strlen($photoBytes)]);check(S::$reads===0);
$readsBefore=S::$reads;R::$afterPhotos=function(){R::$rows[0]['deleted_at']='now';};status(P::bytes($uuid,3,$asset,1,'card_320',$sha),404);check(S::$reads===$readsBefore);R::$afterPhotos=null;R::$rows=[$row];
$binary=P::bytes($uuid,3,$asset,1,'card_320',$sha);check($binary===['bytes'=>$photoBytes,'mime'=>'image/webp']);check(S::$reads===1);
foreach(['pending','processing','failed','quarantined','deleted']as$processingCase){R::$photoRows=[array_replace($photos[0],['processing_status'=>$processingCase,'variant'=>null,'derivative_id'=>null])];check(P::listing($uuid,3)['items'][0]['variants']===null);status(P::bytes($uuid,3,$asset,1,'card_320',$sha),404);}R::$photoRows=$photos;
foreach(['pending','authorized','self_created','rejected']as$rights){R::$photoRows=array_map(fn($p)=>array_replace($p,['rights_status'=>$rights]),$photos);check(P::listing($uuid,3)['items'][0]['rightsStatus']===$rights);check(is_array(P::bytes($uuid,3,$asset,1,'card_320',$sha)));}R::$photoRows=$photos;
foreach(['0','01',[],3.0,'9007199254740992']as$v)status(P::listing($uuid,$v),400);status(P::listing('bad',3),400);status(P::listing($uuid,4),409);status(P::listing('22345678-1234-4234-8234-123456789abc',3),404);
foreach([[$asset,0,'card_320',$sha],['bad',1,'card_320',$sha],[$asset,1,'detail_1600',$sha],[$asset,1,'card_320',strtoupper($sha)]]as$args)status(P::bytes($uuid,3,...$args),400);
status(P::bytes($uuid,3,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',1,'card_320',$sha),404);status(P::bytes($uuid,3,$asset,2,'card_320',$sha),409);status(P::bytes($uuid,3,$asset,1,'card_320',str_repeat('a',64)),409);
foreach(['valid','disabled','manage','role','changed']as$kind){reset_actor();R::$afterPhotos=function()use($kind){$GLOBALS['state'][$kind]=match($kind){'valid','manage'=>false,'disabled','changed'=>true,'role'=>'admin'};};status(P::listing($uuid,3),in_array($kind,['valid','disabled'])?401:403);}reset_actor();R::$afterPhotos=null;
foreach(['valid','disabled','manage','role','changed']as$kind){reset_actor();S::$after=function()use($kind){$GLOBALS['state'][$kind]=match($kind){'valid','manage'=>false,'disabled','changed'=>true,'role'=>'admin'};};status(P::bytes($uuid,3,$asset,1,'card_320',$sha),in_array($kind,['valid','disabled'])?401:403);}reset_actor();S::$after=null;
S::$after=function(){R::$rows[0]['version']=4;};status(P::bytes($uuid,3,$asset,1,'card_320',$sha),409);R::$rows=[$row];S::$after=function(){R::$rows[0]['deleted_at']='now';};status(P::bytes($uuid,3,$asset,1,'card_320',$sha),404);R::$rows=[$row];S::$after=function(){R::$rows[0]['protection_status']='deceased';};status(P::bytes($uuid,3,$asset,1,'card_320',$sha),404);R::$rows=[$row];S::$after=null;
foreach(['unlink','version','sha','rights','alt','position','status']as$kind){R::$photoRows=$photos;S::$after=function()use($kind){if($kind==='unlink'){R::$photoRows=[];return;}foreach(R::$photoRows as&$p)$p[match($kind){'version'=>'asset_version','sha'=>'sha256','rights'=>'rights_status','alt'=>'alt_text','position'=>'position','status'=>'processing_status'}]=match($kind){'version'=>'2','sha'=>str_repeat('a',64),'rights'=>'rejected','alt'=>'다름','position'=>'1','status'=>'processing'};};$v=P::bytes($uuid,3,$asset,1,'card_320',$sha);check($v instanceof WP_Error && in_array($v->data['status'],[404,409],true));}S::$after=null;R::$photoRows=$photos;
foreach([['width_px'=>'321'],['byte_size'=>'0'],['object_key'=>'originals/private/source.jpg'],['mime_type'=>'image/png'],['rights_status'=>'bad'],['alt_text'=>str_repeat('가',501)],['asset_public_id'=>'bad'],['asset_version'=>'0']]as$bad){R::$photoRows=[array_replace($photos[0],$bad),$photos[1]];status(P::listing($uuid,3),503);}R::$photoRows=[$photos[0]];status(P::listing($uuid,3),503);R::$photoRows=[$photos[0],$photos[0],$photos[1]];status(P::listing($uuid,3),503);R::$photoRows=$photos;
$original=$photoBytes;$photoBytes.='changed';status(P::bytes($uuid,3,$asset,1,'card_320',$sha),503);$photoBytes=$original;
$wpdb->last_error='private';status(P::listing($uuid,3),503);$wpdb->last_error='';
R::$photoRows=[];check(P::listing($uuid,3)['items']===[]);R::$photoRows=$photos;
// Portrait details may be taller than960; the existing producer caps width.
R::$photoRows[1]['width_px']='800';R::$photoRows[1]['height_px']='1200';check(P::listing($uuid,3)['items'][0]['variants']['detail_960']['height']===1200);R::$photoRows=$photos;
$reads=0;R::$after=function()use(&$reads){if(++$reads===2)$GLOBALS['state']['valid']=false;};status(P::listing($uuid,3),401);reset_actor();R::$afterPhotos=null;
// Optional native caption: exact plain text, no fabricated legacy field.
reset_actor();R::$after=null;R::$afterPhotos=null;R::$rows=[$row];S::$after=null;
foreach([null,'',"사진 설명\n둘째 줄\t끝\r",'<script>alert(1)</script>',str_repeat('😀',4000)]as$caption){
 R::$photoRows=array_map(fn($p)=>array_replace($p,['caption'=>$caption]),$photos);
 $list=P::listing($uuid,3);check(is_array($list) && array_key_exists('caption',$list['items'][0]) && $list['items'][0]['caption']===$caption);
 check(is_array(P::bytes($uuid,3,$asset,1,'card_320',$sha)));
}
foreach([42,false,[],str_repeat('😀',4001),"bad\x00", "bad\x7f", "\xff"]as$caption){R::$photoRows=array_map(fn($p)=>array_replace($p,['caption'=>$caption]),$photos);status(P::listing($uuid,3),503);}
// Presence and value must agree across derivatives in both directions.
foreach([null,'', '현재 설명']as$initialCaption){R::$photoRows=$photos;R::$photoRows[0]['caption']=$initialCaption;status(P::listing($uuid,3),503);}
foreach([['caption'=>null],['caption'=>'changed']]as$patch){R::$photoRows=$photos;R::$photoRows[1]=array_replace(R::$photoRows[1],$patch);status(P::listing($uuid,3),503);}
R::$photoRows=[array_replace($photos[0],['processing_status'=>'pending','variant'=>null,'derivative_id'=>null,'caption'=>'대기 사진 설명'])];check(P::listing($uuid,3)['items'][0]['caption']==='대기 사진 설명');
foreach(['added','removed','changed','null']as$kind){R::$photoRows=array_map(fn($p)=>array_replace($p,['caption'=>'현재 설명']),$photos);if($kind==='added')R::$photoRows=$photos;
 S::$after=function()use($kind){foreach(R::$photoRows as&$p){if($kind==='removed')unset($p['caption']);else$p['caption']=$kind==='null'?null:'바뀐 설명';}unset($p);};status(P::bytes($uuid,3,$asset,1,'card_320',$sha),409);
}S::$after=null;R::$photoRows=$photos;
check(!array_key_exists('caption',P::listing($uuid,3)['items'][0]));
// The legitimate bounded 40-photo response exceeds the old 512KiB envelope.
R::$photoRows=[];for($i=0;$i<40;$i++){
 $nativeAsset=sprintf('%08x-aaaa-4aaa-8aaa-%012x',$i+1,$i+1);
 foreach(photo_rows($nativeAsset,$sha,$photoBytes)as$n=>$p)R::$photoRows[]=array_replace($p,['asset_id'=>(string)(100+$i),'position'=>(string)$i,'derivative_id'=>(string)(1000+2*$i+$n),'caption'=>str_repeat('😀',4000)]);
}
$maxList=P::listing($uuid,3);check(is_array($maxList) && count($maxList['items'])===40);$encoded=json_encode($maxList,JSON_THROW_ON_ERROR);check(strlen($encoded)>524288 && strlen($encoded)<=4194304);check($maxList['items'][39]['caption']===str_repeat('😀',4000));R::$photoRows=$photos;

P::register();($hooks['rest_api_init'])();check(count($routes)===5);foreach($routes as$route)check($route['methods']==='GET');
echo 'Next CMS animal photos '.$count.' assertions passed'.PHP_EOL;}
