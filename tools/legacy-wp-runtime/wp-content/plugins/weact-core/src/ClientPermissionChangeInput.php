<?php
declare(strict_types=1);
namespace Weact;

/** Syntax and logical patch only. Native authority, reauth and CAS are separate. */
final class ClientPermissionChangeInput
{
    private const IDS=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report','adopt','popups','schedules'];
    private const OPS=['view','create','edit','delete'];
    private const PATCH=['version','targetId','policyVersion','resources','accounts','mutationId'];
    private static function invalid(int $status=400): \WP_Error
    {
        return new \WP_Error($status===400?'INVALID_REQUEST':'SOURCE_UNAVAILABLE',
            $status===400?'요청 형식을 확인해 주세요.':'자료를 불러올 수 없습니다.',['status'=>$status]);
    }
    private static function require(bool $condition): void
    {
        if(!$condition)throw new \RuntimeException('Invalid permission input');
    }
    private static function keys(mixed $value,array $expected): array
    {
        self::require(is_array($value));$keys=array_keys($value);sort($keys);sort($expected);self::require($keys===$expected);return $value;
    }
    private static function page(string $id): bool{return in_array($id,array_slice(self::IDS,0,4),true);}
    private static function canonicalPatch(array $input): array
    {
        self::keys($input,self::PATCH);
        self::require(is_string($input['version']) && preg_match('/^sha256:[a-f0-9]{64}$/D',$input['version'])===1
            && is_int($input['targetId']) && $input['targetId']>0 && $input['targetId']<=9007199254740991 && $input['policyVersion']===1
            && is_string($input['mutationId']) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$input['mutationId'])===1);
        $given=self::keys($input['resources'],self::IDS);$resources=[];
        foreach(self::IDS as$id){$row=self::keys($given[$id],self::OPS);$out=[];
            foreach(self::OPS as$op){self::require(is_bool($row[$op]));self::require(!self::page($id) || !in_array($op,['create','delete'],true) || $row[$op]===false);$out[$op]=$row[$op];}
            $resources[$id]=$out;
        }
        $accounts=self::keys($input['accounts'],['create','delete']);foreach($accounts as$value)self::require(is_bool($value));
        return ['version'=>$input['version'],'targetId'=>$input['targetId'],'policyVersion'=>1,'resources'=>$resources,
            'accounts'=>['create'=>$accounts['create'],'delete'=>$accounts['delete']],'mutationId'=>$input['mutationId']];
    }
    public static function patch(array $input): array|\WP_Error
    {
        try{return self::canonicalPatch($input);}catch(\Throwable $e){return self::invalid();}
    }
    public static function validate(array $input): array|\WP_Error
    {
        try{
            self::keys($input,[...self::PATCH,'reauthPassword']);$password=$input['reauthPassword'];
            self::require(is_string($password) && strlen($password)>0 && strlen($password)<=4096 && mb_check_encoding($password,'UTF-8') && mb_strlen($password,'UTF-8')<=4096);
            unset($input['reauthPassword']);return self::canonicalPatch($input)+['reauthPassword'=>$password];
        }catch(\Throwable $e){return self::invalid();}
    }
    /** json_decode proves grammar; this walker proves decoded keys per object and
     * integer token spelling without inspecting JSON-looking password text. */
    private static function space(string $raw,int &$at): void
    {
        while(isset($raw[$at]) && str_contains(" \t\r\n",$raw[$at]))++$at;
    }
    private static function stringToken(string $raw,int &$at): string
    {
        $start=$at++;while(isset($raw[$at])){if($raw[$at]==='\\'){$at+=2;continue;}if($raw[$at++]==='"')return json_decode(substr($raw,$start,$at-$start),true,2,JSON_THROW_ON_ERROR);}
        throw new \RuntimeException('Invalid permission input');
    }
    private static function walk(string $raw,int &$at,int $depth,int &$nodes): void
    {
        self::require($depth<=128 && ++$nodes<=100000);self::space($raw,$at);$kind=$raw[$at]??'';
        if($kind==='{' || $kind==='['){$object=$kind==='{';$end=$object?'}':']';++$at;self::space($raw,$at);$seen=[];
            if(($raw[$at]??'')===$end){++$at;return;}
            do{
                if($object){self::require(($raw[$at]??'')==='"');$key=self::stringToken($raw,$at);
                    self::require(!array_key_exists($key,$seen) && !in_array($key,['__proto__','prototype','constructor'],true));$seen[$key]=true;
                    self::space($raw,$at);self::require(($raw[$at++]??'')===':');}
                self::walk($raw,$at,$depth+1,$nodes);self::space($raw,$at);$next=$raw[$at++]??'';if($next===$end)return;
                self::require($next===',');self::space($raw,$at);
            }while(true);
        }
        if($kind==='"'){self::stringToken($raw,$at);return;}
        $start=$at;while(isset($raw[$at]) && !str_contains(" \t\r\n,}]",$raw[$at]))++$at;$token=substr($raw,$start,$at-$start);
        if(in_array($token,['true','false','null'],true))return;
        self::require(preg_match('/^(?:0|[1-9][0-9]*)$/D',$token)===1 && strlen($token)<=16 && (strlen($token)<16 || strcmp($token,'9007199254740991')<=0));
    }
    private static function arrays(mixed $value): mixed
    {
        if($value instanceof \stdClass)$value=(array)$value;
        if(is_array($value)){foreach($value as$key=>$child)$value[$key]=self::arrays($child);}return $value;
    }
    public static function parse(string $raw): array|\WP_Error
    {
        try{
            self::require(strlen($raw)>0 && strlen($raw)<=32768 && mb_check_encoding($raw,'UTF-8') && !str_starts_with($raw,"\xef\xbb\xbf"));
            $object=json_decode($raw,false,128,JSON_THROW_ON_ERROR|JSON_BIGINT_AS_STRING);self::require($object instanceof \stdClass);
            $at=0;$nodes=0;self::walk($raw,$at,0,$nodes);self::space($raw,$at);self::require($at===strlen($raw));
            return self::validate(self::arrays($object));
        }catch(\Throwable $e){return self::invalid();}
    }
    /** Existing metadata is a bounded, native array/scalar tree; no objects,
     * recursive refs, nonfinite floats or invalid UTF8 can reach native writes. */
    private static function tree(mixed $value,int $depth,int &$nodes): void
    {
        self::require($depth<=16 && ++$nodes<=10000);
        if(is_array($value)){self::require(count($value)<=1000);foreach($value as$key=>$child){self::require(\ReflectionReference::fromArrayElement($value,$key)===null);self::require(is_int($key) || (is_string($key) && mb_check_encoding($key,'UTF-8')));self::tree($child,$depth+1,$nodes);}return;}
        self::require($value===null || is_bool($value) || is_int($value) || (is_float($value) && is_finite($value)) || (is_string($value) && mb_check_encoding($value,'UTF-8')));
    }
    private static function policy(mixed $raw): void
    {
        if($raw===null || $raw==='')return;
        self::require(is_array($raw) && count($raw)<=16 && ($raw['version']??null)===1);$nodes=0;self::tree($raw,0,$nodes);self::require(strlen(serialize($raw))<=65536);
        foreach(['resources','accounts']as$key)if(array_key_exists($key,$raw))self::require(is_array($raw[$key]));
        $resources=$raw['resources']??[];self::require(count($resources)<=100);
        foreach($resources as$id=>$row)self::require(is_string($id));
        foreach(self::IDS as$id){if(!array_key_exists($id,$resources))continue;self::require(is_array($resources[$id]));
            foreach(self::OPS as$op)if(array_key_exists($op,$resources[$id]))self::require(is_bool($resources[$id][$op]));}
        foreach(['create','delete']as$op)if(array_key_exists($op,$raw['accounts']??[]))self::require(is_bool($raw['accounts'][$op]));
    }
    /** Full boolean proposal is not replacement authority. Equal effective
     * values preserve raw presence and unknown metadata exactly. */
    public static function merge(mixed $rawPolicy,array $proposal): array|\WP_Error
    {
        $input=self::patch($proposal);if($input instanceof \WP_Error)return $input;
        try{
            self::policy($rawPolicy);$merged=$rawPolicy;$changes=[];
            foreach([...self::IDS,'accounts']as$id){$ops=$id==='accounts'?['create','delete']:self::OPS;
                foreach($ops as$op){if($id!=='accounts' && self::page($id) && in_array($op,['create','delete'],true))continue;
                    $row=$id==='accounts'?($rawPolicy['accounts']??[]):($rawPolicy['resources'][$id]??[]);
                    $before=array_key_exists($op,$row)?($row[$op]?'allow':'deny'):'unset';
                    $after=$id==='accounts'?$input['accounts'][$op]:$input['resources'][$id][$op];
                    if(($before==='allow')===$after)continue;
                    if($merged===null || $merged==='')$merged=['version'=>1];
                    if($id==='accounts')$merged['accounts'][$op]=$after;else $merged['resources'][$id][$op]=$after;
                    $changes[]=['resource'=>$id,'operation'=>$op,'before'=>$before,'after'=>$after?'allow':'deny'];
                }
            }
            self::policy($merged);return ['policy'=>$merged,'changes'=>$changes,'changed'=>$changes!==[]];
        }catch(\Throwable $e){return self::invalid(503);}
    }
}
