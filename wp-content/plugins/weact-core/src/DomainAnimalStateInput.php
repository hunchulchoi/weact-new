<?php
declare(strict_types=1);
namespace Weact;

/** Exact state grammar. Actor, owner and permission always come from native authority. */
final class DomainAnimalStateInput
{
    private const VALUES=[
        'protection'=>['in_care','deceased'],
        'adoption'=>['available','adopted'],
        'application'=>['open','under_review','closed'],
        'publication'=>['draft','published','hidden','archived'],
    ];
    private static function invalid(): \WP_Error
    {
        return new \WP_Error('INVALID_REQUEST','요청 형식을 확인해 주세요.',['status'=>400]);
    }
    public static function parse(string $raw): array|\WP_Error
    {
        // 500 escaped astral scalars fit too; bytes stay bounded before decoding.
        if(strlen($raw)>8192 || !mb_check_encoding($raw,'UTF-8'))return self::invalid();
        try{
            $object=json_decode($raw,false,4,JSON_THROW_ON_ERROR|JSON_BIGINT_AS_STRING);
            if(!$object instanceof \stdClass)return self::invalid();
            preg_match_all('/"(?:[^"\\\\]|\\\\.)*"/s',$raw,$matches,PREG_OFFSET_CAPTURE);
            $seen=[];
            foreach($matches[0]as[$token,$offset]){
                if(!preg_match('/\A[ \t\r\n]*:/',substr($raw,$offset+strlen($token))))continue;
                $key=json_decode($token,false,2,JSON_THROW_ON_ERROR);
                if(isset($seen[$key]))return self::invalid();
                $seen[$key]=true;
            }
            return self::validate((array)$object);
        }catch(\JsonException $error){return self::invalid();}
    }
    public static function validate(array $input): array|\WP_Error
    {
        $keys=array_keys($input);sort($keys);
        if($keys!==['axis','mutationId','reason','value','version'])return self::invalid();
        ['version'=>$version,'axis'=>$axis,'value'=>$value,'reason'=>$reason,'mutationId'=>$mutation]=$input;
        if(!is_int($version) || $version<1 || $version>9007199254740990
            || !is_string($axis) || !isset(self::VALUES[$axis])
            || !is_string($value) || !in_array($value,self::VALUES[$axis],true)
            || !is_string($reason) || !mb_check_encoding($reason,'UTF-8')
            || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$reason)
            || mb_strlen($reason,'UTF-8')>500 || strlen($reason)>2000
            || !is_string($mutation) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$mutation))return self::invalid();
        $reason=trim($reason," \t\r\n");
        if($reason==='')return self::invalid();
        return ['version'=>$version,'axis'=>$axis,'value'=>$value,'reason'=>$reason,'mutationId'=>$mutation];
    }
}
