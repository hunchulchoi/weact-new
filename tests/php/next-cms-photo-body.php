<?php
declare(strict_types=1);
namespace {class WP_Post {public int $ID=10;public string $post_content='<p>원문</p>';}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]) {}}
function wp_allowed_protocols(){return ['http','https'];}function apply_filters($n,$v,...$a){return$v;}function wp_json_encode($v,$options=0){return json_encode($v,$options);}
function get_post_meta($id,$key,$single=true){return$GLOBALS['meta'][$id][$key]??'';}function update_post_meta($id,$key,$v){$GLOBALS['meta'][$id][$key]=$v;return true;}function wp_slash($v){return$v;}
function clean_post_cache($id){}function wp_cache_delete($id,$group){}
class Db {public string $posts='weactnew_posts',$last_error='';function prepare($s,...$args){return vsprintf(str_replace('%d','%s',$s),$args);}function get_var($s){preg_match('/ID=(\d+)/',$s,$m);return (int)($m[1]??0);}}
$wpdb=new Db();$meta=[];$checks=0;$authorized=true;
function check($ok,$why){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($why);}
$base='/usr/src/wordpress/wp-includes/';
foreach(['class-wp-block-parser-block.php','class-wp-block-parser-frame.php','class-wp-block-parser.php','blocks.php']as$file)require $base.$file;
}
namespace Weact {class CmsMutation {static function basicSupported($html){return !str_contains($html,'<!--') && !preg_match('/\[(?:\/?[a-z][\w-]*)(?:\s|\])/i',$html) && strip_tags($html,'<p><h2><h3><strong><b><em><i><u><s><br><ul><ol><li><blockquote><hr>')===$html && !preg_match('/<\w+\s+[^>]*>/',$html);}static function error($c,$s){return new \WP_Error($c,'safe',['status'=>$s]);}}
class CmsUpload {const PENDING='_weact_next_cms_pending_media';}
class CmsMedia {function photoForSave($post,$resource,$identity){return $GLOBALS['authorized']?['manifest'=>['uuid'=>$identity['uuid']],'pending'=>\get_post_meta($identity['attachment'],CmsUpload::PENDING,true)]:null;}function photoForRestore($post,$resource,$identity){return $GLOBALS['authorized'] && (\get_post_meta($identity['attachment'],CmsUpload::PENDING,true)['state']??null)==='saved'?$this->photoForSave($post,$resource,$identity):null;}function bridgeAsset($owner,$resource,$id){return ['image'=>['uuid'=>$GLOBALS['uuid'],'version'=>1,'sha'=>$GLOBALS['sha']]];}}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorBody.php';
use Weact\CmsEditorBody as B;
$post=new WP_Post();$uuid='a1421946-9047-4c01-b648-994433365967';$sha=str_repeat('a',64);
$url='/api/cms/media?resource=stories.rescue&id=wp%3A10&attachment=3&uuid='.$uuid.'&version=1&sha='.$sha.'&variant=detail_960';
$alt="동행 \"' <text> &amp; 🐶";$caption="구조 기록 &amp; \"함께\" ' 🐶\n다음 줄";
$figure='<figure data-weact-photo="1" data-attachment="3" data-uuid="'.$uuid.'" data-version="1" data-sha="'.$sha.'"><img src="'.B::escape($url).'" alt="'.B::escape($alt).'"><figcaption>'.B::escape($caption).'</figcaption></figure>';
$r=B::prepare('<p>앞</p>'.$figure.'<p>뒤</p>',$post,'stories.rescue');check(is_array($r),'valid wire accepted');check(count($r['photos'])===1,'one photo identity');
check(!str_contains($r['html'],'/api/cms/') && !str_contains($r['html'],'data-weact-photo'),'transient editor URL and attrs never stored');check(str_contains($r['html'],'<!-- wp:image'),'native image serialization');
$blocks=parse_blocks($r['html']);$image=array_values(array_filter($blocks,fn($b)=>$b['blockName']==='core/image'))[0];check(count($image['attrs'])===5 && !isset($image['attrs']['caption']),'native metadata identity only');
check(str_contains($image['innerHTML'],B::escape($caption)) && str_contains($image['innerHTML'],str_replace('&#039;','&apos;',B::escape($alt))),'literal entity and unicode preserved');
require $base.'class-wp-token-map.php';foreach(['class-wp-html-attribute-token.php','class-wp-html-text-replacement.php','class-wp-html-span.php','html5-named-character-references.php','class-wp-html-decoder.php','class-wp-html-tag-processor.php']as$file)require $base.'html-api/'.$file;require $base.'kses.php';check(wp_kses($r['html'],'post')===$r['html'],'native canonical is actual WordPress KSES fixed point');
$post->post_content=$r['html'];check(B::supportedNative($post->post_content,$post),'own canonical source supported');
check(!B::supportedNative(str_replace('wp-block-image','wp-block-image extra',$post->post_content),$post),'unknown native styles protected');
check(!B::supportedNative(str_replace('/cms-media/10/','/cms-media/11/',$post->post_content),$post),'foreign source owner protected');
check(!B::supportedNative(str_replace('weactNextCms":1','weactNextCms":2',$post->post_content),$post),'unknown native marker protected');
check(!B::supportedNative('<figure><img src="https://example.invalid/x"></figure>',$post),'legacy image protected');
check(B::prepare('<p>앞</p>',$post,'stories.rescue')['html']==='<p>앞</p>','prose byte preserved');
foreach([str_replace('data-attachment="3"','data-attachment="03"',$figure),str_replace('data-sha="'.$sha.'"','data-sha="bad"',$figure),str_replace('alt="','width="3" alt="',$figure),str_replace('<figcaption>','<figcaption><strong>',$figure),str_replace('</figcaption>','</strong></figcaption>',$figure),str_replace('/api/cms/media?','https://example.invalid/api/cms/media?',$figure),str_replace('wp%3A10','wp%3A11',$figure),str_replace('<figure ','<figure style="color:red" ',$figure),str_replace('</figcaption>','<!-- secret --></figcaption>',$figure),str_replace(B::escape($caption),'[gallery]',$figure)]as$bad){$error=B::prepare($bad,$post,'stories.rescue');check($error instanceof WP_Error && $error->data['status']===422,'unsafe photo refused');}
$authorized=false;check(B::prepare($figure,$post,'stories.rescue') instanceof WP_Error,'identity authorization required');$authorized=true;
$meta[3][\Weact\CmsUpload::PENDING]=['state'=>'pending','actor'=>7];$r=B::prepare($figure,$post,'stories.rescue');check($r['pendingIds']===[3],'pending attachment tracked');B::promote($r);check($meta[3][\Weact\CmsUpload::PENDING]['state']==='saved','pending promoted without losing fields');check($meta[3][\Weact\CmsUpload::PENDING]['actor']===7,'pending immutable fields retained');
$meta[3][\Weact\CmsUpload::PENDING]=['state'=>'pending','actor'=>7];$r=B::prepare($figure,$post,'stories.rescue');$meta[3][\Weact\CmsUpload::PENDING]['actor']=9;try{B::promote($r);check(false,'changed pending proof rejected');}catch(RuntimeException $e){check($meta[3][\Weact\CmsUpload::PENDING]['state']==='pending','changed pending not promoted');}
$meta[3][\Weact\CmsUpload::PENDING]=['state'=>'pending','actor'=>7,'expiresAt'=>(int)floor(microtime(true)*1000)+10000];$r=B::prepare($figure,$post,'stories.rescue');B::promote($r);check(B::verify($r,$post,'stories.rescue'),'promoted photo proof remains valid');$r['photos'][0]['proof']['pending']['expiresAt']=0;$meta[3][\Weact\CmsUpload::PENDING]['expiresAt']=0;check(!B::verify($r,$post,'stories.rescue'),'expired pending cannot commit after promotion');
$literal=str_replace(B::escape($alt),B::escape('alt=\" foo=x alt=x'),$figure);check(is_array(B::prepare($literal,$post,'stories.rescue')),'attribute-like literal alt accepted');
echo 'Next CMS photo body '.$checks." assertions passed\n";
}
