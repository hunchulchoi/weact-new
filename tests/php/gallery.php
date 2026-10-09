<?php
declare(strict_types=1);
namespace Weact { class Storage {} }
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/Policy.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Media.php';
define('ARRAY_A','ARRAY_A');
function rest_url($path){return 'https://site.example/api/'.$path;}
class GalleryRows {
    public $prefix='test_';public $last_error='';public $widths=[960,1600];
    public function prepare($sql,...$args){return $sql;}
    public function get_results($sql,$type){$rows=[];foreach(['card_320'=>320,'card_640'=>640,'detail_960'=>$this->widths[0],'detail_1600'=>$this->widths[1]] as$name=>$width){$rows[]=['public_id'=>'media-id','asset_version'=>2,'alt_text'=>'합성 사진','position'=>0,'sha256'=>hash('sha256',$name),'variant'=>$name,'width_px'=>$width,'height_px'=>(int)($width*0.75)];}return $rows;}
}
$db=new GalleryRows();$media=new \Weact\Media($db,new \Weact\Storage());
$animal=['id'=>1,'public_id'=>'owner','version'=>3,'name'=>'합성','publication_status'=>'published','protection_status'=>'in_care'];
$photo=$media->publicGallery($animal)[0];
if($photo['detail_width']!==1600 || $photo['detail_height']!==1200 || !str_contains($photo['detail_srcset'],'detail_960.webp 960w') || !str_contains($photo['detail_srcset'],'detail_1600.webp 1600w'))throw new RuntimeException('Actual detail sizes missing');
$db->widths=[32,32];$photo=$media->publicGallery($animal)[0];
if(substr_count($photo['detail_srcset'],'32w')!==1 || $photo['detail_width']!==32)throw new RuntimeException('Duplicate descriptor or enlargement');
$animal['publication_status']='hidden';
if($media->publicGallery($animal)!==[])throw new RuntimeException('Private gallery metadata leaked');
echo "gallery responsive assertions passed\n";
}
