<?php
declare(strict_types=1);
namespace Weact;

/** Exact name-only input. Native actor, owner and grants never come from JSON. */
final class DomainAnimalMutationInput
{
    private static function invalid(): \WP_Error
    {
        return new \WP_Error('INVALID_REQUEST','요청 형식을 확인해 주세요.',['status'=>400]);
    }
    public static function parse(string $raw): array|\WP_Error
    {
        if(strlen($raw)>4096 || !mb_check_encoding($raw,'UTF-8'))return self::invalid();
        try{
            $object=json_decode($raw,false,4,JSON_THROW_ON_ERROR|JSON_BIGINT_AS_STRING);
            if(!$object instanceof \stdClass)return self::invalid();
            // Match complete JSON string tokens. Decode names before comparison so
            // escaped aliases (e.g. "\u006eame") cannot overwrite a prior field.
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
        if($keys!==['mutationId','name','version'])return self::invalid();
        $version=$input['version'];$name=$input['name'];$mutation=$input['mutationId'];
        if(!is_int($version) || $version<1 || $version>9007199254740990
            || !is_string($name) || !mb_check_encoding($name,'UTF-8') || preg_match('/[\x00-\x1f\x7f]/',$name)
            || !is_string($mutation) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$mutation))return self::invalid();
        $name=trim($name,' ');
        if($name==='' || mb_strlen($name,'UTF-8')>120 || strlen($name)>480)return self::invalid();
        return ['version'=>$version,'name'=>$name,'mutationId'=>$mutation];
    }
}
