<?php
declare(strict_types=1);
define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');define('WP_DEBUG',false);
require ABSPATH.WPINC.'/plugin.php';
require ABSPATH.WPINC.'/functions.php';
require ABSPATH.WPINC.'/formatting.php';
require ABSPATH.WPINC.'/class-wp-token-map.php';
foreach(['html5-named-character-references.php','class-wp-html-attribute-token.php','class-wp-html-span.php','class-wp-html-text-replacement.php','class-wp-html-decoder.php','class-wp-html-tag-processor.php']as$file)require ABSPATH.WPINC.'/html-api/'.$file;
require ABSPATH.WPINC.'/kses.php';
require ABSPATH.WPINC.'/blocks.php';
require ABSPATH.WPINC.'/class-wp-block-parser.php';
require_once ABSPATH.WPINC.'/class-wp-block-parser-block.php';
require_once ABSPATH.WPINC.'/class-wp-block-parser-frame.php';
function home_url($path=''): string{return'https://site.test'.$path;}
function get_post_type($id): string{return$id===7?'weact_story':'post';}
require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsSanitizer.php';
use Weact\CmsSanitizer as S;
$assertions=0;
function check(bool $ok,string $message): void{global$assertions;++$assertions;if(!$ok)throw new RuntimeException($message);}
function rejects(callable $call): void{try{$call();}catch(DomainException $error){check(true,'Refusal');return;}throw new RuntimeException('Unsafe CMS content accepted');}
function image(string $variant='detail_960'): string{return'https://site.test/wp-json/weact/v1/cms-media/0/7/11111111-1111-4111-8111-111111111111/v1/'.str_repeat('a',64).'/'.$variant.'.webp';}
function safeTree(string $html): void{
    $doc=new DOMDocument();@$doc->loadHTML('<?xml encoding="UTF-8">'.$html);
    foreach($doc->getElementsByTagName('*')as$node){
        check(!in_array(strtolower($node->tagName),['script','style','iframe','object','embed','svg','math','form','input','template','base','link','meta'],true),'Active element retained');
        foreach($node->attributes as$attr){check(!str_starts_with(strtolower($attr->name),'on'),'Event handler retained');check(!str_contains(strtolower($attr->value),'javascript:') && !str_contains(strtolower($attr->value),'vbscript:'),'Executable URL retained');}
    }
}
$rich='<!-- wp:group {"className":"is-layout-constrained"} --><div class="wp-block-group is-layout-constrained">'
    .'<!-- wp:paragraph {"style":{"typography":{"fontSize":"24px"},"color":{"text":"#086872"}}} --><p style="font-size:24px;color:#086872">한글 <strong>강조</strong> <em>기울임</em> <a href="https://weactkorea.org/base/adopt/adoptable.php" target="_blank">원문</a></p><!-- /wp:paragraph -->'
    .'<!-- wp:gallery {"ids":[7],"columns":2,"imageCrop":true} --><figure class="wp-block-gallery has-nested-images columns-2">'
    .'<!-- wp:image {"id":7,"url":"'.image().'","sizeSlug":"large"} --><figure class="wp-block-image size-large"><img src="'.image().'" srcset="'.image('card_640').' 640w, '.image('detail_960').' 960w" sizes="(max-width: 760px) 100vw, 960px" alt="한글 사진" class="wp-image-7" width="960" height="600"><figcaption>사진 <strong>설명</strong></figcaption></figure><!-- /wp:image --></figure><!-- /wp:gallery -->'
    .'<!-- wp:table {"hasFixedLayout":true} --><figure class="wp-block-table"><table class="has-fixed-layout"><thead><tr><th scope="col">이름</th><th scope="col">상태</th></tr></thead><tbody><tr><td rowspan="2">콩이</td><td><a href="/&#63;view=adopt">입양</a></td></tr><tr><td>보호</td></tr></tbody></table><figcaption>검증 표</figcaption></figure><!-- /wp:table -->'
    .'</div><!-- /wp:group -->';
