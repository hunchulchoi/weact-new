<?php
declare(strict_types=1);
namespace Weact;

/** Synthetic input inspection only. No DB, storage, URL fetch, or mutations. */
final class MigrationManifest
{
    public const MAX_BYTES=1048576;
    public const REQUIRED=['public_id','slug','name','species_code','sex','protection_status',
        'adoption_status','application_status','publication_status','is_hall_of_fame'];
    public const FIELDS=['public_id','slug','name','species_code','sex','neuter_status','breed_label','size_label',
        'birth_date','birth_precision','age_observed_months','age_observed_on','weight_kg','weight_measured_on',
        'health_text','personality_text','care_notes','rescue_background','rescue_date','rescue_location','rescue_project',
        'protection_status','adoption_status','application_status','publication_status','is_hall_of_fame',
        'adoption_application_url','foster_application_url'];

    public static function inspect(string $json,\DateTimeImmutable $now):array
    {
        if(strlen($json)>self::MAX_BYTES)throw new \DomainException('Migration manifest exceeds limit');
        try{$pack=json_decode($json,false,64,JSON_THROW_ON_ERROR);}
        catch(\JsonException $e){throw new \DomainException('Invalid migration JSON');}
        if(!$pack instanceof \stdClass || array_diff(array_keys((array)$pack),['fixture_origin','manifest_version','records'])
            || ($pack->fixture_origin??null)!=='synthetic' || ($pack->manifest_version??null)!=='1.0'
            || !is_array($pack->records??null) || count($pack->records)<1 || count($pack->records)>1000){
            throw new \DomainException('Invalid synthetic migration envelope');
        }
        $items=[];$identities=['source_key'=>[],'public_id'=>[],'slug'=>[]];
        foreach($pack->records as $index=>$record){
            $item=self::item($record,$index,$now);$items[]=$item;
            if($record instanceof \stdClass){
                foreach($identities as $field=>$groups){
                    $value=$field==='source_key'?($record->source_key??null):($record->mapped->$field??null);
                    if(is_string($value) && $value!=='')$identities[$field][$value][]=$index;
                }
            }
        }
        foreach($identities as $field=>$groups)foreach($groups as $indexes){
            if(count($indexes)<2)continue;
            foreach($indexes as $index){$items[$index]['state']='rejected';$items[$index]['issues'][]='duplicate_'.$field;$items[$index]['projection']=null;}
        }
        return ['manifest_sha256'=>hash('sha256',$json),'counts'=>self::counts($items),'items'=>$items];
    }

    public static function counts(array $items):array
    {
        $counts=['total'=>count($items),'ready'=>0,'needs_review'=>0,'rejected'=>0];
        foreach($items as $item)$counts[$item['state']]++;
        return $counts;
    }

    private static function item($record,int $index,\DateTimeImmutable $now):array
    {
        $item=['index'=>$index,'source_key'=>null,'public_id'=>null,'state'=>'rejected','issues'=>[],'projection'=>null];
        if(!$record instanceof \stdClass){$item['issues'][]='invalid_record';return $item;}
        $item['source_key']=is_string($record->source_key??null)?$record->source_key:null;
        $item['public_id']=is_string($record->mapped->public_id??null)?$record->mapped->public_id:null;
        if(array_diff(array_keys((array)$record),['source_system','source_key','source_url','entity_kind','mapped','media'])
            || ($record->source_system??null)!=='synthetic_fixture'
            || !is_string($record->source_key??null) || trim($record->source_key)==='' || $record->source_key!==trim($record->source_key) || mb_strlen($record->source_key)>191
            || preg_match('/[\x00-\x1f\x7f]/',$record->source_key)
            || !self::sourceUrl($record->source_url??null)
            || !in_array($record->entity_kind??null,['animal','content','page'],true)
            || !($record->mapped??null) instanceof \stdClass
            || (property_exists($record,'media') && !is_array($record->media))){
            $item['issues'][]='invalid_record_envelope';return $item;
        }
        if($record->entity_kind!=='animal'){$item['state']='needs_review';$item['issues'][]='entity_kind_not_implemented';return $item;}
        $mapped=(array)$record->mapped;
        if(array_diff(array_keys($mapped),self::FIELDS)){$item['issues'][]='unsupported_mapped_field';return $item;}
        $missing=array_diff(self::REQUIRED,array_keys($mapped));
        if($missing){$item['state']='needs_review';foreach($missing as $field)$item['issues'][]='missing_'.$field;return $item;}
        if(!is_string($mapped['public_id']) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D',$mapped['public_id'])
            || !is_string($mapped['slug']) || strlen($mapped['slug'])>191 || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D',$mapped['slug'])){
            $item['issues'][]='invalid_target_identity';return $item;
        }
        try{$projection=Animal::normalize($mapped,$now);}
        catch(\DomainException $e){$item['issues'][]='invalid_animal_fields';return $item;}
        if(!empty($record->media)){$item['state']='needs_review';$item['issues'][]='media_not_implemented';return $item;}
        $item['state']='ready';$item['projection']=$projection;return $item;
    }

    private static function sourceUrl($url):bool
    {
        if(!is_string($url) || strlen($url)>2048 || !filter_var($url,FILTER_VALIDATE_URL))return false;
        $parts=parse_url($url);
        return ($parts['scheme']??'')==='https' && ($parts['host']??'')==='example.org'
            && str_starts_with($parts['path']??'','/synthetic/')
            && !array_intersect(['query','fragment','user','pass','port'],array_keys($parts));
    }
}
