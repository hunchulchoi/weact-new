<?php
declare(strict_types=1);
namespace Weact;

/** Syntax only. No account uniqueness, hashing, authority or writes. */
final class ClientAccountChangeInput
{
    private static function invalid(): \WP_Error
    {
        return new \WP_Error('INVALID_REQUEST','요청 형식을 확인해 주세요.',['status'=>400]);
    }
    private static function require(bool $yes): void
    {
        if(!$yes)throw new \RuntimeException('Invalid account input');
    }
    private static function keys(array $input,array $expected): void
    {
        $keys=array_keys($input);sort($keys);sort($expected);self::require($keys===$expected);
    }
    private static function password(mixed $value): string
    {
        self::require(is_string($value) && strlen($value)>0 && strlen($value)<=4096
            && mb_check_encoding($value,'UTF-8') && mb_strlen($value,'UTF-8')<=4096);
        // Deliberately preserve spaces, controls, combining characters and bytes.
        return $value;
    }
    private static function canonical(array $input,bool $credentials): array
    {
        $op=$input['operation']??null;self::require($op==='create' || $op==='delete');
        $fields=['operation','version','mutationId'];
        if($credentials)$fields[]='reauthPassword';
        $fields=[...$fields,...($op==='create'?($credentials?['login','password','displayName']:['login','displayName']):['targetId'])];
        self::keys($input,$fields);
        self::require(is_string($input['version']) && preg_match('/^sha256:[a-f0-9]{64}$/D',$input['version'])===1
            && is_string($input['mutationId']) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$input['mutationId'])===1);
        $out=['operation'=>$op,'version'=>$input['version'],'mutationId'=>$input['mutationId']];
        if($credentials)$out['reauthPassword']=self::password($input['reauthPassword']);
        if($op==='create'){
            self::require(is_string($input['login']) && preg_match('/^[a-z0-9][a-z0-9._-]{2,59}$/D',$input['login'])===1);
            $name=$input['displayName'];self::require(is_string($name) && strlen($name)>0 && strlen($name)<=1000
                && mb_check_encoding($name,'UTF-8') && mb_strlen($name,'UTF-8')<=250 && preg_match('/[\x00-\x1f\x7f]/u',$name)===0);
            $out['login']=$input['login'];if($credentials)$out['password']=self::password($input['password']);$out['displayName']=$name;
        }else{
            self::require(is_int($input['targetId']) && $input['targetId']>0 && $input['targetId']<=9007199254740991);$out['targetId']=$input['targetId'];
        }
        return $out;
    }
    /** Contains credentials. Never persist/log the returned input. */
    public static function validate(array $input): array|\WP_Error
    {
        try{return self::canonical($input,true);}catch(\Throwable $ignored){return self::invalid();}
    }
    /** Exact password-free metadata syntax, not a mutation authority receipt. */
    public static function patch(array $input): array|\WP_Error
    {
        try{return self::canonical($input,false);}catch(\Throwable $ignored){return self::invalid();}
    }
    /** Project only a fully validated input; both credentials are omitted. */
    public static function audit(array $input): array|\WP_Error
    {
        $value=self::validate($input);if($value instanceof \WP_Error)return $value;
        unset($value['password'],$value['reauthPassword']);return $value;
    }
    private static function space(string $raw,int &$at): void
    {
        while(isset($raw[$at]) && str_contains(" \t\r\n",$raw[$at]))++$at;
    }
    private static function stringToken(string $raw,int &$at): string
    {
        $start=$at++;
        while(isset($raw[$at])){
            if($raw[$at]==='\\'){$at+=2;continue;}
            if($raw[$at++]==='"')return json_decode(substr($raw,$start,$at-$start),true,2,JSON_THROW_ON_ERROR);
        }
        throw new \RuntimeException('Invalid account input');
    }
    /** json_decode proves grammar; this bounded walker proves decoded object
     * keys and original numeric token spelling, never credential text contents. */
    private static function walk(string $raw,int &$at,int $depth,int &$nodes): void
    {
        self::require($depth<=128 && ++$nodes<=100000);self::space($raw,$at);$kind=$raw[$at]??'';
        if($kind==='{' || $kind==='['){
            $object=$kind==='{';$end=$object?'}':']';++$at;self::space($raw,$at);$seen=[];
            if(($raw[$at]??'')===$end){++$at;return;}
            do{
                if($object){
                    self::require(($raw[$at]??'')==='"');$key=self::stringToken($raw,$at);
                    self::require(!array_key_exists($key,$seen) && !in_array($key,['__proto__','prototype','constructor'],true));$seen[$key]=true;
                    self::space($raw,$at);self::require(($raw[$at++]??'')===':');
                }
                self::walk($raw,$at,$depth+1,$nodes);self::space($raw,$at);$next=$raw[$at++]??'';
                if($next===$end)return;self::require($next===',');self::space($raw,$at);
            }while(true);
        }
        if($kind==='"'){self::stringToken($raw,$at);return;}
        $start=$at;while(isset($raw[$at]) && !str_contains(" \t\r\n,}]",$raw[$at]))++$at;$token=substr($raw,$start,$at-$start);
        if(in_array($token,['true','false','null'],true))return;
        self::require(preg_match('/^(?:0|[1-9][0-9]*)$/D',$token)===1 && strlen($token)<=16
            && (strlen($token)<16 || strcmp($token,'9007199254740991')<=0));
    }
    public static function parse(string $raw): array|\WP_Error
    {
        try{
            self::require(strlen($raw)>0 && strlen($raw)<=32768 && mb_check_encoding($raw,'UTF-8') && !str_starts_with($raw,"\xef\xbb\xbf"));
            $object=json_decode($raw,false,128,JSON_THROW_ON_ERROR|JSON_BIGINT_AS_STRING);self::require($object instanceof \stdClass);
            $at=0;$nodes=0;self::walk($raw,$at,0,$nodes);self::space($raw,$at);self::require($at===strlen($raw));
            return self::validate((array)$object);
        }catch(\Throwable $ignored){return self::invalid();}
    }
}
