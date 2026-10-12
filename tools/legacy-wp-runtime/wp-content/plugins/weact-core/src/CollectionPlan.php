<?php
declare(strict_types=1);
namespace Weact;

/** Bounded adapter for the explicitly requested public-site staging import. */
final class CollectionPlan
{
    public static function validate(array $document): array
    {
        $records=$document['records']??null;
        if(!is_array($records) || !array_is_list($records) || count($records)<1 || count($records)>1000)throw new \DomainException('Invalid collection records');
        $seen=[];$uuids=[];$slugs=[];$result=[];
        foreach($records as$record){
            if(!is_array($record))throw new \DomainException('Invalid collection record');
            $key=$record['source_key']??null;$raw=$record['observation']??null;$a=$record['animal']??null;
            if(!is_string($key) || !preg_match('/^board:(11|20|21|13):([1-9][0-9]*)$/D',$key,$match) || isset($seen[$key]))throw new \DomainException('Duplicate or unsupported source identity');
            if(!is_array($raw) || ($raw['source_system']??null)!=='weact_public' || ($raw['source_key']??null)!==$key || ($raw['status']??null)!=='ok' || ($raw['page_kind']??null)!=='animal')throw new \DomainException('Observation identity mismatch');
            $url=$raw['source_url']??'';$parts=is_string($url)?parse_url($url):false;
            if(!$parts || ($parts['scheme']??'')!=='https' || ($parts['host']??'')!=='weactkorea.org' || (isset($parts['user']) || isset($parts['pass'])) || isset($parts['port']) || isset($parts['fragment']))throw new \DomainException('Untrusted source URL');
            parse_str($parts['query']??'',$query);
            if(($query['com_board_id']??null)!==$match[1] || ($query['com_board_idx']??null)!==$match[2] || ($query['com_board_basic']??null)!=='read_form')throw new \DomainException('Source URL identity mismatch');
            $observed=$raw['fetched_at']??null;
            if(!is_string($observed) || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/D',$observed))throw new \DomainException('Explicit observation time required');
            $time=new \DateTimeImmutable($observed);
            if($time>new \DateTimeImmutable('+5 minutes'))throw new \DomainException('Future observation');
            if(!is_array($a) || !is_array($record['mapping_notes']??null))throw new \DomainException('Mapping and notes required');
            $allowed=array_keys(Animal::normalize(['name'=>'valid','species_code'=>'dog'],new \DateTimeImmutable()));
            $allowed=array_diff($allowed,['version','deleted_at','protection_changed_at','adoption_changed_at','application_changed_at','publication_changed_at']);
            if(array_diff(array_keys($a),$allowed))throw new \DomainException('Unsupported mapped field');
            if(!preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$a['public_id']??'') || !preg_match('/^[a-z0-9][a-z0-9-]{0,190}$/D',$a['slug']??'') || isset($uuids[$a['public_id']]) || isset($slugs[$a['slug']]))throw new \DomainException('Duplicate or invalid public identity');
            $a=Animal::normalize($a,new \DateTimeImmutable());
            $board=$match[1];
            if($a['publication_status']!=='published' || $a['protection_status']!=='in_care' || $a['is_hall_of_fame']!==($board==='21') || $a['adoption_status']!==($board==='13'?'adopted':'available') || ($board!=='11' && $a['application_status']!=='closed') || ($board==='11' && !in_array($a['application_status'],['open','closed'],true)) || ($a['application_status']==='open' && !$a['adoption_application_url']))throw new \DomainException('Board state mapping mismatch');
            $photos=$record['gallery_urls']??null;
            if(!is_array($photos) || !array_is_list($photos) || count($photos)>40 || count(array_unique($photos))!==count($photos))throw new \DomainException('Invalid collection gallery');
            foreach($photos as$photo)self::photoUrl($photo);
            $record['animal']=array_intersect_key($a,array_flip($allowed));
            $record['observed_at']=$time->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
            $seen[$key]=true;$uuids[$a['public_id']]=true;$slugs[$a['slug']]=true;$result[]=$record;
        }
        return $result;
    }
    public static function photoUrl($url): void
    {
        if(!is_string($url))throw new \DomainException('Invalid photo URL');
        $p=parse_url($url);$path=rawurldecode($p['path']??'');
        if(!$p || ($p['scheme']??'')!=='https' || ($p['host']??'')!=='weactkorea.org' || isset($p['user']) || isset($p['pass']) || isset($p['port']) || isset($p['query']) || isset($p['fragment']) || !preg_match('#^/base/img/adopt/[^/\\\\\x00-\x1f]+\.(?:jpg|jpeg|png|webp)$#iuD',$path) || str_contains($path,'..') || str_contains($path,'%'))throw new \DomainException('Untrusted photo URL');
    }
    /** Every observed URL must have a verified download or an explicit source 404. */
    public static function mediaEntries(array $record,array $entry): array
    {
        if(($entry['source_key']??null)!==$record['source_key'] || ($entry['public_id']??null)!==$record['animal']['public_id'])throw new \DomainException('Photo source identity mismatch');
        $photos=$entry['photos']??null;$errors=$entry['errors']??null;
        if(!is_array($photos) || !array_is_list($photos) || !is_array($errors) || !array_is_list($errors))throw new \DomainException('Invalid photo results');
        $byUrl=[];$missing=[];
        foreach($photos as$photo){
            self::photoUrl($photo['url']??null);
            if(isset($byUrl[$photo['url']]) || !in_array($photo['url'],$record['gallery_urls'],true) || !preg_match('/^[a-f0-9]{64}$/D',$photo['sha256']??'') || !in_array($photo['mime']??null,['image/jpeg','image/png','image/webp'],true) || !is_int($photo['bytes']??null) || $photo['bytes']<1 || $photo['bytes']>20971520)throw new \DomainException('Invalid verified photo');
            $byUrl[$photo['url']]=$photo;
        }
        foreach($errors as$error){
            self::photoUrl($error['url']??null);
            if(($error['error']??null)!=='HTTP Error 404: Not Found' || isset($byUrl[$error['url']]) || isset($missing[$error['url']]) || !in_array($error['url'],$record['gallery_urls'],true))throw new \DomainException('Photo download not completed');
            $missing[$error['url']]=$error;
        }
        $ordered=[];$unavailable=[];
        foreach($record['gallery_urls']as$url){
            if(isset($byUrl[$url]))$ordered[]=$byUrl[$url];
            elseif(isset($missing[$url]))$unavailable[]=$missing[$url];
            else throw new \DomainException('Observed gallery incomplete');
        }
        if(array_column($ordered,'url')!==array_column($photos,'url'))throw new \DomainException('Photo order changed');
        return ['photos'=>$ordered,'unavailable'=>$unavailable];
    }
    public static function draft(array $animal): array
    {
        return array_replace($animal,['protection_status'=>'in_care','adoption_status'=>'available','application_status'=>'closed','publication_status'=>'draft']);
    }
    public static function fingerprint(array $animal): string
    {
        ksort($animal,SORT_STRING);
        return hash('sha256',json_encode($animal,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_PRESERVE_ZERO_FRACTION));
    }
    public static function matches(array $current,array $projection): bool
    {
        $normalized=Animal::normalize($current,new \DateTimeImmutable());
        $expected=Animal::normalize($projection,new \DateTimeImmutable());
        foreach(array_keys($projection)as$key)if(($normalized[$key]??null)!==($expected[$key]??null))return false;
        return true;
    }
}
