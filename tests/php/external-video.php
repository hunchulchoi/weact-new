<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Animal.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ExternalVideo.php';
use Weact\ExternalVideo;
$id='Abc_123-XyZ';$n=0;
foreach(['https://youtu.be/'.$id,'https://www.youtube.com/watch?v='.$id.'&t=5','https://m.youtube.com/shorts/'.$id,'https://www.youtube-nocookie.com/embed/'.$id] as$url){
    $rows=ExternalVideo::normalizeEntries([['url'=>$url,'label'=>'합성 영상']]);$n++;
    if($rows[0]['embed_url']!=='https://www.youtube-nocookie.com/embed/'.$id || $rows[0]['provider']!=='YouTube')throw new RuntimeException('Safe YouTube embed expected');
}
$rows=ExternalVideo::normalizeEntries([['url'=>'https://vimeo.com/123456789']]);$n++;
if($rows[0]['embed_url']!=='https://player.vimeo.com/video/123456789')throw new RuntimeException('Vimeo embed expected');
foreach(['javascript:alert(1)','http://youtu.be/'.$id,'https://evil.example/embed/'.$id,'https://youtube.com.evil.example/watch?v='.$id,'https://user:pw@youtube.com/watch?v='.$id,'https://youtube.com:443/watch?v='.$id,'https://youtu.be/../'.$id,'https://youtu.be/'.$id.'/extra','https://youtube.com/watch?v[]=foo','https://youtu.be/short','https://vimeo.com/123?autoplay=1#x'] as$url){
    try{ExternalVideo::normalizeEntries([['url'=>$url]]);throw new RuntimeException('Unsafe video accepted');}catch(DomainException $expected){$n++;}
}
foreach([[['url'=>'https://youtu.be/'.$id],['url'=>'https://youtube.com/watch?v='.$id]],array_fill(0,4,['url'=>'https://youtu.be/'.$id]),[['url'=>'https://youtu.be/'.$id,'label'=>[]]]] as$bad){
    try{ExternalVideo::normalizeEntries($bad);throw new RuntimeException('Invalid video list accepted');}catch(DomainException $expected){$n++;}
}
echo "$n external video assertions passed\n";
