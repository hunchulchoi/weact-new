<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchService.php';

/** Unregistered HTTP boundary. Raw pairs must retain duplicate encoded keys;
 * an eventual route port must not use parse_str or merged request parameters.
 * The service and its sources/index location are trusted constructor inputs. */
final class NativeSearchHttpController
{
    private const MAX_BYTES=524288;
    private const HEADERS=['Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff','X-Robots-Tag'=>'noindex, nofollow, noarchive'];
    private NativeSearchService $service;
    public function __construct(NativeSearchService $trustedService){$this->service=$trustedService;}
    private static function invalid():never{throw new \DomainException('Invalid search request');}
    private static function unavailable():never{throw new \RuntimeException('Search HTTP unavailable');}
    /** Form-encoded [key,value] tuples, in original order, with no defaults
     * supplied by callers. Structural errors precede service/analyzer activity. */
    private static function query($pairs):array
    {
        if(!is_array($pairs)||!array_is_list($pairs)||count($pairs)<1||count($pairs)>3)self::invalid();$values=[];$bytes=0;
        foreach($pairs as$pair){
            if(!is_array($pair)||!array_is_list($pair)||count($pair)!==2||!is_string($pair[0])||!is_string($pair[1]))self::invalid();
            [$key,$raw]=$pair;$bytes+=strlen($key)+strlen($raw)+2;
            if($bytes>4096||!in_array($key,['q','page','mode'],true)||isset($values[$key])||preg_match('/%(?![a-fA-F0-9]{2})/',$raw)||strpbrk($raw,'&#')!==false)self::invalid();
            $values[$key]=$raw;
        }
        if(!isset($values['q']))self::invalid();
        $query=SearchText::query(urldecode($values['q']));$page=$values['page']??'1';$mode=$values['mode']??'suggest';
        if(!preg_match('/^[1-9][0-9]{0,3}$/D',$page)||(int)$page>1000||!in_array($mode,['suggest','results'],true))self::invalid();
        return[$query,(int)$page,$mode];
    }
    private static function shape($value,array$keys):bool{return is_array($value)&&count($value)===count($keys)&&!array_diff($keys,array_keys($value));}
    private static function text($value,int$bytes):bool{return is_string($value)&&strlen($value)<=$bytes&&mb_check_encoding($value,'UTF-8')&&!preg_match('/[\x00-\x1f\x7f]/',$value);}
    /** Defense at the typed service seam. No arbitrary HTML, source fields,
     * indexed text, URLs, generations or cause messages are returned. */
    private static function receipt(array$value,string$query,int$page,string$mode):array
    {
        if(!self::shape($value,['query','items','page','has_more','terms'])||$value['query']!==$query||$value['page']!==$page||!is_bool($value['has_more'])
            ||!is_array($value['items'])||!array_is_list($value['items'])||count($value['items'])>($mode==='suggest'?6:24)
            ||!is_array($value['terms'])||!array_is_list($value['terms'])||count($value['terms'])>32)self::unavailable();
        $seen=[];foreach($value['terms']as$term){
            if(!self::text($term,320)||mb_strlen($term,'UTF-8')<2||preg_match('/[\x00-\x20\x7f]/',$term)||isset($seen['term:'.$term]))self::unavailable();$seen['term:'.$term]=true;
        }
        if(!$value['terms']&&($value['items']||$value['has_more']))self::unavailable();$items=[];$urls=[];
        foreach($value['items']as$item){
            if(!self::shape($item,['title','excerpt','label','url','title_html','excerpt_html'])||!self::text($item['title'],1200)||!self::text($item['excerpt'],728)||mb_strlen($item['excerpt'],'UTF-8')>182
                ||!in_array($item['label'],['위액트 안내','구조 소식','구조 동물 소식','언론 보도','공지사항','활동 보고','활동 소식'],true)
                ||!is_string($item['url'])||!preg_match('~^/\?(?:content=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|view=(?:about|volunteer|donate|stories))$~D',$item['url'])||isset($urls[$item['url']])
                ||$item['title_html']!==SearchText::highlight($item['title'],$value['terms'])||$item['excerpt_html']!==SearchText::highlight($item['excerpt'],$value['terms']))self::unavailable();
            $urls[$item['url']]=true;$items[]=['title'=>$item['title'],'excerpt'=>$item['excerpt'],'label'=>$item['label'],'url'=>$item['url'],'title_html'=>$item['title_html'],'excerpt_html'=>$item['excerpt_html']];
        }
        return['query'=>$query,'items'=>$items,'page'=>$page,'has_more'=>$value['has_more'],'terms'=>$value['terms']];
    }
    private static function response(int$status,?array$body,array$extra=[]):array
    {
        $headers=self::HEADERS+$extra;
        if($body!==null){$encoded=json_encode($body,JSON_THROW_ON_ERROR);if(strlen($encoded)>self::MAX_BYTES)self::unavailable();$headers['Content-Type']='application/json; charset=utf-8';$headers['Content-Length']=(string)strlen($encoded);}
        return['status'=>$status,'headers'=>$headers,'body'=>$body];
    }
    private static function error(int$status):array
    {
        $code=$status===503?'weact_search_unavailable':'weact_search_query';
        $message=$status===503?'검색을 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.':($status===405?'GET 요청이 필요합니다.':'120자 이내의 검색어를 입력해 주세요.');
        return['code'=>$code,'message'=>$message,'data'=>['status'=>$status]];
    }
    /** Pure request preflight: a canonical request or an already complete error
     * response. This performs no source, analyzer, storage or environment read. */
    public static function preflight($method,$rawQueryPairs):array
    {
        if($method!=='GET')return self::response(405,$method==='HEAD'?null:self::error(405),['Allow'=>'GET']);
        try{[$query,$page,$mode]=self::query($rawQueryPairs);return['query'=>$query,'page'=>$page,'mode'=>$mode];}
        catch(\Throwable$error){return self::invalidResponse();}
    }
    public static function invalidResponse():array{return self::response(400,self::error(400));}
    public static function unavailableResponse():array{return self::response(503,self::error(503));}
    /** Trusted lifecycle ports can defer this final response until cleanup. */
    public static function complete(array$value,array$request):array
    {
        if(!self::shape($request,['query','page','mode'])||!is_string($request['query'])||!is_int($request['page'])
            ||$request['page']<1||$request['page']>1000||!in_array($request['mode'],['suggest','results'],true))self::unavailable();
        try{if(SearchText::query($request['query'])!==$request['query'])self::unavailable();}
        catch(\Throwable$error){self::unavailable();}
        return self::response(200,self::receipt($value,$request['query'],$request['page'],$request['mode']));
    }
    public function handle($method,$rawQueryPairs):array
    {
        $request=self::preflight($method,$rawQueryPairs);if(isset($request['status']))return$request;
        try{return self::complete($this->service->search($request['query'],$request['page'],$request['mode']),$request);}
        catch(\DomainException$error){return self::invalidResponse();}
        catch(\Throwable$error){return self::unavailableResponse();}
    }
}
