<?php
declare(strict_types=1);
namespace Weact;

/** Bounded final storage boundary for all native writes to CMS post types. */
final class CmsStorageGuard
{
    private const MAX_BYTES=1048576;
    private const MAX_BLOCKS=2000;
    private const MAX_DEPTH=32;
    private const BLOCKS=['core/paragraph','core/heading','core/image','core/gallery','core/table','core/list','core/list-item',
        'core/quote','core/pullquote','core/buttons','core/button','core/separator','core/spacer','core/group','core/columns',
        'core/column','core/cover','core/media-text','core/html'];
    private const URL_KEYS=['url'=>true,'href'=>true,'src'=>true,'srcset'=>true,'poster'=>true,'mediaurl'=>true,'imageurl'=>true,'linkurl'=>true,'backgroundimage'=>true];

    public static function register(): void
    {
        // This runs before the native write's data filter, so an unsupported document
        // is rejected as one post operation instead of being flattened or partially saved.
        add_filter('wp_insert_post_empty_content',[self::class,'rejectUnsafe'],PHP_INT_MAX,2);
        add_filter('wp_insert_post_data',[self::class,'storage'],PHP_INT_MAX,4);
    }

    private static function type(array $data,array $postarr): ?string
    {
        $type=$data['post_type']??$postarr['post_type']??'';
        if($type==='revision'){
            $parent=(int)($data['post_parent']??$postarr['post_parent']??0);
            $type=$parent>0?get_post_type($parent):null;
        }
        if(!in_array($type,Cms::TYPES,true))return null;
        return $type;
    }

    private static function validUrl(string $value): bool
    {
        if($value==='' || preg_match('/[\x00-\x20\x7f]/',$value) || str_contains($value,'\\'))return false;
        if(str_starts_with($value,'/') && !str_starts_with($value,'//'))return true;
        if(preg_match('/^#[a-zA-Z0-9_-]+$/D',$value))return true;
        return wp_kses_bad_protocol($value,['http','https','mailto','tel'])===$value;
    }

    private static function validSrcset(string $value): bool
    {
        if($value==='')return false;
        foreach(explode(',',$value)as$candidate){
            $parts=preg_split('/\s+/',trim($candidate));
            if(!$parts || count($parts)>2 || !self::validUrl($parts[0]))return false;
            if(isset($parts[1]) && !preg_match('/^(?:[1-9][0-9]*w|(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)x)$/D',$parts[1]))return false;
        }
        return true;
    }

    private static function allowedHtml(): array
    {
        $allowed=wp_kses_allowed_html('post');
        // These responsive image attributes are safe only when their values pass
        // our own candidate parser below; core's post allowlist omits them.
        foreach(['img','source']as$tag){
            if(isset($allowed[$tag])){$allowed[$tag]['srcset']=true;$allowed[$tag]['sizes']=true;}
        }
        return $allowed;
    }

    private static function sanitizeSrcsets(string $html): string
    {
        $processor=new \WP_HTML_Tag_Processor($html);
        while($processor->next_tag()){
            if(!in_array(strtolower((string)$processor->get_tag()),['img','source'],true))continue;
            $srcset=$processor->get_attribute('srcset');
            if(is_string($srcset) && !self::validSrcset($srcset))$processor->remove_attribute('srcset');
        }
        return $processor->get_updated_html();
    }

