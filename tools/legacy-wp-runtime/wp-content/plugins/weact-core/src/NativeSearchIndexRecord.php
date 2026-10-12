<?php
declare(strict_types=1);
namespace Weact;

/** Pure persistence preparation, not an index writer or publication grant.
 * Validate the trusted source and plan again; no analyzer, DB or WP is called.
 */
final class NativeSearchIndexRecord
{
    private const PLAN_KEYS=['document','sourceDigest','snapshotDigest','titleTokens','summaryTokens','bodyTokens','planDigest'];
    private const PAGE_KEYS=['id','page','label','title','summary','bodyText','url','publishedAt','modifiedAt','snapshotDigest','digest'];
    private const CONTENT_KEYS=['id','publicId','projectionVersion','kind','category','label','title','summary','bodyText','url','publishedAt','modifiedAt','sourceIdentity','snapshotDigest','digest'];
    private const PAGES=['about','volunteer','donate','stories'];
    private const LABELS=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고'];
    private const TOKEN_CAP=1048576,RECORD_CAP=4194304,TERM_CAP=50000;
    private function __construct(){}
    private static function fail():never{throw new \RuntimeException('Search index record unavailable');}
    private static function encode(array$value):string{try{return json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);}catch(\Throwable$error){self::fail();}}
    private static function hash(array$value):string{return hash('sha256',self::encode($value));}
    private static function digest($value):bool{return is_string($value)&&preg_match('/^[a-f0-9]{64}$/D',$value)===1;}
    private static function integer($value):bool{return is_int($value)&&$value>=1&&$value<=9007199254740991;}
    private static function date($value,bool$fraction):bool{
        if(!is_string($value)||!preg_match($fraction?'/^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.[0-9]{6})?Z$/D':'/^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})Z$/D',$value,$parts)||substr($value,0,4)==='0000')return false;
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s',$parts[1],new \DateTimeZone('UTC'));$errors=\DateTimeImmutable::getLastErrors();return$date!==false&&(!$errors||!($errors['error_count']||$errors['warning_count']))&&$date->format('Y-m-d\TH:i:s')===$parts[1];
    }
    private static function text($value,int$max,bool$required=false,bool$multiline=false):bool{
        if(!is_string($value)||strlen($value)>$max||!mb_check_encoding($value,'UTF-8')||preg_match($multiline?'/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/':'/[\x00-\x1f\x7f]/',$value)||($required&&$value===''))return false;
        return$multiline||trim((string)preg_replace('/\s+/u',' ',$value))===$value;
    }
    private static function document(array$document):void{
        $page=array_keys($document)===self::PAGE_KEYS;if(!$page&&array_keys($document)!==self::CONTENT_KEYS)self::fail();
        if(!self::text($document['title'],1200,true)||!self::text($document['summary'],65536,false,$page)||!self::text($document['bodyText'],1048576,false,$page)
            ||strlen($document['title'].$document['summary'].$document['bodyText'])>262144||!self::digest($document['snapshotDigest'])||!self::digest($document['digest'])
            ||($document['publishedAt']!==null&&!self::date($document['publishedAt'],!$page))||!self::date($document['modifiedAt'],!$page))self::fail();
        if($page){
            if(!is_string($document['page'])||!in_array($document['page'],self::PAGES,true)||$document['id']!=='page:'.$document['page']||$document['url']!=='/?view='.$document['page']||$document['label']!=='위액트 안내')self::fail();
        }else{
            $uuid=$document['publicId'];$category=$document['category'];$identity=$document['sourceIdentity'];
            if(!is_string($uuid)||!preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid)||$document['id']!=='content:'.$uuid||$document['url']!=='/?content='.$uuid
                ||!self::integer($document['projectionVersion'])||!is_string($category)||!isset(self::LABELS[$category])||$document['label']!==self::LABELS[$category]
                ||$document['kind']!==(in_array($category,['notice','report'],true)?$category:'story'))self::fail();
            if($identity!==null&&(!is_array($identity)||array_keys($identity)!==['board','idx']||!in_array($identity['board'],[7,8,16,18,19],true)||!self::integer($identity['idx'])))self::fail();
        }
        $withoutDigest=$document;unset($withoutDigest['digest']);if(!hash_equals(self::hash($withoutDigest),$document['digest']))self::fail();
    }
    private static function terms(string$tokens,int&$entries):array{
        if($tokens==='')return[];$terms=[];$positions=[];
        foreach(explode(' ',$tokens)as$token){
            if(strlen($token)>320||mb_strlen($token,'UTF-8')<2||preg_match('/[\x00-\x20\x7f]/',$token))self::fail();
            // Prefix prevents PHP's decimal-key coercion ("12" vs "012").
            $key='t:'.$token;
            if(!isset($positions[$key])){if(++$entries>self::TERM_CAP)self::fail();$positions[$key]=count($terms);$terms[]=['token'=>$token,'count'=>1];}
            else++$terms[$positions[$key]]['count'];
        }return$terms;
    }
    public static function fromPlan(array$plan):array{
        try{
            if(array_keys($plan)!==self::PLAN_KEYS||!is_array($plan['document']))self::fail();$document=$plan['document'];self::document($document);
            foreach(['sourceDigest','snapshotDigest','planDigest']as$key)if(!self::digest($plan[$key]))self::fail();
            if($plan['sourceDigest']!==$document['digest']||$plan['snapshotDigest']!==$document['snapshotDigest'])self::fail();
            $total=0;foreach(['titleTokens','summaryTokens','bodyTokens']as$key){$value=$plan[$key];if(!is_string($value))self::fail();$total+=strlen($value);if($total>self::TOKEN_CAP||!mb_check_encoding($value,'UTF-8'))self::fail();}
            $withoutDigest=$plan;unset($withoutDigest['planDigest']);if(!hash_equals(self::hash($withoutDigest),$plan['planDigest']))self::fail();
            $entries=0;$title=self::terms($plan['titleTokens'],$entries);$summary=self::terms($plan['summaryTokens'],$entries);$body=self::terms($plan['bodyTokens'],$entries);
            $record=['id'=>$document['id'],'document'=>$document,'sourceDigest'=>$plan['sourceDigest'],'snapshotDigest'=>$plan['snapshotDigest'],'planDigest'=>$plan['planDigest'],
                'titleTokens'=>$plan['titleTokens'],'summaryTokens'=>$plan['summaryTokens'],'bodyTokens'=>$plan['bodyTokens'],'titleTerms'=>$title,'summaryTerms'=>$summary,'bodyTerms'=>$body];
            $record['recordDigest']=self::hash($record);if(strlen(self::encode($record))>self::RECORD_CAP)self::fail();return$record;
        }catch(\Throwable$error){self::fail();}
    }
}
