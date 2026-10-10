<?php
declare(strict_types=1);
namespace {
class WP_Post {public int $ID=10;public string $post_content='<p>원문</p>';}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]) {}}
function wp_allowed_protocols(){return ['http','https'];}function apply_filters($n,$v,...$a){return$v;}function wp_json_encode($v,$options=0){return json_encode($v,$options);}
$base='/usr/src/wordpress/wp-includes/';
foreach(['class-wp-block-parser-block.php','class-wp-block-parser-frame.php','class-wp-block-parser.php','blocks.php','class-wp-token-map.php']as$file)require $base.$file;
foreach(['class-wp-html-attribute-token.php','class-wp-html-text-replacement.php','class-wp-html-span.php','html5-named-character-references.php','class-wp-html-decoder.php','class-wp-html-tag-processor.php']as$file)require $base.'html-api/'.$file;
require $base.'kses.php';
$checks=0;function check($value,$label){$GLOBALS['checks']++;if(!$value)throw new RuntimeException($label);}
}
namespace Weact {class CmsMedia {}}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorLinkCard.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorBody.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMutation.php';
use Weact\CmsMutation as M;use Weact\CmsEditorBody as B;
$post=new WP_Post();
$anchor='<p><a href="https://weact.org/rescue?from=editor&amp;kind=story">구조 기록</a></p>';
check(M::basicSupported($anchor),'converted card canonical ordinary link accepted by actual native prose gate');
check(B::prepare($anchor,$post,'stories.rescue')['html']===$anchor,'converted ordinary link persists exact href and text');
check(M::basicSupported('<p><a href="http://weact.org/rescue">일반 HTTP 링크</a></p>'),'safe absolute ordinary HTTP toolbar link accepted');
$apostrophe='<p><a href="https://weact.org/path\'">주소</a></p>';
$result=B::prepare($apostrophe,$post,'stories.rescue');
check(is_array($result) && str_contains($result['html'],'path&apos;"'),'DOM literal href apostrophe becomes native attribute entity');
check(M::basicSupported($result['html']) && wp_kses($result['html'],'post')===$result['html'],'ordinary link native href is pinned KSES fixed point');
check(B::supportedNative($result['html'],$post),'ordinary native link remains supported after reopen');
foreach([
    '<a href="javascript:alert(1)">X</a>', '<a href="data:text/html,x">X</a>', '<a href="//weact.org/">X</a>', '<a href="/relative">X</a>',
    '<a href="https://user:pass@weact.org/">X</a>', '<a href="https://weact.org:443/">X</a>', '<a href="https://127.0.0.1/">X</a>',
    '<a href="https://weact.org/&#13;">X</a>', '<a href="https://weact.org/%0a">X</a>', '<a href="https://weact.org/\\x">X</a>',
    '<a href="https://weact.org/" style="color:red">X</a>', '<a href="https://weact.org/" target="_blank">X</a>',
    '<a href="https://weact.org/" href="https://evil.org/">X</a>', '<a onclick="alert(1)" href="https://weact.org/">X</a>',
    '<a>X</a>',
]as$bad){check(!M::basicSupported('<p>'.$bad.'</p>'),'unsafe ordinary anchor is unsupported');check(B::prepare('<p>'.$bad.'</p>',$post,'stories.rescue') instanceof WP_Error,'unsafe ordinary anchor save rejected');}
echo 'Next CMS link prose '.$checks." assertions passed\n";
}