    private static function sanitizeAttributes(array &$attrs,bool &$changed,int $depth=0): bool
    {
        if($depth>self::MAX_DEPTH)return false;
        foreach($attrs as$key=>&$value){
            if(!is_string($key))return false;
            $name=strtolower($key);
            if(str_starts_with($name,'on') && $name!=='only' && preg_match('/^on[a-z][a-z0-9_-]*$/D',$name)){$changed=true;unset($attrs[$key]);continue;}
            if(is_array($value)){
                if(!self::sanitizeAttributes($value,$changed,$depth+1))return false;
                continue;
            }
            if(!is_string($value))continue;
            if(preg_match('/(?:javascript|vbscript|data\s*:|expression\s*\(|behavior\s*:|binding\s*:)/i',$value)){
                if(isset(self::URL_KEYS[$name]) || preg_match('/(?:url|href|src)$/i',$name)){$changed=true;unset($attrs[$key]);continue;}
                return false;
            }
            if(isset(self::URL_KEYS[$name]) || preg_match('/(?:url|href|src)$/i',$name)){
                $valid=$name==='srcset'?self::validSrcset($value):self::validUrl($value);
                if(!$valid){$changed=true;unset($attrs[$key]);}
            }
        }
        unset($value);return true;
    }

    private static function inspectBlocks(array &$blocks,int $depth,int &$count,bool &$changed): bool
    {
        if($depth>self::MAX_DEPTH)return false;
        foreach($blocks as&$block){
            if(!is_array($block) || ++$count>self::MAX_BLOCKS)return false;
            $name=$block['blockName']??null;
            if($name!==null && (!is_string($name) || !in_array($name,self::BLOCKS,true)))return false;
            if(!is_array($block['attrs']??null) || !self::sanitizeAttributes($block['attrs'],$changed))return false;
            if(!is_array($block['innerBlocks']??null) || !self::inspectBlocks($block['innerBlocks'],$depth+1,$count,$changed))return false;
        }
        unset($block);return true;
    }

    /** Return a safe canonical document, or null when the whole operation must be rejected. */
    private static function content(string $raw): ?string
    {
        if(strlen($raw)>self::MAX_BYTES || !mb_check_encoding($raw,'UTF-8') || str_contains($raw,"\0"))return null;
        try{
            $raw=self::sanitizeSrcsets($raw);
            $clean=wp_kses($raw,self::allowedHtml());
            if(strlen($clean)>self::MAX_BYTES)return null;
            $blocks=parse_blocks($clean);$count=0;$changed=$clean!==$raw;
            if(!self::inspectBlocks($blocks,0,$count,$changed))return null;
            if($changed){
                // Reserialize only after a sanitizer changed content. Valid canonical
                // editor/import output keeps its original bytes and block identity.
                $clean=serialize_blocks($blocks);
                if(strlen($clean)>self::MAX_BYTES || wp_kses($clean,self::allowedHtml())!==$clean)return null;
            }
            return $clean;
        }catch(\Throwable $error){return null;}
    }

    private static function postarrIsSafe(array $postarr): bool
    {
        $data=$postarr;
        foreach(['post_content','post_title','post_excerpt']as$key)if(isset($data[$key]) && is_string($data[$key]))$data[$key]=wp_unslash($data[$key]);
        if(isset($data['post_content']) && (!is_string($data['post_content']) || self::content($data['post_content'])===null))return false;
        foreach(['post_title'=>1200,'post_excerpt'=>8000]as$key=>$limit){
            if(isset($data[$key]) && (!is_string($data[$key]) || strlen($data[$key])>$limit || !mb_check_encoding($data[$key],'UTF-8')))return false;
        }
        return true;
    }

    public static function rejectUnsafe(bool $empty,array $postarr): bool
    {
        $type=self::type($postarr,$postarr);if($type===null)return $empty;
        return self::postarrIsSafe($postarr)?$empty:true;
    }

    public static function storage(array $data,array $postarr=[],array $unsanitized=[],bool $update=false): array
    {
        if(self::type($data,$postarr)===null)return $data;
        foreach(['post_title','post_excerpt']as$key){
            if(isset($data[$key]))$data[$key]=wp_slash(trim(wp_strip_all_tags(wp_unslash((string)$data[$key]),true)));
        }
        if(isset($data['post_content'])){
            $raw=wp_unslash((string)$data['post_content']);$safe=self::content($raw);
            // The pre-insert guard rejects this request in core. This second fence
            // protects callers that invoke the data filter outside the normal flow.
            $data['post_content']=wp_slash($safe??'');
        }
        return $data;
    }
}
