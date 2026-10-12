<?php
declare(strict_types=1);
namespace Weact;
final class SearchText
{
    public static function query($value): string
    {
        if(!is_string($value) || strlen($value)>480 || !mb_check_encoding($value,'UTF-8')
            || preg_match('/[\x00-\x1f\x7f]/',$value))throw new \DomainException('Invalid search query');
        $value=trim((string)preg_replace('/\s+/u',' ',$value));
        if($value==='' || mb_strlen($value)>120)throw new \DomainException('Invalid search query');
        return $value;
    }
    public static function highlight(string $text,array $terms): string
    {
        $terms=array_values(array_unique(array_filter($terms,static fn($t)=>is_string($t) && $t!=='' && mb_strlen($t)<=80)));
        $terms=array_slice($terms,0,32);usort($terms,static fn($a,$b)=>mb_strlen($b)<=>mb_strlen($a));
        $escape=static fn($s)=>htmlspecialchars($s,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');
        if(!$terms)return $escape($text);
        $pattern='/('.implode('|',array_map(static fn($t)=>preg_quote($t,'/'),$terms)).')/iu';
        $parts=preg_split($pattern,$text,-1,PREG_SPLIT_DELIM_CAPTURE);if(!is_array($parts))return $escape($text);
        $out='';foreach($parts as$i=>$part)$out.=($i%2?'<mark>':'').$escape($part).($i%2?'</mark>':'');return $out;
    }
    public static function excerpt(string $text,array $terms,int $length=180): string
    {
        $text=trim((string)preg_replace('/\s+/u',' ',$text));$first=null;
        foreach($terms as$term){if(!is_string($term) || $term==='')continue;$position=mb_stripos($text,$term);if($position!==false && ($first===null || $position<$first))$first=$position;}
        $start=max(0,($first??0)-45);return ($start>0?'…':'').mb_substr($text,$start,$length).(mb_strlen($text)>$start+$length?'…':'');
    }
}