$clean=S::content($rich);$blocks=parse_blocks($clean);
check($blocks[0]['blockName']==='core/group','Native group retained');
check(array_column($blocks[0]['innerBlocks'],'blockName')===['core/paragraph','core/gallery','core/table'],'Nested native blocks retained');
$gallery=$blocks[0]['innerBlocks'][1];check($gallery['attrs']['ids']===[7] && $gallery['innerBlocks'][0]['attrs']['id']===7,'Native gallery attachment IDs retained');
check(str_contains($clean,'한글') && str_contains($clean,'<strong>강조</strong>') && str_contains($clean,'font-size:24px'),'Rich typography retained');
check(str_contains($clean,'<thead>') && str_contains($clean,'rowspan="2"') && str_contains($clean,'scope="col"'),'Native table structure retained');
check(str_contains($clean,'srcset=') && str_contains($clean,'640w') && str_contains($clean,'alt="한글 사진"'),'Responsive image markup retained');
check(str_contains($clean,'noopener') && str_contains($clean,'noreferrer'),'External target protected');
check(S::content($clean)===$clean,'Native sanitized round-trip idempotent');
safeTree($clean);
$browserCases=[];
$template='<!-- wp:cover {"id":7,"dimRatio":50,"style":{"color":{"gradient":"linear-gradient(90deg,#086872,#146d63)"}}} -->'
    .'<div class="wp-block-cover" style="min-height:400px"><span aria-hidden="true" class="wp-block-cover__background" style="background-image:linear-gradient(90deg,#086872,#146d63)"></span>'
    .'<img class="wp-block-cover__image-background wp-image-7" src="'.image().'" alt="표지" data-object-fit="cover" data-object-position="50% 50%">'
    .'<div class="wp-block-cover__inner-container"><!-- wp:paragraph --><p>표지 본문</p><!-- /wp:paragraph --></div></div><!-- /wp:cover -->'
    .'<!-- wp:media-text {"mediaId":7,"mediaType":"image","mediaWidth":35} --><div class="wp-block-media-text" style="grid-template-columns:35% auto"><figure class="wp-block-media-text__media"><img src="'.image().'" class="wp-image-7" alt="사진"></figure><div class="wp-block-media-text__content"><!-- wp:paragraph --><p>사진 설명</p><!-- /wp:paragraph --></div></div><!-- /wp:media-text -->';
$savedTemplate=S::content($template);
foreach(['aria-hidden="true"','data-object-fit="cover"','data-object-position="50% 50%"','background-image:linear-gradient','grid-template-columns:35% auto']as$markup)
    check(str_contains($savedTemplate,$markup),'Existing native cover/media-text template metadata retained');
