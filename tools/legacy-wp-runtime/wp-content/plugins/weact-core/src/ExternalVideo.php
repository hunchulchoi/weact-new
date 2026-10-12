<?php
declare(strict_types=1);
namespace Weact;

final class ExternalVideo
{
    public static function normalizeEntries($entries): array
    {
        if(!is_array($entries) || !array_is_list($entries) || count($entries)>3)throw new \DomainException('Up to three video links are allowed');
        $result=[];$seen=[];
        foreach($entries as$entry){
            if(!is_array($entry) || !is_string($entry['url']??null) || strlen($entry['url'])>2048)throw new \DomainException('Invalid video URL');
            $url=trim($entry['url']);
            if(!Animal::safeUrl($url))throw new \DomainException('Video URL must use HTTPS');
            $parts=parse_url($url);
            if(isset($parts['port']) || isset($parts['fragment']))throw new \DomainException('Invalid video URL');
            $host=strtolower($parts['host']);$path=$parts['path']??'/';$id=null;$provider=null;
            if(in_array($host,['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com','youtu.be','www.youtu.be'],true)){
                $provider='YouTube';
                if(in_array($host,['youtu.be','www.youtu.be'],true)){
                    if(preg_match('#^/([a-zA-Z0-9_-]{11})$#D',$path,$m))$id=$m[1];
                }elseif($path==='/watch'){
                    parse_str($parts['query']??'',$query);$value=$query['v']??null;
                    if(is_string($value) && preg_match('/^[a-zA-Z0-9_-]{11}$/D',$value))$id=$value;
                }elseif(preg_match('#^/(?:shorts|embed)/([a-zA-Z0-9_-]{11})$#D',$path,$m))$id=$m[1];
                if($id!==null){$canonical='https://www.youtube.com/watch?v='.$id;$embed='https://www.youtube-nocookie.com/embed/'.$id;}
            }elseif(in_array($host,['vimeo.com','www.vimeo.com','player.vimeo.com'],true)){
                $provider='Vimeo';$pattern=$host==='player.vimeo.com'?'#^/video/([1-9][0-9]{0,19})$#D':'#^/([1-9][0-9]{0,19})$#D';
                if(preg_match($pattern,$path,$m)){$id=$m[1];$canonical='https://vimeo.com/'.$id;$embed='https://player.vimeo.com/video/'.$id;}
            }
            if($id===null || $provider===null)throw new \DomainException('Only YouTube or Vimeo video links are allowed');
            if(isset($seen[$embed]))throw new \DomainException('Duplicate video link');$seen[$embed]=true;
            $label=$entry['label']??'';
            if(!is_string($label) || mb_strlen($label)>255)throw new \DomainException('Video label must be at most 255 characters');
            $result[]=['url'=>$canonical,'label'=>trim($label)?:$provider.' 영상','provider'=>$provider,'embed_url'=>$embed];
        }
        return $result;
    }
}
