<?php
declare(strict_types=1);
namespace Weact;

/** CMS storage and final HTML share a bounded policy independent of unfiltered_html. */
final class CmsSanitizer
{
    private const LIMIT=1048576;
    private const DROP=['script','style','iframe','object','embed','svg','math','form','input','button','select',
        'textarea','template','base','link','meta','title','noscript','audio','video','applet','frameset','frame'];
    private const CSS=['color','background-color','font-size','font-family','font-weight','font-style','text-align',
        'text-decoration','line-height','letter-spacing','margin','margin-top','margin-bottom','margin-left','margin-right',
        'padding','padding-top','padding-bottom','padding-left','padding-right','border-width','border-style','border-color',
        'border-radius','width','height','max-width','min-width','min-height','max-height','vertical-align','object-fit',
        'aspect-ratio','list-style-type','display','gap','flex-basis','grid-template-columns','background-image'];

    public static function register(): void
    {
        add_filter('wp_insert_post_data',[self::class,'storage'],PHP_INT_MAX,4);
    }

    public static function storage(array $data,array $postarr=[],array $unsanitized=[],bool $update=false): array
    {
        $type=$data['post_type']??'';
        if($type==='revision')$type=get_post_type((int)($data['post_parent']??0));
        if(!in_array($type,Cms::TYPES,true))return $data;
        foreach(['post_title','post_excerpt','post_content']as$key){
            if(!isset($data[$key]))continue;
            $raw=wp_unslash((string)$data[$key]);
            $data[$key]=wp_slash($key==='post_content'?self::content($raw):self::text($raw));
        }
        return $data;
    }

    public static function text(string $text): string
    {
        self::bounded($text);
        return trim(wp_strip_all_tags(self::html($text),true));
    }

    public static function content(string $raw): string
    {
        self::bounded($raw);$count=0;
        $blocks=self::blocks(parse_blocks($raw),0,$count);
        $serialized=serialize_blocks($blocks);
        $clean=self::cleanHtml($serialized,false,true);
        // Comments are native storage boundaries; refuse rather than silently losing a block tree.
        $roundtrip=parse_blocks($clean);
        if(self::names($blocks)!==self::names($roundtrip))throw new \DomainException('CMS block structure changed');
        return serialize_blocks($roundtrip);
    }

    public static function html(string $html,bool $preview=false): string
    {
        return self::cleanHtml($html,$preview,false);
    }

    private static function bounded(string $text): void
    {
        if(strlen($text)>self::LIMIT || !mb_check_encoding($text,'UTF-8') || str_contains($text,"\0"))throw new \DomainException('CMS content limit');
    }

    private static function names(array $blocks): array
    {
        $names=[];foreach($blocks as$block){
            if(($block['blockName']??null)!==null)$names[]=[$block['blockName'],self::names($block['innerBlocks']??[])];
        }return $names;
    }

    private static function blocks(array $blocks,int $depth,int &$count): array
    {
        if($depth>32)throw new \DomainException('CMS block limit');
        foreach($blocks as&$block){
            if(++$count>2000 || !is_array($block))throw new \DomainException('CMS block limit');
            $name=$block['blockName']??null;
            if($name!==null && !in_array($name,Cms::BLOCKS,true))throw new \DomainException('Unsupported CMS block');
            $block['attrs']=self::attributes(is_array($block['attrs']??null)?$block['attrs']:[],$name??'');
            $block['innerBlocks']=self::blocks($block['innerBlocks']??[],$depth+1,$count);
        }unset($block);return $blocks;
    }

