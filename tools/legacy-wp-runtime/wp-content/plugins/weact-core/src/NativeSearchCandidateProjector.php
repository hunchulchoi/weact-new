<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/CmsCategory.php';

/** Current native receipts only; candidates carry identity/digest, never content.
 * Callbacks must be trusted Native(Pdo)ContentsSearchSource::current and
 * Native(Pdo)PagesSearchSource::documents adapters, not an index/result cache.
 * This module neither grants publication nor owns a database transaction. */
final class NativeSearchCandidateProjector
{
    private const UUID='/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D';
    private const SHA='/^[a-f0-9]{64}$/D';
    private const PAGES=['about','volunteer','donate','stories'];
    private const CONTENT_KEYS=['id','publicId','projectionVersion','kind','category','label','title','summary','bodyText','url','publishedAt','modifiedAt','sourceIdentity','snapshotDigest','digest'];
    private const PAGE_KEYS=['id','page','label','title','summary','bodyText','url','publishedAt','modifiedAt','snapshotDigest','digest'];
    private \Closure $contentsCurrent;
    private \Closure $pagesDocuments;

    public function __construct(callable $contentsCurrent,callable $pagesDocuments)
    {
        $this->contentsCurrent=\Closure::fromCallable($contentsCurrent);
        $this->pagesDocuments=\Closure::fromCallable($pagesDocuments);
    }
    private static function fail(): never {throw new \RuntimeException('Search candidate projection unavailable');}
    private static function shape($value,array $keys): bool
    {
        return is_array($value)&&count($value)===count($keys)&&!array_diff($keys,array_keys($value));
    }
    private static function positive($value): bool {return is_int($value)&&$value>=1&&$value<=9007199254740991;}
    private static function text($value,int $cap,bool $multiline=false): bool
    {
        return is_string($value)&&strlen($value)<=$cap&&preg_match('//u',$value)===1&&!preg_match($multiline?'/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/':'/[\x00-\x1f\x7f]/',$value);
    }
    private static function date($value,bool $fraction): \DateTimeImmutable
    {
        $pattern=$fraction?'/^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.([0-9]{6}))?Z$/D':'/^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})Z$/D';
        if(!is_string($value)||!preg_match($pattern,$value,$parts)||substr($value,0,4)==='0000')self::fail();
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s',$parts[1],new \DateTimeZone('UTC'));
        if(!$date||$date->format('Y-m-d\TH:i:s')!==$parts[1])self::fail();
        return isset($parts[2])?$date->modify('+'.(int)$parts[2].' microseconds'):$date;
    }
    /** Validate even unselected page records before making any output available.
     * Canonical key order is the existing native source digest order. */
    private static function document($value,bool $content,\DateTimeImmutable $clock,int &$bytes): array
    {
        $keys=$content?self::CONTENT_KEYS:self::PAGE_KEYS;
        if(!self::shape($value,$keys))self::fail();$doc=[];foreach($keys as$key)$doc[$key]=$value[$key];
        if(!self::text($doc['title'],1200)||$doc['title']===''||!self::text($doc['summary'],65536,!$content)||!self::text($doc['bodyText'],262144,!$content)
            ||strlen($doc['title'].$doc['summary'].$doc['bodyText'])>262144)self::fail();
        if(!is_string($doc['snapshotDigest'])||!preg_match(self::SHA,$doc['snapshotDigest'])||!is_string($doc['digest'])||!preg_match(self::SHA,$doc['digest']))self::fail();
        if($content){
            if(!is_string($doc['publicId'])||!preg_match(self::UUID,$doc['publicId'])||$doc['id']!=='content:'.$doc['publicId']||$doc['url']!=='/?content='.$doc['publicId']
                ||!self::positive($doc['projectionVersion'])||!is_string($doc['category'])||!isset(CmsCategory::TABS[$doc['category']])
                ||$doc['kind']!==CmsCategory::kind($doc['category'])||$doc['label']!==CmsCategory::TABS[$doc['category']])self::fail();
            if($doc['sourceIdentity']!==null){$identity=$doc['sourceIdentity'];
                if(!self::shape($identity,['board','idx'])||!in_array($identity['board'],[16,18,19,7,8],true)||!self::positive($identity['idx']))self::fail();
                $doc['sourceIdentity']=['board'=>$identity['board'],'idx'=>$identity['idx']];
            }
        }else{
            if(!is_string($doc['page'])||!in_array($doc['page'],self::PAGES,true)||$doc['id']!=='page:'.$doc['page']||$doc['url']!=='/?view='.$doc['page']||$doc['label']!=='위액트 안내')self::fail();
        }
        self::date($doc['modifiedAt'],$content);
        if($doc['publishedAt']!==null&&self::date($doc['publishedAt'],$content)>$clock)self::fail();
        try{
            $bytes+=strlen(json_encode($doc,JSON_THROW_ON_ERROR));if($bytes>8388608)self::fail();
            $without=$doc;unset($without['digest']);$actual=hash('sha256',json_encode($without,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));
        }catch(\Throwable $error){self::fail();}
        if(!hash_equals($doc['digest'],$actual))self::fail();return $doc;
    }
    /** Missing or changed current receipts are omitted, with ranking preserved.
     * Source failure is all-or-nothing; this is not an indexed serving endpoint. */
    public function project(array $candidates,?\DateTimeImmutable $asOf=null): array
    {
        if(!array_is_list($candidates)||count($candidates)>100)throw new \DomainException('Invalid search candidates');
        $seen=[];$contentIds=[];$wantsPages=false;
        foreach($candidates as$candidate){
            if(!self::shape($candidate,['id','digest'])||!is_string($candidate['id'])||strlen($candidate['id'])>44||!is_string($candidate['digest'])||!preg_match(self::SHA,$candidate['digest'])||isset($seen[$candidate['id']]))throw new \DomainException('Invalid search candidates');
            $id=$candidate['id'];
            if(str_starts_with($id,'content:')&&preg_match(self::UUID,substr($id,8)))$contentIds[]=substr($id,8);
            elseif(str_starts_with($id,'page:')&&in_array(substr($id,5),self::PAGES,true))$wantsPages=true;
            else throw new \DomainException('Invalid search candidates');$seen[$id]=true;
        }
        if(!$candidates)return [];
        $clock=($asOf??new \DateTimeImmutable('now',new \DateTimeZone('UTC')))->setTimezone(new \DateTimeZone('UTC'));
        $current=[];$bytes=0;
        try{
            if($contentIds){
                $docs=($this->contentsCurrent)($contentIds,$clock);
                if(!is_array($docs)||!array_is_list($docs)||count($docs)>count($contentIds))self::fail();
                $requested=array_flip($contentIds);$last=-1;
                foreach($docs as$value){$doc=self::document($value,true,$clock,$bytes);$rank=$requested[$doc['publicId']]??null;
                    if($rank===null||$rank<=$last||isset($current[$doc['id']]))self::fail();$last=$rank;$current[$doc['id']]=$doc;
                }
            }
            if($wantsPages){
                $docs=($this->pagesDocuments)($clock);
                if(!is_array($docs)||!array_is_list($docs)||count($docs)>4)self::fail();$last=-1;
                foreach($docs as$value){$doc=self::document($value,false,$clock,$bytes);$rank=array_search($doc['page'],self::PAGES,true);
                    if($rank<=$last||isset($current[$doc['id']]))self::fail();$last=$rank;$current[$doc['id']]=$doc;
                }
            }
        }catch(\Throwable $error){self::fail();}
        $result=[];foreach($candidates as$candidate){$doc=$current[$candidate['id']]??null;
            if($doc!==null&&hash_equals($candidate['digest'],$doc['digest']))$result[]=$doc;
        }return $result;
    }
}
