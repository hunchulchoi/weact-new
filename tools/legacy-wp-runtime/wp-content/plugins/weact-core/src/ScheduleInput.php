<?php
declare(strict_types=1);
namespace Weact;

/** Plain event copy and optional links. No claimed actor, run or public-site writes. */
final class ScheduleInput
{
    private static function invalid(): \WP_Error {return new \WP_Error('INVALID_REQUEST','요청 형식을 확인해 주세요.',['status'=>400]);}
    public static function uuid(mixed $value): bool {return PopupInput::uuid($value);}
    public static function date(mixed $value): bool {return PopupInput::date($value);}
    public static function url(mixed $value): bool {return PopupInput::url($value);}
    private static function text(mixed $value,int $scalars,int $bytes,bool $multiline=false): ?string {
        if(!is_string($value) || !mb_check_encoding($value,'UTF-8'))return null;
        if($multiline){$value=str_replace(["\r\n","\r"],"\n",$value);if(preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$value))return null;}
        elseif(preg_match('/[\x00-\x1f\x7f]/',$value))return null;
        else$value=trim($value,' ');
        return$value!=='' && mb_strlen($value,'UTF-8')<=$scalars && strlen($value)<=$bytes?$value:null;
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
        $keys=array_keys($input);sort($keys);if($keys!==['description','detailsUrl','endsAt','id','location','mutationId','publication','startsAt','title','version'])return self::invalid();
        if(!self::uuid($input['mutationId']) || !(($input['id']===null && $input['version']===null) || (self::uuid($input['id']) && is_int($input['version']) && $input['version']>=1 && $input['version']<=9007199254740990)))return self::invalid();
        $title=self::text($input['title'],120,480);$description=self::text($input['description'],4000,16000,true);if($title===null || $description===null || !in_array($input['publication'],['draft','enabled','stopped'],true))return self::invalid();
        $start=$input['startsAt'];$end=$input['endsAt'];if(!($start===null && $end===null)){
            if(!self::date($start) || !self::date($end) || strcmp($end,$start)<=0)return self::invalid();
        }elseif($input['publication']==='enabled')return self::invalid();
        $location=$input['location'];if($location!==null){$location=self::text($location,160,640);if($location===null)return self::invalid();}
        $url=$input['detailsUrl'];if($url!==null && !self::url($url))return self::invalid();
        return ['id'=>$input['id'],'version'=>$input['version'],'mutationId'=>$input['mutationId'],'title'=>$title,'description'=>$description,'startsAt'=>$start,'endsAt'=>$end,'location'=>$location,'detailsUrl'=>$url,'publication'=>$input['publication']];
    }
    public static function record(mixed $value): bool {
        if(!is_array($value) || array_keys($value)!==['id','version','title','description','startsAt','endsAt','location','detailsUrl','publication','updatedAt'] || !is_int($value['version']) || $value['version']<1 || $value['version']>9007199254740991 || !self::date($value['updatedAt']))return false;
        $input=$value;unset($input['updatedAt']);$input['mutationId']=$value['id'];$input['version']=min($input['version'],9007199254740990);$validated=self::validate($input);
        if($validated instanceof \WP_Error)return false;unset($validated['mutationId']);$validated['version']=$value['version'];return$validated===array_diff_key($value,['updatedAt'=>true]);
    }
}
