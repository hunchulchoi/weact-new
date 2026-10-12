<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/Nori.php';

/** WP-free preparation only. The caller supplies a trusted source receipt and
 * analyzer; neither an unkeyed digest nor this plan grants indexing/serving.
 * No raw rows, SQL, native IDs or caller-selected analyzer endpoint are accepted.
 */
final class NativeSearchTokenPlan
{
    private const PAGE_KEYS=['id','page','label','title','summary','bodyText','url','publishedAt','modifiedAt','snapshotDigest','digest'];
    private const CONTENT_KEYS=['id','publicId','projectionVersion','kind','category','label','title','summary','bodyText','url','publishedAt','modifiedAt','sourceIdentity','snapshotDigest','digest'];
    private const PAGES=['about','volunteer','donate','stories'];
    private const LABELS=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고'];
    private const MAX_TOKENS_BYTES=1048576;
    private Nori $analyzer;
    public function __construct(Nori $trustedAnalyzer){$this->analyzer=$trustedAnalyzer;}
    private static function fail():never{throw new \RuntimeException('Search token plan unavailable');}
    private static function hash(array $value):string{
        try{return hash('sha256',json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));}
        catch(\Throwable $error){self::fail();}
    }
    private static function digest($value):bool{return is_string($value)&&preg_match('/^[a-f0-9]{64}$/D',$value)===1;}
    private static function integer($value):bool{return is_int($value)&&$value>=1&&$value<=9007199254740991;}
    private static function date($value,bool $fraction):bool{
        if(!is_string($value)||!preg_match($fraction?'/^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.[0-9]{6})?Z$/D':'/^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})Z$/D',$value,$parts)||substr($value,0,4)==='0000')return false;
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s',$parts[1],new \DateTimeZone('UTC'));$errors=\DateTimeImmutable::getLastErrors();
        return $date!==false&&(!$errors||!($errors['error_count']||$errors['warning_count']))&&$date->format('Y-m-d\TH:i:s')===$parts[1];
    }
    private static function text($value,int $max,bool $required=false,bool $multiline=false):bool{
        // These strings are already source-projected plain text. Decoding or
        // stripping a second time would lose literal entities/tags/URL text.
        if(!is_string($value)||strlen($value)>$max||!mb_check_encoding($value,'UTF-8')||preg_match($multiline?'/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/':'/[\x00-\x1f\x7f]/',$value)||($required&&$value===''))return false;
        return $multiline||trim((string)preg_replace('/\s+/u',' ',$value))===$value;
    }
    private static function validate(array $document):void{
        $page=array_keys($document)===self::PAGE_KEYS;
        if(!$page&&array_keys($document)!==self::CONTENT_KEYS)self::fail();
        if(!self::text($document['title'],1200,true)||!self::text($document['summary'],65536,false,$page)||!self::text($document['bodyText'],1048576,false,$page)
            ||strlen($document['title'].$document['summary'].$document['bodyText'])>262144
            ||!self::digest($document['snapshotDigest'])||!self::digest($document['digest'])
            ||($document['publishedAt']!==null&&!self::date($document['publishedAt'],!$page))||!self::date($document['modifiedAt'],!$page))self::fail();
        if($page){
            if(!is_string($document['page'])||!in_array($document['page'],self::PAGES,true)||$document['id']!=='page:'.$document['page']
                ||$document['url']!=='/?view='.$document['page']||$document['label']!=='위액트 안내')self::fail();
        }else{
            $uuid=$document['publicId'];$category=$document['category'];$identity=$document['sourceIdentity'];
            if(!is_string($uuid)||!preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid)
                ||$document['id']!=='content:'.$uuid||$document['url']!=='/?content='.$uuid||!self::integer($document['projectionVersion'])
                ||!is_string($category)||!isset(self::LABELS[$category])||$document['label']!==self::LABELS[$category]
                ||$document['kind']!==(in_array($category,['notice','report'],true)?$category:'story'))self::fail();
            if($identity!==null&&(!is_array($identity)||array_keys($identity)!==['board','idx']
                ||!in_array($identity['board'],[7,8,16,18,19],true)||!self::integer($identity['idx'])))self::fail();
        }
        $withoutDigest=$document;unset($withoutDigest['digest']);
        if(!hash_equals(self::hash($withoutDigest),$document['digest']))self::fail();
    }
    private function tokens(string $text,int &$total):string{
        // Match CmsSearch::plain whitespace preparation without reinterpreting
        // already projected source text as HTML or entities a second time.
        $text=trim((string)preg_replace('/\s+/u',' ',$text));
        if(strlen($text)>262144)self::fail();$out='';
        while($text!==''){
            $chunk=mb_strcut($text,0,24000,'UTF-8');$remaining=substr($text,strlen($chunk));
            if($remaining!==''&&($space=strrpos($chunk,' '))!==false&&$space>12000){$remaining=substr($chunk,$space+1).$remaining;$chunk=substr($chunk,0,$space);}
            foreach($this->analyzer->tokens($chunk)as$token){
                if(!is_string($token)||!mb_check_encoding($token,'UTF-8')||strlen($token)>320||mb_strlen($token,'UTF-8')<2||preg_match('/[\x00-\x20\x7f]/',$token))self::fail();
                $size=strlen($token)+($out===''?0:1);if($total+$size>self::MAX_TOKENS_BYTES)self::fail();
                $total+=$size;$out.=($out===''?'':' ').$token;
            }$text=$remaining;
        }return$out;
    }
    public function prepare(array $document):array{
        try{
            self::validate($document);$total=0;
            $title=$this->tokens($document['title'],$total);
            $summary=$this->tokens($document['summary'],$total);
            $body=$this->tokens(trim($document['bodyText'].' '.$document['label']),$total);
            $plan=['document'=>$document,'sourceDigest'=>$document['digest'],'snapshotDigest'=>$document['snapshotDigest'],
                'titleTokens'=>$title,'summaryTokens'=>$summary,'bodyTokens'=>$body];
            $plan['planDigest']=self::hash($plan);return$plan;
        }catch(\Throwable $error){self::fail();}
    }
}
