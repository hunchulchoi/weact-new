<?php
declare(strict_types=1);
require __DIR__.'/next-cms-photo-body.php';
$start=$checks;$meta=[];
$second=str_replace(['data-attachment="3"','attachment=3'],['data-attachment="4"','attachment=4'],$figure);
$gallery='<div data-weact-gallery="1">'.$figure.$second.'</div>';
$r=\Weact\CmsEditorBody::prepare('<p>앞</p>'.$gallery.'<p>뒤</p>',$post,'stories.rescue');
check(is_array($r),'gallery wire accepted');
$blocks=parse_blocks($r['html']);$g=array_values(array_filter($blocks,fn($b)=>$b['blockName']==='core/gallery'))[0];
check($g['attrs']===['weactNextCms'=>1] && count($g['innerBlocks'])===2,'native gallery marker and ordered child images');
check(array_column(array_column($g['innerBlocks'],'attrs'),'id')===[3,4],'gallery image order retained');
check(count($r['photos'])===2 && \Weact\CmsEditorBody::supportedNative($r['html'],$post),'canonical gallery editable');
check(wp_kses($r['html'],'post')===$r['html'],'gallery is actual WordPress KSES fixed point');
check(!str_contains($r['html'],'data-weact-gallery') && !str_contains($r['html'],'/api/cms/'),'wire gallery not stored');
foreach(['<div data-weact-gallery="1"></div>','<div data-weact-gallery="1">'.$figure.'</div>',str_replace('<div ','<div class="extra" ',$gallery),str_replace('>'.$figure,'><p>extra</p>'.$figure,$gallery),'<div data-weact-gallery="1">'.$gallery.$second.'</div>','<div data-weact-gallery="1">'.str_repeat($figure,21).'</div>']as$bad){
    check(\Weact\CmsEditorBody::prepare($bad,$post,'stories.rescue') instanceof WP_Error,'unsafe gallery rejected');
}
check(!\Weact\CmsEditorBody::supportedNative(str_replace('has-nested-images','has-nested-images extra',$r['html']),$post),'legacy gallery attributes protected');
$mixed=\Weact\CmsEditorBody::prepare($figure.$gallery,$post,'stories.rescue');check(count($mixed['photos'])===3,'single and gallery images coexist');
$identity=['resource'=>'stories.rescue','id'=>'wp:10','attachment'=>3,'uuid'=>$uuid,'version'=>1,'sha'=>$sha,'variant'=>'detail_960'];
$featured=\Weact\CmsEditorBody::prepare('<p>표지</p>',$post,'stories.rescue',$identity);
check(count($featured['photos'])===1 && $featured['featuredId']===3 && $featured['html']==='<p>표지</p>','featured-only photo validates without body insertion');
$authorized=false;check(\Weact\CmsEditorBody::prepare('<p>표지</p>',$post,'stories.rescue',$identity) instanceof WP_Error,'featured authorization enforced');$authorized=true;
foreach(['</figure>','</div>']as$literal){
    $quoted=preg_replace('/alt="[^"]*"/','alt="'.$literal.'"',$figure);
    foreach([$quoted,'<div data-weact-gallery="1">'.$quoted.$second.'</div>']as$wire){
        $roundtrip=\Weact\CmsEditorBody::prepare($wire,$post,'stories.rescue');
        check(is_array($roundtrip) && $roundtrip['photos'][0]['photo']['alt']===$literal,'quoted attribute closing tags never split photo or gallery');
    }
}
echo 'Next CMS gallery body '.($checks-$start)." assertions passed\n";
