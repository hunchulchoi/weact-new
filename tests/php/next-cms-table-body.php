<?php
declare(strict_types=1);
require __DIR__.'/next-cms-photo-body.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorTable.php';
use Weact\CmsEditorBody as B;
$start=$checks;
$cell=static fn(string $text,int $col=1,int $row=1,string $tag='td')=>'<'.$tag.' colspan="'.$col.'" rowspan="'.$row.'"><p>'.$text.'</p></'.$tag.'>';
$table='<table data-weact-table="1"><tbody><tr>'.$cell('구조 &amp;amp; &lt;text&gt; "\' 🐶',1,1,'th').$cell('<strong>함께</strong><br>다음').'</tr><tr>'.$cell('').$cell('<em>회복</em><u>동행</u><s>취소</s>').'</tr></tbody></table>';
$r=B::prepare('<p>앞</p>'.$table.'<p>뒤</p>',$post,'stories.rescue');
check(is_array($r),'marked table accepted');
$blocks=parse_blocks($r['html']);$block=array_values(array_filter($blocks,fn($b)=>$b['blockName']==='core/table'))[0];
check($block['attrs']===['weactNextCms'=>1] && $block['innerBlocks']===[],'exact native table marker');
check(str_contains($r['html'],'<figure class="wp-block-table"><table>') && !str_contains($r['html'],'data-weact-table'),'wire marker never stored');
check(str_contains($r['html'],'&amp;amp; &lt;text&gt; &quot;&#039; 🐶') && str_contains($r['html'],'<br />'),'literal text and canonical break preserved');
check(wp_kses($r['html'],'post')===$r['html'],'native table KSES fixed point');
check(B::supportedNative($r['html'],$post),'canonical table editable');
check(count($r['photos'])===0 && $r['pendingIds']===[],'table creates no media effects');
$whitespace="  a  b\tc\nd  ";
$spaces=B::prepare(str_replace('<p></p>','<p>'.$whitespace.'</p>',$table),$post,'stories.rescue');
check(is_array($spaces) && str_contains($spaces['html'],'<p>'.$whitespace.'</p>'),'table native text preserves exact spaces tabs and newlines');
check(B::supportedNative($spaces['html'],$post),'whitespace native table remains editable');
$merged='<table data-weact-table="1"><tbody><tr>'.$cell('큰 셀',2,2).'</tr><tr></tr></tbody></table>';
check(is_array(B::prepare($merged,$post,'stories.rescue')),'fully spanning rows may have no physical cells');
$mixed=B::prepare($figure.$table,$post,'stories.rescue');check(count($mixed['photos'])===1 && B::supportedNative($mixed['html'],$post),'table and photo coexist');
foreach([
 str_replace(' data-weact-table="1"','',$table),str_replace('data-weact-table="1"','data-weact-table="2"',$table),str_replace('<table ','<table style="color:red" ',$table),
 str_replace('colspan="1"','colspan="0"',$table),str_replace('colspan="1"','colspan="01"',$table),str_replace('rowspan="1"','rowspan="21"',$table),str_replace(' colspan="1"','',$table),
 str_replace('<p>','<p style="text-align:center">',$table),str_replace('<strong>함께</strong>','<a href="https://weact.org">함께</a>',$table),str_replace('<strong>함께</strong>','<p>중첩</p>',$table),
 '<table data-weact-table="1"><tbody><tr>'.$cell('A',1,2).$cell('B').'</tr><tr>'.$cell('C',2).'</tr></tbody></table>',
 '<table data-weact-table="1"><tbody><tr>'.$cell('A',1,2).'</tr></tbody></table>',
 '<table data-weact-table="1"><tbody><tr>'.$cell('A').$cell('B').'</tr><tr>'.$cell('C').'</tr></tbody></table>',
 str_replace('<p></p>','<p>[gallery]</p>',$table),str_replace('<p></p>','<p>&#91;gallery&#93;</p>',$table),str_replace('<p></p>','<p>&#13;</p>',$table),str_replace('<p></p>','<p>&#0;</p>',$table),str_replace('<p></p>','<p>&NotEqualTilde;</p>',$table),str_replace('<p></p>','<p>&#128;</p>',$table),str_replace('<p></p>','<p>&#x80;</p>',$table),str_replace('<p></p>','<p>&amp</p>',$table),str_replace('<p></p>','<p>&#xFDD0;</p>',$table),str_replace('<p></p>','<p>'."\r".'</p>',$table),str_replace('<tbody>','<thead>',$table),str_replace('<p></p>','<p><!-- hidden --></p>',$table),
 str_replace('<p></p>','<p><img src="https://tracker.test"></p>',$table),str_replace('<p></p>','<p>'.$table.'</p>',$table),str_replace('<p></p>','<p>'.str_repeat('<strong>',33).'x'.str_repeat('</strong>',33).'</p>',$table),
 '<table data-weact-table="1"><tbody><tr>'.str_repeat($cell('x'),21).'</tr></tbody></table>',
 '<table data-weact-table="1"><tbody>'.str_repeat('<tr>'.$cell('x').'</tr>',51).'</tbody></table>',
]as$bad)check(B::prepare($bad,$post,'stories.rescue') instanceof WP_Error,'malformed/legacy table rejected');
foreach(['& value','&#x;','&#;',mb_chr(0x80),mb_chr(0xfdd0),mb_chr(0x1fffe)]as$bad)check(B::prepare(str_replace('<p></p>','<p>'.$bad.'</p>',$table),$post,'stories.rescue') instanceof WP_Error,'raw parser-divergent text rejected');
foreach(['&nbsp;','&#9;','&#10;','&#x1F42E;','&amp;NotEqualTilde;']as$good)check(is_array(B::prepare(str_replace('<p></p>','<p>'.$good.'</p>',$table),$post,'stories.rescue')),'matching browser/libxml entities preserved');
check(!B::supportedNative(str_replace('wp-block-table','wp-block-table extra',$r['html']),$post),'unknown native table style protected');
echo 'Next CMS table body '.($checks-$start)." assertions passed\n";