    private static function attributes(array $attrs,string $name): array
    {
        $out=[];
        $tokens=['className','fontSize','fontFamily','textColor','backgroundColor','gradient','sizeSlug','linkClass'];
        $texts=['alt','mediaAlt'];$rich=['caption','content','citation','text','value','values'];
        $bools=['imageCrop','hasFixedLayout','isStackedOnMobile','imageFill','isDark','useFeaturedImage','ordered','reversed'];
        $numbers=['id'=>[1,PHP_INT_MAX],'mediaId'=>[1,PHP_INT_MAX],'level'=>[1,6],'columns'=>[1,8],'mediaWidth'=>[10,90],
            'dimRatio'=>[0,100],'start'=>[1,1000000],'width'=>[1,16384],'height'=>[1,16384]];
        $enums=['align'=>['left','center','right','wide','full'],'textAlign'=>['left','center','right'],
            'linkDestination'=>['none','media','custom'],'linkTo'=>['none','media','attachment'],
            'mediaType'=>['image'],'mediaPosition'=>['left','right'],'verticalAlignment'=>['top','center','bottom'],
            'tagName'=>['div','section','article'],'scale'=>['cover','contain'],'target'=>['_blank','_self'],'linkTarget'=>['_blank','_self']];
        foreach($attrs as$key=>$value){
            if(isset($numbers[$key]) && is_int($value) && $value>=$numbers[$key][0] && $value<=$numbers[$key][1])$out[$key]=$value;
            elseif(in_array($key,$bools,true) && is_bool($value))$out[$key]=$value;
            elseif(isset($enums[$key]) && in_array($value,$enums[$key],true))$out[$key]=$value;
            elseif(in_array($key,$tokens,true) && is_string($value) && preg_match('/^[a-zA-Z0-9_ -]{1,1000}$/D',$value))$out[$key]=$value;
            elseif(in_array($key,$texts,true) && is_string($value))$out[$key]=self::text($value);
            elseif(in_array($key,$rich,true) && is_string($value))$out[$key]=self::html($value);
            elseif(in_array($key,['url','mediaUrl'],true) && is_string($value)){
                $url=in_array($name,['core/image','core/cover','core/media-text'],true)?self::imageUrl($value,false):self::linkUrl($value);
                if($url!==null)$out[$key]=$url;
            }elseif($key==='href' && is_string($value) && ($url=self::linkUrl($value))!==null)$out[$key]=$url;
            elseif($key==='rel' && is_string($value))$out[$key]=self::rel($value);
            elseif($key==='ids' && is_array($value) && array_is_list($value) && count($value)<=1000){
                $out[$key]=array_values(array_filter($value,static fn($id)=>is_int($id) && $id>0));
            }elseif($key==='images' && is_array($value) && array_is_list($value) && count($value)<=1000){
                $out[$key]=array_map(static fn($image)=>is_array($image)?self::attributes($image,'core/image'):[],$value);
            }elseif($key==='style' && is_array($value)){$style=self::styleTree($value);if($style)$out[$key]=$style;}
            elseif($key==='layout' && is_array($value)){
                $layout=[];foreach(['type'=>['default','flex','constrained'],'orientation'=>['horizontal','vertical'],
                    'justifyContent'=>['left','center','right','space-between'],'flexWrap'=>['wrap','nowrap']]as$k=>$allowed)if(in_array($value[$k]??null,$allowed,true))$layout[$k]=$value[$k];
                if($layout)$out[$key]=$layout;
            }elseif($key==='focalPoint' && is_array($value)){
                foreach(['x','y']as$k)if(isset($value[$k]) && (is_int($value[$k]) || is_float($value[$k])) && $value[$k]>=0 && $value[$k]<=1)$out[$key][$k]=$value[$k];
            }elseif(in_array($key,['height','width','aspectRatio'],true) && is_string($value) && self::cssValue($value))$out[$key]=$value;
        }
        return $out;
    }

    private static function styleTree(array $style,int $depth=0): array
    {
        if($depth>4 || count($style)>40)return [];$out=[];
        $allowed=['color','text','background','gradient','typography','fontSize','fontFamily','fontWeight','fontStyle','textDecoration',
            'letterSpacing','lineHeight','spacing','margin','padding','top','bottom','left','right','blockGap','border','width','style',
            'radius','dimensions','minHeight','maxHeight','minWidth','maxWidth'];
        foreach($style as$key=>$value){
            if(!in_array($key,$allowed,true))continue;
            if(is_array($value)){$nested=self::styleTree($value,$depth+1);if($nested)$out[$key]=$nested;}
            elseif((is_string($value) || is_int($value) || is_float($value)) && self::cssValue((string)$value))$out[$key]=$value;
        }return $out;
    }

    private static function cssValue(string $value): bool
    {
        return strlen($value)<=512 && !preg_match('/[\\\\<>\x00-\x1f\x7f{}@;]/',$value)
            && !preg_match('/(?:url\s*\(|expression\s*\(|javascript|vbscript|data\s*:|behavior|binding)/i',$value);
    }

    private static function style(string $style): string
    {
        $safe=[];
        foreach(explode(';',$style)as$declaration){
            $pair=explode(':',$declaration,2);if(count($pair)!==2)continue;
            [$key,$value]=array_map('trim',$pair);$key=strtolower($key);
            if(in_array($key,self::CSS,true) && self::cssValue($value)
                && ($key!=='background-image' || preg_match('/^(?:linear|radial|conic|repeating-linear|repeating-radial)-gradient\(.+\)$/iD',$value)))$safe[]=$key.':'.$value;
        }
        return implode(';',$safe);
    }

    private static function linkUrl(string $value,bool $keepNonce=false): ?string
    {
        $value=trim(html_entity_decode($value,ENT_QUOTES|ENT_HTML5,'UTF-8'));
        if($value==='' || strlen($value)>4096 || preg_match('/[\\\\\x00-\x20\x7f]/',$value))return null;
        if(str_starts_with($value,'/') && !str_starts_with($value,'//'))return self::queryPolicy($value,$keepNonce);
        if(preg_match('/^#[a-zA-Z0-9_-]+$/D',$value))return $value;
        if(preg_match('/^(mailto:[^<>]+@[^<>]+|tel:\+?[0-9()-]+)$/D',$value))return $value;
        $parts=parse_url($value);
        return is_array($parts) && in_array($parts['scheme']??null,['http','https'],true) && !empty($parts['host'])
            && !isset($parts['user']) && !isset($parts['pass'])?self::queryPolicy($value,$keepNonce):null;
    }