check(S::content($savedTemplate)===$savedTemplate,'Existing cover/media-text template roundtrip idempotent');
foreach([
    '<p onclick="alert(1)">본문<script>alert(1)</script></p>',
    '<IMG SRC="javascript:alert(1)" onerror="alert(1)"><p>본문</p>',
    '<a href="java&#x09;script:alert(1)" target="_blank">링크</a>',
    '<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;:alert(1)">링크</a>',
    '<svg><a xlink:href="javascript:alert(1)"><text>bad</text></a></svg><p>본문</p>',
    '<math><mtext><table><mglyph><style><!--</style><img title="--><img src=x onerror=alert(1)>"></table></mtext></math>',
    '<iframe srcdoc="<script>alert(1)</script>" src="https://youtube.com/embed/x"></iframe>',
    '<object data="data:text/html,<script>alert(1)</script>"></object><embed src="https://evil.test/x">',
    '<form action="https://evil.test"><input name="cookie"><button formaction="javascript:alert(1)">送信</button></form>',
    '<p style="background-image:url(https://evil.test/track);width:expression(alert(1));color:#086872">본문</p>',
    '<p style="background:u\\72l(javascript:alert(1));-moz-binding:url(https://evil.test)">본문</p>',
    '<template><img src=x onerror=alert(1)></template><base href="https://evil.test"><p>본문</p>',
    '<picture><source srcset="https://evil.test/a.jpg 2x"><img src="data:image/svg+xml,<svg onload=alert(1)>"></picture>',
    '<p>정상 본문</p><script>window.__cmsAttack++</script><img src="/missing" onerror="window.__cmsAttack++">',
]as$attack){$out=S::html($attack);$browserCases[]=$out;safeTree($out);check(S::html($out)===$out,'Malformed HTML sanitization idempotent');}
foreach(['javascript:alert(1)','data:image/png;base64,a','https://evil.test/a.webp','https://site.test/wp-content/uploads/private.jpg','//evil.test/a.webp']as$url){
    $out=S::html('<img src="'.htmlspecialchars($url,ENT_QUOTES).'">');check(!str_contains($out,'src='),'Unauthorized image URL retained');
}
$nonce=image().'?_wpnonce=runtimeNonce';
check(!str_contains(S::content('<!-- wp:image {"id":7,"url":"'.$nonce.'"} --><figure><img src="'.$nonce.'" class="wp-image-7"></figure><!-- /wp:image -->'),'runtimeNonce'),'Nonce never stored in block JSON or HTML');
check(str_contains(S::html('<img src="'.$nonce.'">',true),'runtimeNonce'),'Authorized runtime preview image nonce retained');
check(!str_contains(S::html('<img src="'.$nonce.'">',false),'runtimeNonce'),'Public rendering cannot retain preview nonce');
$nonPretty=str_replace('/wp-json/','/?rest_route=/',image());
check(str_contains(S::html('<img src="'.$nonPretty.'&amp;_wpnonce=runtimeNonce">',true),'runtimeNonce'),'Native nonpretty preview route supported');
check(str_contains(S::content('<!-- wp:image {"id":7,"url":"'.$nonPretty.'"} --><figure><img src="'.$nonPretty.'"></figure><!-- /wp:image -->'),'rest_route=/weact/v1/cms-media/'),'Nonpretty native stored image route retained');
foreach(['https://user@site.test/path','https://user:pass@site.test/path','https://private.test/original?X-Amz-Signature=secret','/original?%58-Amz-Credential=secret']as$url){
    check(!str_contains(S::html('<a href="'.htmlspecialchars($url,ENT_QUOTES).'">링크</a>'),'href='),'Credentials and signed originals cannot be stored or rendered');
}
check(!str_contains(S::content('<a href="https://site.test/?view=about&amp;_wpnonce=runtimeNonce">링크</a>'),'runtimeNonce'),'Stored links never retain auth nonce');
check(!str_contains(S::content('<a href="https://site.test/?preview=true&amp;preview_nonce=runtimeNonce">링크</a>'),'runtimeNonce'),'Native preview link nonce never stored');
$oldHost=str_replace('https://site.test','http://localhost:18080',image());
check(str_contains(S::html('<img src="'.$oldHost.'">'),image()) && !str_contains(S::html('<img src="'.$oldHost.'">'),'localhost'),'Exact native derivative paths normalize to current site before media binding');
rejects(fn()=>S::content('<!-- wp:group --><div><!-- wp:html --><script>bad</script><!-- /wp:html --></div><!-- /wp:group -->'));
rejects(fn()=>S::content(str_repeat('x',1048577)));
$attrs='<!-- wp:image {"id":7,"url":"javascript:alert(1)","onerror":"alert(1)","style":{"color":{"background":"url(https://evil.test)"}}} --><figure><img src="javascript:alert(1)"></figure><!-- /wp:image -->';
$safe=S::content($attrs);$parsed=parse_blocks($safe);
check($parsed[0]['attrs']['id']===7 && !isset($parsed[0]['attrs']['onerror'],$parsed[0]['attrs']['url']),'Native block attributes sanitized without losing identity');
check(!str_contains($safe,'evil.test') && !str_contains($safe,'alert(1)'),'Block JSON cannot reintroduce active HTML');
check(S::text('<strong>한글 제목</strong><script>bad()</script>')==='한글 제목','Title is safe plain text');
S::register();
check(has_filter('wp_insert_post_data',[S::class,'storage'])!==false,'All native storage paths covered');
foreach(['weact_story','weact_page','revision']as$type){
    $data=['post_type'=>$type,'post_parent'=>7,'post_content'=>wp_slash('<p onclick="bad()">본문</p>'),'post_title'=>wp_slash('<strong>제목</strong>'),'post_excerpt'=>wp_slash('<p onmouseover="bad()">요약</p>')];
    $saved=apply_filters('wp_insert_post_data',$data,[],[],true);
    check(!str_contains(wp_unslash($saved['post_content']),'onclick') && wp_unslash($saved['post_title'])==='제목','Storage sanitizes CMS/revisions irrespective of capability');
}
$other=['post_type'=>'post','post_content'=>'<script>developer untouched here</script>'];
check(apply_filters('wp_insert_post_data',$other,[],[],true)===$other,'Unrelated developer WordPress storage unchanged');
if(in_array('--browser-cases',$argv??[],true))echo json_encode($browserCases,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
else echo "CMS sanitizer assertions passed: $assertions\n";
