<?php
declare(strict_types=1);
namespace {
    $rows=[];$meta=[];$queries=[];$assertions=0;
    function get_posts(array $query):array {global $rows,$queries;$queries[]=$query;return $rows;}
    function get_post(int $id){global $rows;foreach($rows as$row)if($row->ID===$id)return $row;return null;}
    function get_post_meta(int $id,string $key,bool $single=true){global $meta;return $meta[$id][$key]??'';}
    function check(bool $ok,string $label):void {global $assertions;$assertions++;if(!$ok)throw new \RuntimeException($label);}
    function refused(callable $call,string $label):void {try{$call();}catch(\RuntimeException $e){check($e->getMessage()==='CMS source image unavailable',$label.' generic error');return;}throw new \RuntimeException($label.' accepted');}
    require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';
    require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMedia.php';
    require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsImportMedia.php';
    $url='https://weactkorea.org/base/component/board/board_16/u_image/181/1687105431_1.JPEG';
    function fixture(string $url):void {
        global $rows,$meta,$queries;
        $rows=[(object)['ID'=>1020,'post_type'=>'attachment','post_status'=>'inherit']];$queries=[];
        $uuid='11111111-1111-4111-8111-111111111111';$variants=[];
        foreach(['card_320'=>320,'card_640'=>640,'detail_960'=>960,'detail_1600'=>1600]as$name=>$width){
            $variants[$name]=['key'=>"cms/derivatives/$uuid/v1/webp-v1/$name.webp",'mime'=>'image/webp',
                'sha256'=>str_repeat('a',64),'width'=>$width,'height'=>$width,'bytes'=>123];
        }
        $meta=[1020=>['_weact_cms_source_url'=>$url,'_weact_cms_media'=>['uuid'=>$uuid,'version'=>1,'variants'=>$variants],
            '_wp_attached_file'=>"weact-cms-private/$uuid/v1/detail_1600.webp"]];
    }
    fixture($url);check(\Weact\CmsImportMedia::existing($url)===1020,'healthy manifest reused');
    check($queries[0]['post_type']==='attachment' && $queries[0]['post_status']==='inherit','native attachment scope');
    check($queries[0]['meta_key']==='_weact_cms_source_url' && $queries[0]['meta_value']===$url,'exact URL identity');
    check($queries[0]['numberposts']===2,'bounded duplicate detection');
    $rows=[];check(\Weact\CmsImportMedia::existing($url)===null,'missing source permits new image');
    $bad=['missing manifest','fenced','false-like fence','marker mismatch','source mismatch',
        'missing variant','invalid hash','cross asset key','non-image type','trash','draft','zero id'];
    foreach($bad as$case){
        fixture($url);
        switch($case){
            case 'missing manifest':$meta[1020]['_weact_cms_media']='';break;
            case 'fenced':$meta[1020]['_weact_cms_media_fenced']='1';break;
            case 'false-like fence':$meta[1020]['_weact_cms_media_fenced']='0';break;
            case 'marker mismatch':$meta[1020]['_wp_attached_file']='uploads/public.jpg';break;
            case 'source mismatch':$meta[1020]['_weact_cms_source_url']=$url.'other';break;
            case 'missing variant':$meta[1020]['_weact_cms_media']['variants']['card_640']=null;break;
            case 'invalid hash':$meta[1020]['_weact_cms_media']['variants']['detail_960']['sha256']='bad';break;
            case 'cross asset key':$meta[1020]['_weact_cms_media']['variants']['detail_960']['key']='cms/other.webp';break;
            case 'non-image type':$rows[0]->post_type='weact_story';break;
            case 'trash':$rows[0]->post_status='trash';break;
            case 'draft':$rows[0]->post_status='draft';break;
            case 'zero id':$rows[0]->ID=0;break;
        }
        $before=serialize([$rows,$meta]);refused(fn()=>\Weact\CmsImportMedia::existing($url),$case);
        check(serialize([$rows,$meta])===$before,$case.' no mutation');
    }
    fixture($url);$rows[]=clone $rows[0];$rows[1]->ID=1022;
    refused(fn()=>\Weact\CmsImportMedia::existing($url),'ambiguous attachments');
    fixture($url);$meta[1021]=['_weact_cms_media_fenced'=>'1'];
    check(\Weact\CmsImportMedia::existing($url)===1020,'unmatched fenced orphan preserved');
    check($meta[1021]===['_weact_cms_media_fenced'=>'1'],'orphan unchanged');
    echo "CMS import media assertions passed: $assertions\n";
}
