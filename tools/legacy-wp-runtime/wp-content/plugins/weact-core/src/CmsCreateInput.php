<?php
declare(strict_types=1);
namespace Weact;

/** New owner allocation accepts no client-supplied content, identity or lifecycle state. */
final class CmsCreateInput
{
    public const RESOURCES=['stories.rescue'=>'rescue','stories.animal_updates'=>'animal_updates','stories.press'=>'press','stories.notice'=>'notice','stories.report'=>'report'];
    public static function validate(array $input): array|\WP_Error
    {
        $invalid=static fn()=>new \WP_Error('INVALID_REQUEST','요청 형식을 확인해 주세요.',['status'=>400]);
        $keys=array_keys($input);sort($keys);
        if($keys!==['category','mutationId','resource','title'])return$invalid();
        $resource=$input['resource'];$title=$input['title'];$uuid=$input['mutationId'];
        if(!is_string($resource) || !isset(self::RESOURCES[$resource]) || $input['category']!==self::RESOURCES[$resource]
            || !is_string($title) || !mb_check_encoding($title,'UTF-8')
            || preg_match('/[\x00-\x1f\x7f<>]|\[(?:\/?[a-z][\w-]*)(?:\s|\])/i',$title)
            || !is_string($uuid) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid))return$invalid();
        // ECMAScript String.trim; ASCII control input was rejected before trimming.
        $space='\x{0020}\x{00a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}';
        $title=preg_replace('/^['.$space.']+|['.$space.']+$/u','',$title);
        if($title==='' || mb_strlen($title,'UTF-8')>300 || strlen($title)>1200)return$invalid();
        return ['resource'=>$resource,'title'=>$title,'category'=>$input['category'],'mutationId'=>$uuid];
    }
}
