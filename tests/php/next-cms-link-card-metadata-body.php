<?php
declare(strict_types=1);
require __DIR__.'/next-cms-link-card-body.php';
use Weact\CmsEditorLinkCard as L;
use Weact\CmsEditorBody as B;
$metadataStart=$checks;
$time='2026-10-10T06:00:00.123Z';
$description="구조 기록 &amp; 함께 ' 🐶 e\u{0301}";
$metadataWire=static fn(?string $desc,string $at='2026-10-10T06:00:00.123Z')=>'<aside data-weact-link-card="2" data-fetched-at="'.B::escape($at).'"><a href="https://weact.org/rescue?from=editor&amp;kind=story"><strong>구조 소식 &amp; 동행</strong><span>weact.org</span>'.($desc===null?'':'<p>'.B::escape($desc).'</p>').'</a></aside>';
$v2=$metadataWire($description);$v2Block=L::fromWire($v2);
check(is_array($v2Block),'v2 wire metadata accepted');
check($v2Block['attrs']===['weactNextCms'=>1,'weactLinkCard'=>2] && $v2Block['innerBlocks']===[],'v2 native exact marker');
$v2Native=serialize_block($v2Block);
check(str_contains($v2Native,'<aside class="weact-link-card" data-fetched-at="'.$time.'">') && str_contains($v2Native,'<p>'.B::escape($description).'</p>'),'description/time native bytes retain literalentities apostrophe unicode without NFC rewrite');
check(wp_kses($v2Native,'post')===$v2Native,'actual pinned WordPress v2 KSES fixed point');
check(L::supportedBlock($v2Block) && B::supportedNative($v2Native,$post),'v2 native reopens as supported');
$prepared=B::prepare('<p>앞</p>'.$card.$v2.'<p>뒤</p>',$post,'stories.rescue');
check(is_array($prepared) && $prepared['html']==='<p>앞</p>'.$native.$v2Native.'<p>뒤</p>','mixed v1 v2 preserve canonical order and exact prose');
check($prepared['photos']===[] && $prepared['pendingIds']===[] && $prepared['featuredId']===null,'metadata creates no media effects');
check(B::prepareRestore($prepared['html'],$post,'stories.rescue',0)['html']===$prepared['html'],'mixed metadata revision restores exact native bytes');
$without=L::fromWire($metadataWire(null));check(is_array($without) && !str_contains($without['innerHTML'],'<p>'),'null description means absent paragraph');
check(L::supportedBlock($without) && wp_kses(serialize_block($without),'post')===serialize_block($without),'null description native fixed point');
foreach([str_repeat('가',500),str_repeat('🐶',250),"e\u{0301}","A\u{200B}B",'literal &amp; value']as$good)check(is_array(L::fromWire($metadataWire($good))),'valid description preserves exact plain text');
foreach(['0000-02-29T00:00:00.000Z','2000-02-29T23:59:59.999Z','9999-12-31T23:59:59.999Z']as$good)check(is_array(L::fromWire($metadataWire(null,$good))),'canonical Gregorian timestamp accepted');
foreach(['','2026-02-30T06:00:00.000Z','1900-02-29T00:00:00.000Z','2026-13-01T06:00:00.000Z','2026-10-10T24:00:00.000Z','2026-10-10T06:60:00.000Z','2026-10-10T06:00:60.000Z','2026-10-10T06:00:00Z','2026-10-10T06:00:00.12Z','2026-10-10T06:00:00.1234Z','2026-10-10T06:00:00.000+00:00','2026-10-10t06:00:00.000z','+010000-10-10T06:00:00.000Z',"2026-10-10T06:00:00.000Z\n"]as$bad)check(L::fromWire($metadataWire(null,$bad))===null,'invalid timestamp denied');
foreach(['',str_repeat('가',501),str_repeat('🐶',251),' leading','trailing ','double  space',"a\t b","a\n b","a\r b",'<tag>','[gallery]',"bad\0text",mb_chr(0x80),mb_chr(0x202E),mb_chr(0x2066),mb_chr(0xFFFD),"bad\xff", "a\u{00A0}b", "a\u{FEFF}b"]as$bad)check(L::fromWire($metadataWire($bad))===null,'invalid plain description denied');
foreach(array_merge([0xFDD0,0xFDEF],array_merge(...array_map(static fn($plane)=>[($plane<<16)|0xFFFE,($plane<<16)|0xFFFF],range(0,16))))as$code)check(L::fromWire($metadataWire(mb_chr($code)))===null,'raw noncharacter description cannot become protected on browser reopen');
foreach([
 str_replace(' data-fetched-at="'.$time.'"','',$v2),
 str_replace('data-fetched-at="'.$time.'"','data-fetched-at="'.$time.'" data-fetched-at="'.$time.'"',$v2),
 str_replace('<aside ','<aside class="extra" ',$v2),str_replace('<p>','<p class="description">',$v2),
 str_replace('<p>','<p><strong>',$v2),str_replace('</p>','</strong></p>',$v2),
 str_replace('</span>','</span><p>extra</p>',$v2),str_replace('</p>','<!-- hidden --></p>',$v2),
 str_replace('<p>'.B::escape($description).'</p>','<p>&#91;gallery&#93;</p>',$v2),
 str_replace('<p>'.B::escape($description).'</p>','<p>&#13;</p>',$v2),
 str_replace('<p>'.B::escape($description).'</p>','<p>&NotEqualTilde;</p>',$v2),
 '<p>'.$v2.'</p>','<blockquote>'.$v2.'</blockquote>',
]as$bad)check(B::prepare($bad,$post,'stories.rescue') instanceof WP_Error,'malformed topology/decoded description rejected');
foreach([
 str_replace('"weactLinkCard":2','"weactLinkCard":1',$v2Native),str_replace('"weactLinkCard":2','"weactLinkCard":2,"weactLinkCard":2',$v2Native),
 str_replace('"weactNextCms":1','"weactNextCms":1,"extra":1',$v2Native),str_replace(' data-fetched-at="'.$time.'"','',$v2Native),
 str_replace('data-fetched-at="'.$time.'"','data-fetched-at="2026-02-30T00:00:00.000Z"',$v2Native),
 str_replace('<p>','<p class="description">',$v2Native),str_replace('class="weact-link-card"','class="weact-link-card extra"',$v2Native),
 str_replace(' rel="noopener noreferrer"','',$v2Native),str_replace('<span>weact.org</span>','<span>evil.org</span>',$v2Native),
 str_replace('<!-- wp:html {"weactNextCms":1,"weactLinkCard":2} -->','<!-- wp:html -->',$v2Native),
]as$bad)check(!B::supportedNative($bad,$post),'noncanonical native metadata readonly');
check(L::fromWire(str_replace('data-weact-link-card="1"','data-weact-link-card="2"',$card))===null,'v1 marker mutant without timestamp stays refused');
check(is_array(L::fromWire($card)) && serialize_block(L::fromWire($card))===$native,'existing v1 bytes unchanged');
check(is_array(B::prepare(str_repeat($v2,100),$post,'stories.rescue')),'metadata shares 100 card bound');
check(B::prepare(str_repeat($v2,101),$post,'stories.rescue') instanceof WP_Error,'101 metadata cards refused');
echo 'Next CMS link card metadata body '.($checks-$metadataStart)." assertions passed\n";
