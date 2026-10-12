<?php
declare(strict_types=1);
namespace Weact;

/** Trusted, idempotent CLI import of source-linked editorial summaries. */
final class CmsImport
{
    /** Validate the whole immutable batch before any native WP or S3 writes. */
    public static function postBatch(array $payload): array
    {
        if(array_keys($payload)!==['records'] || !is_array($payload['records']) || !array_is_list($payload['records'])
            || count($payload['records'])<1 || count($payload['records'])>40)throw new \DomainException('Invalid CMS detail batch');
        $routes=['/base/board/act_read.php'=>['16','story'],'/base/board/thehome_read.php'=>['18','story'],
            '/base/board/news_read.php'=>['7','notice'],'/default/board/donateHistory_read.php'=>['8','report'],
            '/base/board/press_read.php'=>['19','story']];
        $seen=[];$out=[];
        foreach($payload['records']as$r){
            if(!is_array($r) || ($r['collection_level']??null)!=='verified_detail'
                || (array_key_exists('content_quality',$r) && !in_array($r['content_quality'],['source_linked_summary','source_excerpt'],true)))throw new \DomainException('Unverified CMS detail');
            $r=self::record($r,false);$p=parse_url($r['source_url']);$route=$routes[$p['path']??'']??null;
            $query=[];
            foreach(explode('&',$p['query']??'')as$pair){
                $parts=explode('=',$pair,2);
                if(count($parts)!==2 || isset($query[$parts[0]]))throw new \DomainException('Invalid CMS board query');
                $query[$parts[0]]=$parts[1];
            }
            if(!$route || count($query)!==3 || ($query['com_board_basic']??null)!=='read_form'
                || ($query['com_board_id']??null)!==$route[0] || $r['kind']!==$route[1]
                || !preg_match('/^[1-9][0-9]*$/D',$query['com_board_idx']??'')
                || filter_var($query['com_board_idx'],FILTER_VALIDATE_INT)===false)throw new \DomainException('Invalid CMS board identity');
            $board=$route[0];$idx=$query['com_board_idx'];$identity=$board.':'.$idx;
            if(isset($seen[$identity]))throw new \DomainException('Duplicate CMS detail identity');
            $seen[$identity]=true;
            $r['source_url']='https://weactkorea.org'.$p['path'].'?com_board_basic=read_form&com_board_idx='.$idx.'&com_board_id='.$board;
            $media=$r['media_urls']??null;
            if(!is_array($media) || !array_is_list($media) || count($media)>100)throw new \DomainException('Invalid CMS detail media');
            foreach($media as$m){
                if(!is_array($m) || !is_string($m['url']??null) || !is_string($m['alt']??null)
                    || trim($m['alt'])==='' || mb_strlen($m['alt'])>1000)throw new \DomainException('Invalid CMS media reference');
                $url=$m['url'];$image=parse_url($url);
                $prefix='/base/component/board/board_'.$board.'/u_image/'.$idx.'/';
                $file=substr($image['path']??'',strlen($prefix));$decoded=rawurldecode($file);
                if(($image['scheme']??'')!=='https' || ($image['host']??'')!=='weactkorea.org'
                    || isset($image['user']) || isset($image['pass']) || isset($image['port']) || isset($image['query']) || isset($image['fragment'])
                    || !str_starts_with($image['path']??'',$prefix) || str_contains($decoded,'..')
                    || preg_match('/[\x00-\x20\x7f\\\\\/%?#<>:"|]/u',$decoded)
                    || preg_match('/%(?![0-9a-f]{2})/i',$file)
                    || !preg_match('/^[\pL\pN_.() -]+\.(jpg|jpeg|png|webp)$/iuD',$decoded))throw new \DomainException('Unsafe CMS board image');
            }
            $out[]=$r;
        }
        return $out;
    }
    public static function blocks(string $html): string
    {
        $html=wp_kses_post($html);
        $dom=new \DOMDocument();$previous=libxml_use_internal_errors(true);
        try{$dom->loadHTML('<?xml encoding="utf-8" ?><div id="cms-import-root">'.$html.'</div>',LIBXML_NONET|LIBXML_NOERROR|LIBXML_NOWARNING);}
        finally{libxml_clear_errors();libxml_use_internal_errors($previous);}
        $root=$dom->getElementById('cms-import-root');if(!$root)return '';
        $wrap=static function(string $name,array $attrs,string $inner): string{
            return '<!-- wp:'.$name.($attrs?' '.wp_json_encode($attrs):'').' -->'.$inner.'<!-- /wp:'.$name.' -->';
        };
        $listBlock=static function(\DOMElement $node)use(&$listBlock,$dom,$wrap): string{
            $tag=strtolower($node->tagName);$items='';
            foreach($node->childNodes as$li){
                if(!$li instanceof \DOMElement || strtolower($li->tagName)!=='li')continue;
                $inner='';foreach($li->childNodes as$child){
                    $inner.=$child instanceof \DOMElement && in_array(strtolower($child->tagName),['ul','ol'],true)
                        ? $listBlock($child):$dom->saveHTML($child);
                }
                $items.=$wrap('list-item',[],'<li>'.$inner.'</li>');
            }
            $attrs=$tag==='ol'?['ordered'=>true]:[];$start='';
            if($tag==='ol' && ctype_digit($node->getAttribute('start')) && (int)$node->getAttribute('start')>1){
                $attrs['start']=(int)$node->getAttribute('start');$start=' start="'.$attrs['start'].'"';
            }
            return $wrap('list',$attrs,'<'.$tag.$start.' class="wp-block-list">'.$items.'</'.$tag.'>');
        };
        $out='';
        foreach($root->childNodes as$node){
            if(!$node instanceof \DOMElement){if(trim($node->textContent)!=='')$out.=$wrap('paragraph',[],'<p>'.esc_html($node->textContent).'</p>');continue;}
            $tag=strtolower($node->tagName);$markup=$dom->saveHTML($node);
            if(preg_match('/^h([2-6])$/D',$tag,$m)){
                $node->setAttribute('class','wp-block-heading');$out.=$wrap('heading',['level'=>(int)$m[1]],$dom->saveHTML($node));
            }elseif($tag==='ul' || $tag==='ol')$out.=$listBlock($node);
            elseif($tag==='table'){
                while($node->attributes->length)$node->removeAttributeNode($node->attributes->item(0));
                $rows=[];foreach($node->childNodes as$child)if($child instanceof \DOMElement && strtolower($child->tagName)==='tr')$rows[]=$child;
                if($rows){$body=$dom->createElement('tbody');$node->insertBefore($body,$rows[0]);foreach($rows as$row)$body->appendChild($row);}
                $out.=$wrap('table',['hasFixedLayout'=>false],'<figure class="wp-block-table">'.$dom->saveHTML($node).'</figure>');
            }
            elseif($tag==='p')$out.=$wrap('paragraph',[],$markup);
            else $out.=$wrap('paragraph',[],'<p>'.esc_html($node->textContent).'</p>');
        }
        return $out;
    }
    private static function date(string $value): \DateTimeImmutable
    {
        if(!preg_match('/^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.[0-9]{1,6})?(Z|[+-]([0-9]{2}):([0-9]{2}))$/D',$value,$m)
            || !checkdate((int)$m[2],(int)$m[3],(int)$m[1]) || (int)$m[4]>23 || (int)$m[5]>59 || (int)$m[6]>59
            || (isset($m[8]) && ((int)$m[8]>14 || (int)$m[9]>59 || ((int)$m[8]===14 && (int)$m[9]!==0))))throw new \DomainException('Invalid CMS source date');
        return new \DateTimeImmutable($value);
    }
    public static function record(array $r,bool $page): array
    {
        foreach(['title','summary','body_html','source_url','observed_at']as$key)if(!isset($r[$key]) || !is_string($r[$key]))throw new \DomainException('Invalid CMS source record');
        if(mb_strlen($r['title'])<1 || mb_strlen($r['title'])>255 || mb_strlen($r['summary'])>2000 || strlen($r['body_html'])>60000 || Cms::sourceUrl($r['source_url'])==='')throw new \DomainException('Invalid CMS source fields');
        if($page && (!isset($r['slug']) || !in_array($r['slug'],Cms::PAGE_KEYS,true)))throw new \DomainException('Invalid CMS page route');
        if(!$page && !in_array($r['kind']??null,['story','notice','report'],true))throw new \DomainException('Invalid CMS story kind');
        self::date($r['observed_at']);
        if(($r['published_at']??null)!==null){
            if(!is_string($r['published_at']))throw new \DomainException('Invalid CMS source date');
            $r['published_at']=self::date($r['published_at'])->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        }
        $r['body_html']=self::blocks($r['body_html']);return $r;
    }
}
