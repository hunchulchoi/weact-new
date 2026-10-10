<?php
declare(strict_types=1);
function wp_slash($s){return addslashes($s);}function wp_unslash($s){return stripslashes($s);}
function wp_kses($s,$tags){return str_replace('&','&amp;',$s);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorTitle.php';
$checks=0;function check($v,$label){$GLOBALS['checks']++;if(!$v)throw new RuntimeException($label);}
$filter=Weact\CmsEditorTitle::filter(static fn($data,$raw,$update)=>(int)($raw['ID']??0)===7);
foreach(['소식 & "quotes" \'동행\' 🐶','literal &amp;','경로 \\ 구분',str_repeat('🐶',300)]as$title){
 $data=['post_title'=>wp_slash(wp_kses($title,[])),'post_content'=>'<p></p>'];$raw=['ID'=>7,'post_title'=>wp_slash($title)];
 check($filter($data,[],$raw,true)['post_title']===wp_slash($title),'safe plain title preserved');
 check($filter($data,[],array_replace($raw,['ID'=>8]),true)===$data,'other owner untouched');
 check($filter(array_replace($data,['post_title'=>'custom-policy']),[],$raw,true)['post_title']==='custom-policy','unexpected native policy transformation not overwritten');
 check($filter($data,[],$raw,true)['post_content']==='<p></p>','body untouched');
}
foreach(['<img src=x>','a > b','[gallery]',"x\ny",str_repeat('한',301),"\xc3\x28"]as$title){$data=['post_title'=>'sanitized'];check($filter($data,[],['ID'=>7,'post_title'=>wp_slash($title)],true)===$data,'unsupported title never bypasses sanitizer');}
echo 'Next CMS editor title '.$checks." assertions passed\n";
