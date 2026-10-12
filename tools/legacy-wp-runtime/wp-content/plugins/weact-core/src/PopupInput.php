<?php
declare(strict_types=1);
namespace Weact;

/** Plain copy and links only. No claimed actor, fixture run or storage descriptors. */
final class PopupInput
{
    private static function invalid(): \WP_Error {return new \WP_Error('INVALID_REQUEST','요청 형식을 확인해 주세요.',['status'=>400]);}
    public static function uuid(mixed $value): bool {return is_string($value) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$value)===1;}
    public static function date(mixed $value): bool {
        if(!is_string($value) || !preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/D',$value) || substr($value,0,4)==='0000')return false;
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z',$value,new \DateTimeZone('UTC'));return$date && $date->format('Y-m-d\TH:i:s\Z')===$value;
    }
    private static function text(mixed $value,int $scalars,int $bytes,bool $multiline=false): ?string {
        if(!is_string($value) || !mb_check_encoding($value,'UTF-8'))return null;
        if($multiline){$value=str_replace(["\r\n","\r"],"\n",$value);if(preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$value))return null;}
        elseif(preg_match('/[\x00-\x1f\x7f]/',$value))return null;
        else $value=trim($value,' ');
        return$value!=='' && mb_strlen($value,'UTF-8')<=$scalars && strlen($value)<=$bytes?$value:null;
    }
    public static function url(mixed $value): bool {
        if(!is_string($value) || strlen($value)>2000 || $value==='' || preg_match('/[^\x21-\x7e]|[\\\\]/',$value) || preg_match('/%(?![a-f0-9]{2})|%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i',$value))return false;
        if(str_starts_with($value,'/') && !str_starts_with($value,'//'))$parts=parse_url($value);
        else{
            $parts=parse_url($value);if(!is_array($parts) || strtolower($parts['scheme']??'')!=='https' || isset($parts['user']) || isset($parts['pass']) || !isset($parts['host']) || (isset($parts['port']) && ($parts['port']<1 || $parts['port']>65535)))return false;
            $host=$parts['host'];if(!filter_var($host,FILTER_VALIDATE_IP) && !filter_var(trim($host,'[]'),FILTER_VALIDATE_IP,FILTER_FLAG_IPV6) && !preg_match('/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.?$/iD',$host))return false;
        }
        if(!is_array($parts) || isset($parts['host']) && str_starts_with($value,'/'))return false;
        return true;
    }
    public static function parse(string $raw): array|\WP_Error {
        if(strlen($raw)>32768 || !mb_check_encoding($raw,'UTF-8'))return self::invalid();
        try{$object=json_decode($raw,false,4,JSON_THROW_ON_ERROR|JSON_BIGINT_AS_STRING);if(!$object instanceof \stdClass)return self::invalid();
            preg_match_all('/"(?:[^"\\\\]|\\\\.)*"/s',$raw,$matches,PREG_OFFSET_CAPTURE);$seen=[];
            foreach($matches[0]as[$token,$offset]){if(!preg_match('/\A[ \t\r\n]*:/',substr($raw,$offset+strlen($token))))continue;$key=json_decode($token,false,2,JSON_THROW_ON_ERROR);if(isset($seen[$key]))return self::invalid();$seen[$key]=true;}
            return self::validate((array)$object);
        }catch(\Throwable $error){return self::invalid();}
    }
    public static function validate(array $input): array|\WP_Error {
        $keys=array_keys($input);sort($keys);if($keys!==['buttonLabel','buttonUrl','endsAt','id','message','mutationId','publication','startsAt','title','version'])return self::invalid();
        if(!self::uuid($input['mutationId']) || !(($input['id']===null && $input['version']===null) || (self::uuid($input['id']) && is_int($input['version']) && $input['version']>=1 && $input['version']<=9007199254740990)))return self::invalid();
        $title=self::text($input['title'],120,480);$message=self::text($input['message'],4000,16000,true);if($title===null || $message===null || !in_array($input['publication'],['draft','enabled','stopped'],true))return self::invalid();
        $start=$input['startsAt'];$end=$input['endsAt'];if(!($start===null && $end===null)){
            if(!self::date($start) || !self::date($end))return self::invalid();$difference=strtotime($end)-strtotime($start);if($difference<=0 || $difference>366*86400)return self::invalid();
        }elseif($input['publication']==='enabled')return self::invalid();
        $label=$input['buttonLabel'];$url=$input['buttonUrl'];if(!($label===null && $url===null)){$label=self::text($label,40,160);if($label===null || !self::url($url))return self::invalid();}
        return ['id'=>$input['id'],'version'=>$input['version'],'mutationId'=>$input['mutationId'],'title'=>$title,'message'=>$message,'startsAt'=>$start,'endsAt'=>$end,'buttonLabel'=>$label,'buttonUrl'=>$url,'publication'=>$input['publication']];
    }
    public static function record(mixed $value): bool {
        if(!is_array($value) || array_keys($value)!==['id','version','title','message','startsAt','endsAt','buttonLabel','buttonUrl','publication','updatedAt'] || !is_int($value['version']) || $value['version']<1 || $value['version']>9007199254740991 || !self::date($value['updatedAt']))return false;
        $input=$value;unset($input['updatedAt']);$input['mutationId']=$value['id'];$input['version']=min($input['version'],9007199254740990);$validated=self::validate($input);
        if($validated instanceof \WP_Error)return false;unset($validated['mutationId']);$validated['version']=$value['version'];return$validated===array_diff_key($value,['updatedAt'=>true]);
    }
}
