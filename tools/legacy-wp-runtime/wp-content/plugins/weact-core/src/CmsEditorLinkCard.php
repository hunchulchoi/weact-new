<?php
declare(strict_types=1);
namespace Weact;

/** Canonical link cards; metadata is plain stored text, never a remote lookup or media embed. */
final class CmsEditorLinkCard
{
    private const SUFFIXES=['localhost','local','internal','test','invalid','example'];
    private const YOUTUBE=['youtube.com','www.youtube.com','m.youtube.com','youtu.be'];
    private const ID='/^[a-zA-Z0-9_-]{11}$/D';

    private static function plain(string $text): bool
    {
        return mb_check_encoding($text,'UTF-8') && !preg_match('/[<>]|\p{Cc}|\[(?:\/?[a-z][\w-]*)(?:\s|\])/iu',$text);
    }
    /** Canonical serialized HTTPS URLs from the editor; Youtube routes are normalized explicitly. */
    public static function normalize(string $url,string $title): ?array
    {
        if(!self::plain($title) || !mb_check_encoding($url,'UTF-8') || strlen($url)>2048
            || preg_match('/[\x00-\x20\x7f\\\\#]|[^\x21-\x7e]/',$url)
            || preg_match('/%(?![a-f0-9]{2})|%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i',$url)
            || !preg_match('~^https://([^/?#]+)([^#]*)$~iD',$url,$match))return null;
        $space='\x{0020}\x{00a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}';
        $title=preg_replace('/^['.$space.']+|['.$space.']+$/u','',$title);
        if($title==='' || strlen(mb_convert_encoding($title,'UTF-16LE','UTF-8'))>600)return null;
        $host=strtolower($match[1]);$rest=$match[2];
        if(strlen($host)>253 || !str_contains($host,'.') || str_ends_with($host,'.') || filter_var($host,FILTER_VALIDATE_IP))return null;
        $labels=explode('.',$host);
        foreach($labels as$label)if(strlen($label)>63 || !preg_match('/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/D',$label))return null;
        $suffix=end($labels);
        if(in_array($suffix,self::SUFFIXES,true) || preg_match('/^(?:[0-9]+|0x[a-f0-9]+)$/iD',$suffix))return null;
        if($rest==='' || $rest[0]==='?')$rest='/'.$rest;
        $hasQuery=str_contains($rest,'?');[$path,$query]=array_pad(explode('?',$rest,2),2,'');
        foreach(explode('/',$path)as$segment){$dot=str_ireplace('%2e','.',$segment);if($dot==='.' || $dot==='..')return null;}
        // Match the browser's distinct path and special-HTTPS query encoding sets.
        $path=strtr($path,['"'=>'%22','<'=>'%3C','>'=>'%3E','`'=>'%60','{'=>'%7B','}'=>'%7D','^'=>'%5E']);
        $query=strtr($query,['"'=>'%22','<'=>'%3C','>'=>'%3E',"'"=>'%27']);
        $rest=$path.($hasQuery?'?'.$query:'');
        if(in_array($host,self::YOUTUBE,true)){
            $id=null;
            if($host==='youtu.be'){
                if(preg_match('~^/([a-zA-Z0-9_-]{11})$~D',$path,$video))$id=$video[1];
            }elseif($path==='/watch'){
                $values=[];foreach(explode('&',$query)as$pair){[$key,$value]=array_pad(explode('=',$pair,2),2,'');if(urldecode($key)==='v')$values[]=urldecode($value);}
                if(count($values)===1 && preg_match(self::ID,$values[0]))$id=$values[0];
            }elseif(preg_match('~^/(?:shorts|embed)/([a-zA-Z0-9_-]{11})$~D',$path,$video))$id=$video[1];
            if($id===null)return null;$host='www.youtube.com';$rest='/watch?v='.$id;
        }
        $url='https://'.$host.$rest;
        return strlen($url)<=2048?['url'=>$url,'title'=>$title,'host'=>$host]:null;
    }
    /** Ordinary editor links additionally support HTTP with the same absolute URL safety. */
    public static function ordinaryUrl(string $url): bool
    {
        $https=str_starts_with($url,'http://')?'https://'.substr($url,7):$url;
        $card=self::normalize($https,'link');return $card!==null && $card['url']===$https;
    }
    /** Reject entity forms the HTML5 browser and PHP/libxml can decode differently. */
    private static function decode(string $raw): ?string
    {
        preg_match_all('/&(?:#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);?/',$raw,$matches);
        foreach($matches[0]as$entity){
            if(!str_ends_with($entity,';'))return null;$name=substr($entity,1,-1);
            if($name[0]!=='#'){if(!in_array($name,['amp','lt','gt','quot','apos','nbsp'],true))return null;continue;}
            $code=strtolower(substr($name,0,2))==='#x'?hexdec(substr($name,2)):(float)substr($name,1);
            if($code<32 || ($code>=127 && $code<=159) || $code>0x10ffff || ($code>=0xd800 && $code<=0xdfff)
                || ($code>=0xfdd0 && $code<=0xfdef) || (((int)$code&0xfffe)===0xfffe))return null;
        }
        if(str_contains(preg_replace('/&(?:#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/','',$raw),'&'))return null;
        return html_entity_decode($raw,ENT_QUOTES|ENT_HTML5,'UTF-8');
    }
    private static function timestamp(string $value): bool
    {
        if(!preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/D',$value))return false;
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s.v\Z',$value,new \DateTimeZone('UTC'));
        $errors=\DateTimeImmutable::getLastErrors();
        return $date!==false && ($errors===false || ($errors['warning_count']===0 && $errors['error_count']===0))
            && $date->format('Y-m-d\TH:i:s.v\Z')===$value;
    }
    private static function description(string $value): bool
    {
        if(!mb_check_encoding($value,'UTF-8') || $value==='' || strlen(mb_convert_encoding($value,'UTF-16LE','UTF-8'))>1000
            || preg_match('/[<>\x{FFFD}]|\p{Cc}|\p{Bidi_Control}|\p{Noncharacter_Code_Point}|\[(?:\/?[a-z][\w-]*)(?:\s|\])/iu',$value))return false;
        // Match the editor's ECMAScript whitespace vocabulary; preserve Unicode composition.
        $space='\x{0020}\x{00a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}';
        $trimmed=preg_replace('/^['.$space.']+|['.$space.']+$/u','',$value);
        return preg_replace('/['.$space.']+/u',' ',$trimmed)===$value;
    }
    private static function card(string $raw,bool $wire,?\WP_Post $owner=null,?string $resource=null,?array $nativeThumbnail=null): ?array
    {
        if(strlen($raw)>2097152 || !mb_check_encoding($raw,'UTF-8'))return null;
        $open=$wire?'<aside data-weact-link-card="1">':'<aside class="weact-link-card">';
        $version=1;$fetchedAt=null;$thumbnail=null;
        foreach([2,3]as$candidate){
            $prefix=$wire?'<aside data-weact-link-card="'.$candidate.'" data-fetched-at="':'<aside class="weact-link-card" data-fetched-at="';
            if(!preg_match('~^'.preg_quote($prefix,'~').'([^"<]*)">~D',$raw,$metadata))continue;
            $open=$metadata[0];$fetchedAt=self::decode($metadata[1]);
            if($fetchedAt===null || !self::timestamp($fetchedAt))return null;
            $version=$wire?$candidate:($nativeThumbnail===null?2:3);break;
        }
        if($version===3){
            if($owner===null || ($wire && $resource===null))return null;
            $content=substr($raw,strlen($open));$figure=CmsEditorBody::linkThumbnailPrefix($content);
            if($figure===null)return null;
            $thumbnail=$wire?CmsEditorBody::linkThumbnailFromWire($figure,$owner,$resource):CmsEditorBody::linkThumbnailFromNative($figure,$nativeThumbnail,$owner);
            if($thumbnail===null)return null;
            $raw=$open.substr($content,strlen($figure));
        }
        // Photo alt text follows existing photo policy; controls are refused in card text/attributes.
        if(preg_match('/\p{Cc}/u',$raw))return null;
        $rel=$wire?'':' rel="noopener noreferrer"';
        $tail=$version>=2?'(?:<p>([^<]*)</p>)?':'';
        if(!preg_match('~^'.preg_quote($open,'~').'<a href="([^"<]*)"'.preg_quote($rel,'~').'><strong>([^<]*)</strong><span>([^<]*)</span>'.$tail.'</a></aside>$~Ds',$raw,$matches,PREG_UNMATCHED_AS_NULL))return null;
        $url=self::decode($matches[1]);$title=self::decode($matches[2]);$host=self::decode($matches[3]);
        if($url===null || $title===null || $host===null)return null;$card=self::normalize($url,$title);
        if($card===null || $card['url']!==$url || $card['title']!==$title || $card['host']!==$host)return null;
        if($version===1)return $card;
        $description=($matches[4]??null)===null?null:self::decode($matches[4]);
        if(($matches[4]??null)!==null && ($description===null || !self::description($description)))return null;
        return $card+['version'=>$version,'description'=>$description,'fetchedAt'=>$fetchedAt]+($version===3?['thumbnail'=>$thumbnail]:[]);
    }
    private static function native(array $card,?\WP_Post $owner=null): array
    {
        $version=$card['version']??1;
        $metadata=$version>=2?' data-fetched-at="'.CmsEditorBody::attribute($card['fetchedAt']).'"':'';
        $description=$version>=2 && $card['description']!==null?'<p>'.CmsEditorBody::escape($card['description']).'</p>':'';
        $thumbnail=$version===3?CmsEditorBody::linkThumbnailHtml($card['thumbnail'],$owner):'';
        $html="\n".'<aside class="weact-link-card"'.$metadata.'>'.$thumbnail.'<a href="'.CmsEditorBody::attribute($card['url']).'" rel="noopener noreferrer"><strong>'.CmsEditorBody::escape($card['title']).'</strong><span>'.CmsEditorBody::escape($card['host']).'</span>'.$description.'</a></aside>'."\n";
        $attrs=['weactNextCms'=>1,'weactLinkCard'=>$version];
        if($version===3){$p=$card['thumbnail'];$attrs['thumbnail']=['id'=>$p['id'],'weactNextCms'=>1,'uuid'=>$p['uuid'],'version'=>$p['version'],'sha'=>$p['sha']];}
        return ['blockName'=>'core/html','attrs'=>$attrs,'innerBlocks'=>[],'innerHTML'=>$html,'innerContent'=>[$html]];
    }
    public static function fromWire(string $wire,?\WP_Post $owner=null,?string $resource=null): ?array
    {
        $card=self::card($wire,true,$owner,$resource);return $card===null?null:self::native($card,$owner);
    }
    private static function fromBlock(array $block,?\WP_Post $owner): ?array
    {
        $attrs=$block['attrs']??null;$thumbnail=null;
        if(($block['blockName']??null)!=='core/html' || !is_array($attrs) || !empty($block['innerBlocks']))return null;
        if(($attrs['weactLinkCard']??null)===3){
            if($owner===null || array_keys($attrs)!==['weactNextCms','weactLinkCard','thumbnail'] || $attrs['weactNextCms']!==1 || !is_array($attrs['thumbnail']))return null;
            $thumbnail=$attrs['thumbnail'];
        }elseif(!in_array($attrs,[['weactNextCms'=>1,'weactLinkCard'=>1],['weactNextCms'=>1,'weactLinkCard'=>2]],true))return null;
        $html=$block['innerHTML']??'';
        if(!is_string($html) || !str_starts_with($html,"\n") || !str_ends_with($html,"\n"))return null;
        $card=self::card(substr($html,1,-1),false,$owner,null,$thumbnail);
        return $card!==null && serialize_block($block)===serialize_block(self::native($card,$owner))?$card:null;
    }
    public static function supportedBlock(array $block,?\WP_Post $owner=null): bool
    {
        return self::fromBlock($block,$owner)!==null;
    }
    public static function thumbnail(array $block,\WP_Post $owner): ?array
    {
        return self::fromBlock($block,$owner)['thumbnail']??null;
    }
}
