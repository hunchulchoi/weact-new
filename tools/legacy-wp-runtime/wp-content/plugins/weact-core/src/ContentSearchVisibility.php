<?php
declare(strict_types=1);
namespace Weact;

/** Independent domain-source visibility only. A wp:* projection is not authority. */
final class ContentSearchVisibility
{
    // Existing persisted authors: seed-contents.php and migration/apply-news.php.
    public const AUTHORS=['synthetic-content-seed','weact-public-import-2026-10-09'];
    public const KINDS=['story','notice','report'];
    public static function timestamp($value): ?string
    {
        if($value===null)return null;
        if(!is_string($value)||!preg_match('/^([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.([0-9]{1,6}))?$/D',$value,$parts)
            ||substr($value,0,4)==='0000')throw new \RuntimeException('Search source unavailable');
        $parsed=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$parts[1],new \DateTimeZone('UTC'));
        if(!$parsed||$parsed->format('Y-m-d H:i:s')!==$parts[1])throw new \RuntimeException('Search source unavailable');
        return $parsed->format('Y-m-d\TH:i:s').(isset($parts[2])?'.'.str_pad($parts[2],6,'0'):'').'Z';
    }
    public static function allows(array $row,\DateTimeImmutable $now): bool
    {
        if(($row['publication_status']??null)!=='published'||($row['deleted_at']??null)!==null
            ||!in_array($row['kind']??null,self::KINDS,true)
            ||!(array_key_exists('author_ref',$row)&&($row['author_ref']===null||in_array($row['author_ref'],self::AUTHORS,true))))return false;
        $publication=self::timestamp($row['source_published_at']??null);
        $created=self::timestamp($row['created_at']??null);
        if($created===null)throw new \RuntimeException('Search source unavailable');
        if(new \DateTimeImmutable($publication??$created)>$now)return false;
        $count=$row['source_count']??null;
        if(!in_array($count,[0,1,'0','1'],true))throw new \RuntimeException('Search source unavailable');
        if((int)$count===1 && (($row['source_mapping_status']??null)!=='mapped'||($row['source_system']??null)!=='weact_public'
            ||($row['source_entity_kind']??null)!=='content'||($row['source_animal_id']??null)!==null))return false;
        return true;
    }
}