    private static function queryPolicy(string $url,bool $keepNonce): ?string
    {
        $parts=parse_url($url);if(!is_array($parts) || !isset($parts['query']))return $url;
        $kept=[];
        foreach(explode('&',$parts['query'])as$pair){
            $key=strtolower(rawurldecode(explode('=',$pair,2)[0]));
            if(preg_match('/[\x00-\x20\x7f]/',$key))return null;
            if(in_array($key,['x-amz-signature','x-amz-credential','x-amz-security-token','awsaccesskeyid','signature'],true))return null;
            if(!$keepNonce && in_array($key,['_wpnonce','preview_nonce','weact_preview_nonce','weact_cms_preview_nonce'],true))continue;
            $kept[]=$pair;
        }
        $question=strpos($url,'?');$fragment=isset($parts['fragment'])?'#'.$parts['fragment']:'';
        return substr($url,0,$question).($kept?'?'.implode('&',$kept):'').$fragment;
    }

    private static function imageUrl(string $value,bool $preview): ?string
    {
        $url=self::linkUrl($value,true);if($url===null)return null;
        $parts=parse_url($url);$home=parse_url(home_url('/'));if(!is_array($parts) || !is_array($home))return null;
        if(isset($parts['fragment']))return null;
        $base=rtrim($home['path']??'','/');$path=$parts['path']??'';$query=[];
        if(isset($parts['query']))foreach(explode('&',$parts['query'])as$pair){
            $pieces=explode('=',$pair,2);$key=rawurldecode($pieces[0]);
            if(array_key_exists($key,$query))return null;$query[$key]=rawurldecode($pieces[1]??'');
        }
        $nonPretty=isset($query['rest_route']);$marker=strpos($path,'/wp-json/');
        $route=$nonPretty?$query['rest_route']:($marker!==false?substr($path,$marker+strlen('/wp-json')):'');
        $pattern='~^/weact/v1/cms-media/(?:0|[1-9][0-9]*)/[1-9][0-9]*/'
            .'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/v[1-9][0-9]*/[0-9a-f]{64}/(?:card_320|card_640|detail_960|detail_1600)\.webp$~D';
        if(!preg_match($pattern,$route))return null;
        // Native manifests remain portable across localhost/staging hostnames. Never fetch the input host.
        $prefix=$home['scheme'].'://'.$home['host'].(isset($home['port'])?':'.$home['port']:'');
        $nonce=$preview && isset($query['_wpnonce']) && preg_match('/^[a-zA-Z0-9_-]{1,128}$/D',$query['_wpnonce'])?$query['_wpnonce']:null;
        if($nonPretty)return $prefix.$base.'/?rest_route='.$route.($nonce!==null?'&_wpnonce='.$nonce:'');
        return $prefix.$base.'/wp-json'.$route.($nonce!==null?'?_wpnonce='.$nonce:'');
    }

    private static function rel(string $value): string
    {
        $tokens=preg_split('/\s+/',strtolower($value));
        return implode(' ',array_unique(array_merge(array_intersect($tokens?:[],['nofollow','sponsored','ugc']),['noopener','noreferrer'])));
    }

    private static function allowed(): array
    {
        $common=['class'=>true,'style'=>true,'title'=>true,'aria-label'=>true,'aria-hidden'=>true];$tags=[];
        foreach(['p','h1','h2','h3','h4','h5','h6','div','section','article','figure','figcaption','span','strong','em','b','i','u','s',
            'del','ins','mark','code','blockquote','cite','ul','ol','li','table','thead','tbody','tfoot','tr','th','td','br','hr','sub','sup','picture']as$tag)$tags[$tag]=$common;
        $tags['a']=$common+array_fill_keys(['href','target','rel'],true);
        $tags['img']=$common+array_fill_keys(['src','srcset','sizes','alt','width','height','loading','decoding','fetchpriority','data-object-fit','data-object-position'],true);
        $tags['source']=array_fill_keys(['srcset','sizes','type','media'],true);
        foreach(['th','td']as$tag)$tags[$tag]+=array_fill_keys(['colspan','rowspan','scope'],true);
        $tags['ol']+=['start'=>true,'reversed'=>true];return $tags;
    }

