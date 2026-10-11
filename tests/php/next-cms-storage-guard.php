<?php
declare(strict_types=1);

define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');
require ABSPATH.WPINC.'/compat.php';require ABSPATH.WPINC.'/utf8.php';require ABSPATH.WPINC.'/plugin.php';require ABSPATH.WPINC.'/functions.php';require ABSPATH.WPINC.'/formatting.php';require ABSPATH.WPINC.'/class-wp-token-map.php';
foreach(['html5-named-character-references.php','class-wp-html-attribute-token.php','class-wp-html-span.php','class-wp-html-doctype-info.php','class-wp-html-text-replacement.php','class-wp-html-decoder.php','class-wp-html-tag-processor.php']as$file)require ABSPATH.WPINC.'/html-api/'.$file;
require ABSPATH.WPINC.'/kses.php';require ABSPATH.WPINC.'/class-wp-block-parser-block.php';require ABSPATH.WPINC.'/class-wp-block-parser-frame.php';require ABSPATH.WPINC.'/class-wp-block-parser.php';require ABSPATH.WPINC.'/blocks.php';
add_filter('pre_option_blog_charset',static fn()=>'UTF-8');
function get_post_type($id){return$GLOBALS['postTypes'][(int)$id]??null;}
final class Cms {public const TYPES=['weact_page','weact_story'];public const BLOCKS=['core/paragraph','core/heading','core/image','core/gallery','core/table','core/list','core/list-item','core/quote','core/pullquote','core/buttons','core/button','core/separator','core/spacer','core/group','core/columns','core/column','core/cover','core/media-text','core/html'];}
class_alias(Cms::class,'Weact\\Cms');
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsStorageGuard.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsImport.php';
\Weact\CmsStorageGuard::register();
$assertions=0;function check(bool $ok,string $why):void{global$assertions;$assertions++;if(!$ok)throw new RuntimeException($why);}
function postData(string $type,string $content,int $id=0,string $parent=''):array{return ['post_type'=>$type,'post_content'=>wp_slash($content),'post_title'=>wp_slash('<b>제목</b>'),'post_excerpt'=>wp_slash('<i>요약</i>'),'ID'=>$id,'post_parent'=>($parent===''?0:(int)$parent)];}
function persist(array $data,array $postarr):array{
    $empty=apply_filters('wp_insert_post_empty_content',false,$postarr);
    if($empty)return ['rejected'=>true,'data'=>null];
    $saved=apply_filters('wp_insert_post_data',$data,$postarr,$postarr,!empty($postarr['ID']));
    return ['rejected'=>false,'data'=>wp_unslash($saved)];
}
$GLOBALS['postTypes']=[41=>'weact_story',42=>'weact_page',43=>'post'];$GLOBALS['current_user_caps']=['unfiltered_html'=>true,'edit_others_weact_contents'=>true,'manage_options'=>true];
function current_user_can($cap){return !empty($GLOBALS['current_user_caps'][$cap]);}
foreach(['weact_story','weact_page']as$type){
  check(current_user_can('unfiltered_html'),'fixture must model a privileged native writer');
  $raw='<p onclick="alert(1)">안전 <a href="javascript:alert(1)">링크</a></p><script>alert(9)</script>';
  $saved=persist(postData($type,$raw),postData($type,$raw));
  check(!$saved['rejected'],$type.' HTML should be sanitized before storage');
  $body=$saved['data']['post_content'];
  check(!preg_match('/<script|onclick\s*=|javascript\s*:/i',$body),$type.' active markup must not persist even for a privileged writer');
  check(str_contains($body,'안전') && str_contains($body,'링크'),$type.' safe text should survive sanitization');
  check($saved['data']['post_title']==='제목' && $saved['data']['post_excerpt']==='요약',$type.' text fields should be stored as plain text');
}
$structured=[
  'photo'=>'<!-- wp:image {"id":91,"weactNextCms":1,"uuid":"12345678-1234-4234-8234-123456789012","version":1,"sha":"'.str_repeat('b',64).'"} --><figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/41/91/12345678-1234-4234-8234-123456789012/v1/'.str_repeat('b',64).'/detail_960.webp" alt="구조 동물" class="wp-image-91" /><figcaption>원본 캡션</figcaption></figure><!-- /wp:image -->',
  'table'=>'<!-- wp:table {"hasFixedLayout":false,"weactNextCms":1} --><figure class="wp-block-table"><table><tbody><tr><td colspan="1" rowspan="1"><p>표 내용</p></td></tr></tbody></table></figure><!-- /wp:table -->',
  'card'=>'<!-- wp:html {"weactNextCms":1,"weactLinkCard":2} --><aside class="weact-link-card" data-fetched-at="2026-10-10T00:00:00.000Z"><a href="https://example.org/article" rel="noopener noreferrer"><strong>기사 제목</strong><span>example.org</span><p>설명</p></a></aside><!-- /wp:html -->',
  'safe-url'=>'<!-- wp:button {"url":"https://example.org/path"} --><div class="wp-block-button"><a class="wp-block-button__link" href="https://example.org/path">이동</a></div><!-- /wp:button -->',
  'import'=>\Weact\CmsImport::blocks('<h2>가져온 제목</h2><p>가져온 문단 &amp; <strong>강조</strong></p><ul><li>항목</li></ul>')
];
foreach($structured as$name=>$content){$post=postData('weact_story',$content,41);$saved=persist($post,$post);check(!$saved['rejected'],$name.' canonical CMS body was rejected');check($saved['data']['post_content']===$content,$name.' canonical CMS serialization must round-trip byte-for-byte');}
$revision=postData('revision','<p onerror="x">안전</p>',99,'42');$saved=persist($revision,$revision);check(!$saved['rejected'],'CMS revisions use the same storage rule');check(!preg_match('/onerror\s*=/i',$saved['data']['post_content']),'unsafe revision HTML is cleaned');
$blockXss='<!-- wp:button {"url":"javascript:alert(1)","onload":"alert(2)"} --><div class="wp-block-button"><a class="wp-block-button__link" href="javascript:alert(3)" onclick="alert(4)">안전 버튼</a></div><!-- /wp:button -->';
$blockPost=postData('weact_story',$blockXss);$blockSaved=persist($blockPost,$blockPost);check(!$blockSaved['rejected'],'supported block with unsafe data can be repaired safely');check(!preg_match('/javascript:|onload|onclick/i',$blockSaved['data']['post_content']),'block JSON and markup URLs/events are stripped');check(str_contains($blockSaved['data']['post_content'],'안전 버튼'),'safe block text survives attribute cleanup');
$srcset='https://example.org/photo-480.jpg 480w, /photo-960.jpg 960w';
$imageWithEvent='<!-- wp:image {"id":91} --><figure class="wp-block-image"><img src="https://example.org/photo.jpg" srcset="'.$srcset.'" sizes="(max-width: 600px) 480px, 960px" onclick="alert(1)" /></figure><!-- /wp:image -->';
$imagePost=postData('weact_story',$imageWithEvent);$imageSaved=persist($imagePost,$imagePost);check(!$imageSaved['rejected'],'safe responsive image survives cleanup of an unrelated event attribute');check(str_contains($imageSaved['data']['post_content'],'srcset="'.$srcset.'"'),'valid srcset candidates and descriptors survive block reserialization');check(!str_contains($imageSaved['data']['post_content'],'onclick'),'event handler is still stripped from responsive image');
$unsafeSrcset=postData('weact_story','<!-- wp:image --><figure><img src="https://example.org/photo.jpg" srcset="javascript:alert(1) 1x" /></figure><!-- /wp:image -->');$unsafeSrcsetSaved=persist($unsafeSrcset,$unsafeSrcset);check(!str_contains($unsafeSrcsetSaved['data']['post_content'],'srcset='),'unsafe responsive image candidate is removed');
$unknown='<!-- wp:evil/active --><script>alert(1)</script><!-- /wp:evil/active -->';$post=postData('weact_story',$unknown);$post['post_type']='weact_story';check(apply_filters('wp_insert_post_empty_content',false,$post)===true,'unknown executable blocks must abort the whole insert instead of flattening content');
$oversize=postData('weact_page',str_repeat('x',1048577));check(apply_filters('wp_insert_post_empty_content',false,$oversize)===true,'oversized CMS content must be rejected before insert');
$other=postData('post','<script>alert(1)</script><p onclick="x">unrelated</p>');$saved=persist($other,$other);check(!$saved['rejected'] && $saved['data']['post_content']==='<script>alert(1)</script><p onclick="x">unrelated</p>','unrelated post types remain unchanged');
$otherRevision=postData('revision','<script>alert(1)</script>',100,'43');$saved=persist($otherRevision,$otherRevision);check($saved['data']['post_content']==='<script>alert(1)</script>','unrelated native revisions remain unchanged');
echo 'Next CMS storage guard '.$assertions." assertions passed\n";
