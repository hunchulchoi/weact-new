<?php
declare(strict_types=1);
require __DIR__.'/next-cms-link-card-metadata-body.php';
use Weact\CmsEditorLinkCard as L;
use Weact\CmsEditorBody as B;
$thumbnailStart=$checks;
$thumbFigure=preg_replace('~<figcaption>.*?</figcaption>~s','<figcaption></figcaption>',$figure);
$thumbWire=static fn(string $image,?string $desc='현장 구조 기록')=>'<aside data-weact-link-card="3" data-fetched-at="2026-10-10T06:00:00.000Z">'.$image.'<a href="https://weact.org/rescue"><strong>구조 소식</strong><span>weact.org</span>'.($desc===null?'':'<p>'.B::escape($desc).'</p>').'</a></aside>';
$v3=$thumbWire($thumbFigure);
$meta[3][\Weact\CmsUpload::PENDING]=['state'=>'pending','actor'=>7,'expiresAt'=>(int)floor(microtime(true)*1000)+10000];
$prepared=B::prepare('<p>앞</p>'.$v3.'<p>뒤</p>',$post,'stories.rescue');
check(is_array($prepared),'v3 wire thumbnail accepted through shared owned photo pipeline');
check(count($prepared['photos'])===1 && $prepared['pendingIds']===[3] && $prepared['featuredId']===null,'thumbnail contributes one photo proof and pending promotion');
$thumbBlock=L::fromWire($v3,$post,'stories.rescue');
$thumbIdentity=['id'=>3,'weactNextCms'=>1,'uuid'=>$uuid,'version'=>1,'sha'=>$sha];
check($thumbBlock['attrs']===['weactNextCms'=>1,'weactLinkCard'=>3,'thumbnail'=>$thumbIdentity] && $thumbBlock['innerBlocks']===[],'native marker includes only exact thumbnail identity');
$v3Native=serialize_block($thumbBlock);
check($prepared['html']==='<p>앞</p>'.$v3Native.'<p>뒤</p>','v3 canonical native and surrounding prose exact');
check(!str_contains($v3Native,'/api/cms/') && !str_contains($v3Native,'data-weact-photo') && str_contains($v3Native,'<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/10/3/'.$uuid.'/v1/'.$sha.'/detail_960.webp"'),'only canonical owned media route stored');
check(str_contains($v3Native,'class="wp-image-3" /><figcaption></figcaption></figure><a href="https://weact.org/rescue" rel="noopener noreferrer">'),'thumbnail empty caption and canonical image close precede anchor');
check(str_contains($v3Native,'alt="'.B::attribute($alt).'"'),'native thumbnail alt preserves literalentity apostrophe unicode');
check(wp_kses($v3Native,'post')===$v3Native,'actual pinned WordPress v3 KSES fixed point');
check(L::supportedBlock($thumbBlock,$post) && B::supportedNative($v3Native,$post),'v3 native supported with exact owner context');
check(L::fromWire($v3)===null && !L::supportedBlock($thumbBlock),'v3 cannot validate without owner context');
check(L::thumbnail($thumbBlock,$post)===$thumbIdentity+['alt'=>$alt,'caption'=>''],'native card exposes the same verified photo data to restore walker');
$foreign=new WP_Post();$foreign->ID=11;check(!L::supportedBlock($thumbBlock,$foreign) && !B::supportedNative($v3Native,$foreign),'native foreign owner thumbnail protected');
check(B::prepare($v3,$foreign,'stories.rescue') instanceof WP_Error && B::prepare($v3,$post,'stories.press') instanceof WP_Error,'wire owner/resource-bound BFF identity enforced');
$authorized=false;check(B::prepare($v3,$post,'stories.rescue') instanceof WP_Error,'unauthorized attachment cannot be saved through card');$authorized=true;
check(B::prepareRestore($v3Native,$post,'stories.rescue',0) instanceof WP_Error,'pending thumbnail cannot be restored from history');
B::promote($prepared);check($meta[3][\Weact\CmsUpload::PENDING]['state']==='saved' && $meta[3][\Weact\CmsUpload::PENDING]['actor']===7,'thumbnail uses existing exact pending promotion');
check(B::verify($prepared,$post,'stories.rescue'),'thumbnail late proof verification succeeds after valid promotion');
$restored=B::prepareRestore($v3Native,$post,'stories.rescue',0);check(is_array($restored) && $restored['html']===$v3Native && count($restored['photos'])===1 && $restored['pendingIds']===[] && $restored['restoring']===true,'restore preserves bytes and includes shared thumbnail restore proof');
$authorized=false;check(B::prepareRestore($v3Native,$post,'stories.rescue',0) instanceof WP_Error && !B::verify($restored,$post,'stories.rescue'),'late authorization revoke blocks thumbnail restoration/commit');$authorized=true;
$noDescription=L::fromWire($thumbWire($thumbFigure,null),$post,'stories.rescue');check(is_array($noDescription) && !str_contains($noDescription['innerHTML'],'<p>'),'v3 nullable description remains absent paragraph');
$combined=B::prepare($card.$v2.$v3.$figure.$table,$post,'stories.rescue');check(is_array($combined) && count($combined['photos'])===2 && B::supportedNative($combined['html'],$post),'v1/v2/v3/photo/table mixed body keeps photo identities');
foreach([
 $thumbWire(''),$thumbWire($thumbFigure.$thumbFigure),$thumbWire(str_replace('<figcaption></figcaption>','<figcaption>not empty</figcaption>',$thumbFigure)),
 $thumbWire(str_replace('data-attachment="3"','data-attachment="03"',$thumbFigure)),$thumbWire(str_replace('data-version="1"','data-version="0"',$thumbFigure)),
 $thumbWire(str_replace('data-sha="'.$sha.'"','data-sha="'.str_repeat('b',64).'"',$thumbFigure)),
 $thumbWire(str_replace('/api/cms/media?','https://tracker.org/api/cms/media?',$thumbFigure)),
 $thumbWire(str_replace('detail_960','card_480',$thumbFigure)),$thumbWire(str_replace('<img ','<img width="400" ',$thumbFigure)),
 $thumbWire(str_replace('<figure ','<figure style="float:left" ',$thumbFigure)),
 str_replace(' data-fetched-at="2026-10-10T06:00:00.000Z"','',$v3),str_replace('2026-10-10T06:00:00.000Z','2026-02-30T06:00:00.000Z',$v3),
 str_replace('data-weact-link-card="3"','data-weact-link-card="2"',$v3),'<p>'.$v3.'</p>','<blockquote>'.$v3.'</blockquote>',
 str_replace('<strong>구조 소식</strong>','<strong>구조 소식</strong><img src="https://tracker.org/">',$v3),
]as$bad)check(B::prepare($bad,$post,'stories.rescue') instanceof WP_Error,'malformed/missing/foreign/extra thumbnail wire rejected');
foreach([
 str_replace('"weactLinkCard":3','"weactLinkCard":2',$v3Native),str_replace('"weactLinkCard":3','"weactLinkCard":3,"weactLinkCard":3',$v3Native),
 str_replace('"thumbnail":{"id":3,','"thumbnail":{"id":4,',$v3Native),str_replace('"thumbnail":{"id":3,','"thumbnail":{"id":3,"extra":1,',$v3Native),
 str_replace('/cms-media/10/','/cms-media/11/',$v3Native),str_replace('class="wp-image-3"','class="wp-image-4"',$v3Native),
 str_replace('<figcaption></figcaption>','<figcaption>caption</figcaption>',$v3Native),str_replace(' /><figcaption>','/><figcaption>',$v3Native),
 str_replace('"sha":"'.$sha.'"','"sha":"'.str_repeat('b',64).'"',$v3Native),str_replace('<figure class="wp-block-image">','<figure class="wp-block-image extra">',$v3Native),
]as$bad)check(!B::supportedNative($bad,$post),'noncanonical native thumbnail bytes protected');
check(L::fromWire($card)!==null && L::fromWire($v2)!==null,'v1 and v2 one-argument APIs unchanged');
$many=B::prepare(str_repeat($thumbFigure,950).str_repeat($v3,50),$post,'stories.rescue');check(is_array($many) && count($many['photos'])===1000,'thumbnail counts within 1000 combined photo limit');
check(B::prepare(str_repeat($thumbFigure,951).str_repeat($v3,50),$post,'stories.rescue') instanceof WP_Error,'thumbnail participates in total photo overflow refusal');
$quotedAlt='literal </figure> </aside> <text> &amp;';
$quotedFigure=preg_replace('~ alt="[^"]*"~',' alt="'.$quotedAlt.'"',$thumbFigure);
$quotedPrepared=B::prepare($thumbWire($quotedFigure),$post,'stories.rescue');
check(is_array($quotedPrepared) && $quotedPrepared['photos'][0]['photo']['alt']==='literal </figure> </aside> <text> &','quoted thumbnail alt closing tags cannot truncate structured card');
$newlineAlt="썸네일\t설명\n다음 줄";
$newlineFigure=preg_replace('~ alt="[^"]*"~',' alt="'.B::escape($newlineAlt).'"',$thumbFigure);
$newlinePrepared=B::prepare($thumbWire($newlineFigure),$post,'stories.rescue');
check(is_array($newlinePrepared) && $newlinePrepared['photos'][0]['photo']['alt']===$newlineAlt && wp_kses($newlinePrepared['html'],'post')===$newlinePrepared['html'],'thumbnail alt uses existing LF/tab policy and KSES fixed point');
$meta[3][\Weact\CmsUpload::PENDING]=['state'=>'pending','actor'=>7,'expiresAt'=>(int)floor(microtime(true)*1000)+10000];
$duplicated=B::prepare($v3.$thumbFigure,$post,'stories.rescue');
check(is_array($duplicated) && count($duplicated['photos'])===2 && $duplicated['pendingIds']===[3],'shared thumbnail and body photo retain both references with one promotion');
$meta[3][\Weact\CmsUpload::PENDING]['actor']=9;
try{B::promote($duplicated);check(false,'thumbnail pending proof tamper must throw');}catch(RuntimeException $e){check($meta[3][\Weact\CmsUpload::PENDING]['state']==='pending','tampered thumbnail proof cannot promote');}
$meta[3][\Weact\CmsUpload::PENDING]['actor']=7;$duplicated=B::prepare($v3.$thumbFigure,$post,'stories.rescue');B::promote($duplicated);
check(B::verify($duplicated,$post,'stories.rescue') && count($duplicated['photos'])===2,'single promotion updates every same-attachment proof');
$duplicated['photos'][0]['proof']['pending']['expiresAt']=0;$meta[3][\Weact\CmsUpload::PENDING]['expiresAt']=0;
check(!B::verify($duplicated,$post,'stories.rescue'),'expired thumbnail pending proof cannot commit after promotion');
echo 'Next CMS link card thumbnail body '.($checks-$thumbnailStart)." assertions passed\n";
