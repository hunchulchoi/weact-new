<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';
$n=0;
function image_assert($actual,$expected,$message){global $n;$n++;if($actual!==$expected)throw new RuntimeException($message);}
function image_reject($bytes,$mime){global $n;try{\Weact\ImageProcessor::process($bytes,$mime);throw new RuntimeException('Invalid image accepted');}catch(DomainException $expected){$n++;}}
$im=new Imagick();$im->newImage(800,400,'#dde9d3');$im->setImageFormat('png');$im->setImageProperty('comment','GPS: private metadata');$png=$im->getImageBlob();
$variants=\Weact\ImageProcessor::process($png,'image/png');
image_assert(array_keys($variants),['card_320','card_640','detail_960','detail_1600'],'Four variants');
image_assert([$variants['card_320']['width'],$variants['card_320']['height']],[320,320],'Square card');
image_assert([$variants['card_640']['width'],$variants['card_640']['height']],[400,400],'Small source not enlarged');
image_assert([$variants['detail_1600']['width'],$variants['detail_1600']['height']],[800,400],'Detail ratio/no enlargement');
foreach($variants as $v){$decoded=new Imagick();$decoded->readImageBlob($v['bytes']);image_assert(strtolower($decoded->getImageFormat()),'webp','Real WebP');image_assert($decoded->getImageProfiles('*',false),[],'Metadata removed');image_assert($v['sha256'],hash('sha256',$v['bytes']),'Hash matches');}
image_reject($png,'image/jpeg');image_reject('<svg xmlns="http://www.w3.org/2000/svg"></svg>','image/png');
image_reject(substr($png,0,40),'image/png');image_reject(str_repeat('x',20971521),'image/png');
$anim=new Imagick();for($i=0;$i<2;$i++){$frame=new Imagick();$frame->newImage(16,16,$i?'red':'blue');$frame->setImageFormat('webp');$frame->setImageDelay(20);$anim->addImage($frame);}$anim->setImageFormat('webp');image_reject($anim->getImagesBlob(),'image/webp');
echo "$n image processor assertions passed\n";