    private static function cleanHtml(string $html,bool $preview,bool $comments): string
    {
        self::bounded($html);$first=self::dom($html,$preview,$comments);
        $css=static fn($properties)=>self::CSS;
        add_filter('safe_style_css',$css,PHP_INT_MAX);
        try{$clean=wp_kses($first,self::allowed(),['http','https','mailto','tel']);}
        finally{remove_filter('safe_style_css',$css,PHP_INT_MAX);}
        return self::dom($clean,$preview,$comments);
    }

    private static function dom(string $html,bool $preview,bool $comments): string
    {
        $doc=new \DOMDocument('1.0','UTF-8');$errors=libxml_use_internal_errors(true);
        try{$loaded=$doc->loadHTML('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>'.$html.'</body></html>',LIBXML_NONET|LIBXML_NOERROR|LIBXML_NOWARNING);}
        finally{libxml_clear_errors();libxml_use_internal_errors($errors);}
        if(!$loaded)throw new \DomainException('Invalid CMS HTML');
        $body=$doc->getElementsByTagName('body')->item(0);if(!$body)return '';
        $count=0;$allowed=self::allowed();
        $walk=static function(\DOMNode $parent,int $depth=0)use(&$walk,&$count,$allowed,$preview,$comments):void{
            if($depth>64)throw new \DomainException('CMS HTML depth limit');
            foreach(iterator_to_array($parent->childNodes)as$node){
                if(++$count>20000)throw new \DomainException('CMS HTML node limit');
                if($node instanceof \DOMComment){
                    if(!$comments || !preg_match('~^\s*/?wp:[a-zA-Z0-9_/-]+(?:\s+\{.*\})?\s*/?\s*$~sD',$node->data))$parent->removeChild($node);
                    continue;
                }
                if(!$node instanceof \DOMElement){if(!$node instanceof \DOMText)$parent->removeChild($node);continue;}
                $tag=strtolower($node->tagName);
                if(in_array($tag,self::DROP,true)){$parent->removeChild($node);continue;}
                $walk($node,$depth+1);
                if(!isset($allowed[$tag])){while($node->firstChild)$parent->insertBefore($node->firstChild,$node);$parent->removeChild($node);continue;}
                foreach(iterator_to_array($node->attributes)as$attribute){
                    $key=strtolower($attribute->name);$value=$attribute->value;
                    if(!isset($allowed[$tag][$key]) || strlen($value)>8192){$node->removeAttributeNode($attribute);continue;}
                    $safe=$value;
                    if($key==='href')$safe=self::linkUrl($value);
                    elseif($key==='src')$safe=self::imageUrl($value,$preview);
                    elseif($key==='style')$safe=self::style($value);
                    elseif($key==='srcset'){
                        $sources=[];foreach(explode(',',$value)as$part){
                            if(!preg_match('/^\s*(\S+)\s+([1-9][0-9]{0,3}w|[1-4](?:\.[0-9])?x)\s*$/D',$part,$match) || ($url=self::imageUrl($match[1],$preview))===null)continue;
                            $sources[]=$url.' '.$match[2];
                        }$safe=implode(', ',$sources);
                    }elseif(in_array($key,['width','height','colspan','rowspan','start'],true))$safe=preg_match('/^[1-9][0-9]{0,4}$/D',$value) && (int)$value<=16384?$value:null;
                    elseif($key==='target')$safe=in_array($value,['_blank','_self'],true)?$value:null;
                    elseif($key==='scope')$safe=in_array($value,['row','col','rowgroup','colgroup'],true)?$value:null;
                    elseif($key==='rel')$safe=self::rel($value);
                    elseif($key==='loading')$safe=in_array($value,['lazy','eager'],true)?$value:null;
                    elseif($key==='decoding')$safe=in_array($value,['async','sync','auto'],true)?$value:null;
                    elseif($key==='fetchpriority')$safe=in_array($value,['high','low','auto'],true)?$value:null;
                    elseif($key==='aria-hidden')$safe=in_array($value,['true','false'],true)?$value:null;
                    elseif($key==='data-object-fit')$safe=in_array($value,['cover','contain','fill','none','scale-down'],true)?$value:null;
                    elseif($key==='data-object-position')$safe=preg_match('/^[0-9.]+% [0-9.]+%$/D',$value)?$value:null;
                    elseif($key==='type')$safe=in_array($value,['image/webp','image/jpeg','image/png'],true)?$value:null;
                    elseif(in_array($key,['sizes','media'],true))$safe=preg_match('/^[a-zA-Z0-9\s():.,%+\/-]{1,512}$/D',$value)?$value:null;
                    if($safe===null || $safe==='')$node->removeAttribute($attribute->name);else$node->setAttribute($attribute->name,$safe);
                }
                if($tag==='a' && $node->getAttribute('target')==='_blank')$node->setAttribute('rel',self::rel($node->getAttribute('rel')));
            }
        };
        $walk($body);$out='';foreach($body->childNodes as$child)$out.=$doc->saveHTML($child);return $out;
    }
}
