<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/Contents.php';
require_once __DIR__.'/CmsCategory.php';
require_once __DIR__.'/ContentSearchVisibility.php';

/** WP-runtime-free, SELECT-only native-owned search projection. Reader is a
 * trusted SQL/named-binding port, not a caller-supplied SQL execution endpoint.
 * No WP CAS version, index write or later publication authority is supplied. */
final class NativeContentsSearchSource
{
    private string $prefix;
    private \Closure $reader;
    private const KEYS=['id','public_id','projection_version','kind','publication_status','deleted_at','author_ref','source_published_at','created_at','updated_at','category_code','domain_title_sha','domain_summary_sha','domain_body_sha','native_id','native_type','native_status','native_password','native_author','native_date','native_modified','native_slug','native_title','native_excerpt','native_body','identity_count','owner_count','metadata_count','metadata_bytes','metadata_largest','metadata_json','row_oversized','batch_oversized'];
    private static function fail(string $message='Search source unavailable'): never {throw new \RuntimeException($message);}
    public function __construct(string $wordpressTablePrefix,callable $reader) {
        if(!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,39}_$/D',$wordpressTablePrefix))throw new \DomainException('Unsafe native table prefix');
        $this->prefix=$wordpressTablePrefix;$this->reader=\Closure::fromCallable($reader);
    }
    private static function integer($value,bool $zero=false): int {
        if((!is_int($value)&&!is_string($value))||!preg_match($zero?'/^(?:0|[1-9][0-9]*)$/D':'/^[1-9][0-9]*$/D',(string)$value)
            ||strlen((string)$value)>16||strlen((string)$value)===16&&strcmp((string)$value,'9007199254740991')>0)self::fail();return(int)$value;
    }
    private function read(string $sql,array $params,int $limit): array {
        try{$rows=($this->reader)($sql,$params);}catch(\Throwable $error){self::fail();}
        if(!is_array($rows)||!array_is_list($rows)||count($rows)>$limit)self::fail();$bytes=0;$out=[];
        foreach($rows as$row){
            if(!is_array($row)||count($row)!==count(self::KEYS)||array_diff(self::KEYS,array_keys($row)))self::fail();$ordered=[];
            foreach(self::KEYS as$key){$value=$row[$key];if(!is_string($value)&&!is_int($value)&&$value!==null)self::fail();$ordered[$key]=$value;}
            try{$bytes+=strlen(json_encode($ordered,JSON_THROW_ON_ERROR));}catch(\Throwable $error){self::fail();}
            if($bytes>8388608||!in_array($row['row_oversized'],[0,'0'],true)||!in_array($row['batch_oversized'],[0,'0'],true))self::fail();$out[]=$ordered;
        }return$out;
    }
    /** Bounded candidate window is selected first. The outer CASE refuses text
     * transfer for the entire batch before any body or metadata JSON is emitted.
     * Metadata byte/count maxima are measured before JSON aggregation. */
    private function sql(string $selection): string {
        $p=$this->prefix;$c=$p.'weact_contents';$posts=$p.'posts';$meta=$p.'postmeta';$categories=$p.'weact_content_categories';
        $inner="SELECT STRAIGHT_JOIN c.id,c.public_id,c.version projection_version,c.kind,c.publication_status,c.deleted_at,c.author_ref,c.source_published_at,c.created_at,c.updated_at,category.code category_code,"
            ."CASE WHEN OCTET_LENGTH(COALESCE(c.title,''))<=1200 THEN SHA2(CONCAT(IF(c.title IS NULL,'N','S'),COALESCE(c.title,'')),256) ELSE NULL END domain_title_sha,CASE WHEN OCTET_LENGTH(COALESCE(c.summary,''))<=65536 THEN SHA2(CONCAT(IF(c.summary IS NULL,'N','S'),COALESCE(c.summary,'')),256) ELSE NULL END domain_summary_sha,CASE WHEN OCTET_LENGTH(COALESCE(c.body_html,''))<=1048576 THEN SHA2(CONCAT(IF(c.body_html IS NULL,'N','S'),COALESCE(c.body_html,'')),256) ELSE NULL END domain_body_sha,"
            ."p.ID native_id,p.post_type native_type,p.post_status native_status,p.post_password native_password,p.post_author native_author,p.post_date_gmt native_date,p.post_modified_gmt native_modified,p.post_name native_slug,p.post_title native_title,p.post_excerpt native_excerpt,p.post_content native_body,"
            ."(SELECT COUNT(*) FROM $meta identity_count WHERE identity_count.post_id=p.ID AND identity_count.meta_key='_weact_public_id' AND BINARY identity_count.meta_key='_weact_public_id') identity_count,"
            ."(SELECT COUNT(*) FROM $posts owner_post JOIN $meta owner_identity ON owner_identity.post_id=owner_post.ID WHERE owner_identity.meta_key='_weact_public_id' AND BINARY owner_identity.meta_key='_weact_public_id' AND BINARY owner_identity.meta_value=c.public_id) owner_count,"
            ."(SELECT COUNT(*) FROM $meta stats WHERE stats.post_id=p.ID) metadata_count,"
            ."(SELECT COALESCE(SUM(OCTET_LENGTH(stats.meta_key)+OCTET_LENGTH(stats.meta_value)),0) FROM $meta stats WHERE stats.post_id=p.ID) metadata_bytes,"
            ."(SELECT COALESCE(MAX(OCTET_LENGTH(stats.meta_value)),0) FROM $meta stats WHERE stats.post_id=p.ID) metadata_largest,"
            ."(OCTET_LENGTH(COALESCE(p.post_title,''))>1200 OR OCTET_LENGTH(COALESCE(p.post_excerpt,''))>65536 OR OCTET_LENGTH(COALESCE(p.post_content,''))>1048576 OR OCTET_LENGTH(COALESCE(c.title,''))>1200 OR OCTET_LENGTH(COALESCE(c.summary,''))>65536 OR OCTET_LENGTH(COALESCE(c.body_html,''))>1048576) text_oversized,"
            ."6*(OCTET_LENGTH(COALESCE(p.post_title,''))+OCTET_LENGTH(COALESCE(p.post_excerpt,''))+OCTET_LENGTH(COALESCE(p.post_content,''))) text_budget "
            ."FROM $c c JOIN $meta identity ON identity.meta_key='_weact_public_id' AND BINARY identity.meta_key='_weact_public_id' AND BINARY identity.meta_value=c.public_id JOIN $posts p ON p.ID=identity.post_id LEFT JOIN $categories category ON category.id=c.category_id "
            ."WHERE c.publication_status=:published AND c.deleted_at IS NULL AND c.kind IN (:story,:notice,:report) AND BINARY c.author_ref=CONCAT(:wpPrefix,p.post_author) AND COALESCE(c.source_published_at,c.created_at)<=:domainAsOf "
            ."AND p.post_type=:nativeType AND p.post_status=:nativeStatus AND p.post_password=:emptyPassword AND p.post_date_gmt>'0000-00-00 00:00:00' AND p.post_date_gmt<=:nativeAsOf AND $selection ORDER BY c.id ASC LIMIT :limit";
        $window="SUM(s.text_budget+12*s.metadata_bytes+128*s.metadata_count+4096) OVER ()";
        $safe="s.text_oversized=0 AND s.metadata_count<=1000 AND s.metadata_bytes<=262144 AND s.metadata_largest<=262144 AND $window<=8388608";
        $columns=[];
        foreach(self::KEYS as$key){
            if($key==='metadata_json')$columns[]="CASE WHEN $safe THEN (SELECT JSON_ARRAYAGG(JSON_OBJECT('id',CAST(m.meta_id AS CHAR),'key',m.meta_key,'value',m.meta_value) ORDER BY m.meta_id) FROM $meta m WHERE m.post_id=s.native_id) ELSE NULL END metadata_json";
            elseif($key==='row_oversized')$columns[]="NOT (s.text_oversized=0 AND s.metadata_count<=1000 AND s.metadata_bytes<=262144 AND s.metadata_largest<=262144) row_oversized";
            elseif($key==='batch_oversized')$columns[]="$window>8388608 batch_oversized";
            elseif(in_array($key,['native_title','native_excerpt','native_body'],true))$columns[]="CASE WHEN $safe THEN s.$key ELSE NULL END $key";
            else$columns[]='s.'.$key;
        }
        return'SELECT '.implode(',',$columns).' FROM ('.$inner.') s ORDER BY s.id ASC';
    }
    private static function metadata(array $row): array {
        $count=self::integer($row['metadata_count'],true);$bytes=self::integer($row['metadata_bytes'],true);$largest=self::integer($row['metadata_largest'],true);
        if($count>1000||$bytes>262144||$largest>262144||!is_string($row['metadata_json'])||strlen($row['metadata_json'])>4194304)self::fail();
        try{$items=json_decode($row['metadata_json'],true,32,JSON_THROW_ON_ERROR);}catch(\Throwable$error){self::fail();}
        if(!is_array($items)||!array_is_list($items)||count($items)!==$count)self::fail();$sum=0;$max=0;$last=0;$map=[];
        foreach($items as$item){if(!is_array($item)||count($item)!==3||array_diff(['id','key','value'],array_keys($item)))self::fail();$id=self::integer($item['id']);if($id<=$last)self::fail();$last=$id;
            if(!is_string($item['key'])||!is_string($item['value'])||strlen($item['key'])>1020||!mb_check_encoding($item['key'].$item['value'],'UTF-8'))self::fail();
            $sum+=strlen($item['key'])+strlen($item['value']);$max=max($max,strlen($item['value']));$map[$item['key']][]=$item['value'];
        }if($sum!==$bytes||$max!==$largest)self::fail();return$map;
    }
    private static function value(array $map,string $key): string {
        $values=$map[$key]??[];if(count($values)>1)self::fail();return$values[0]??'';
    }
    private static function date($value,bool $required=false): ?string {
        $date=ContentSearchVisibility::timestamp($value);if($required&&$date===null)self::fail();return$date;
    }
    private static function visible(array $row,array $map,\DateTimeImmutable $asOf): bool {
        if($row['publication_status']!=='published'||$row['deleted_at']!==null||!in_array($row['kind'],ContentSearchVisibility::KINDS,true)
            ||$row['native_type']!=='weact_story'||$row['native_status']!=='publish'||$row['native_password']!==''||$row['author_ref']!=='wp:'.self::integer($row['native_author']))return false;
        $created=self::date($row['created_at'],true);$published=self::date($row['source_published_at']);$native=self::date($row['native_date'],true);
        $imported=self::value($map,'_weact_cms_imported');if(!in_array($imported,['','0','1'],true))self::fail();
        $sourceDate=$imported==='1'?self::value($map,'_weact_source_published_at'):null;
        $original=$sourceDate===null?$native:($sourceDate===''?null:self::date($sourceDate,true));
        return new \DateTimeImmutable($published??$created)<=$asOf&&new \DateTimeImmutable($native)<=$asOf&&($original===null||new \DateTimeImmutable($original)<=$asOf);
    }
    private static function plain($value,int $cap): string {
        if(!is_string($value)||strlen($value)>$cap||!mb_check_encoding($value,'UTF-8')||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$value))self::fail();
        $value=preg_replace('#<(script|style)\b[^>]*>.*?(?:</\1\s*>|$)#si','',$value)??'';
        $value=preg_replace('#</(?:td|th|tr)\s*>#i',' ',$value)??'';
        $value=preg_replace('/\[\/?[a-zA-Z][a-zA-Z0-9_-]*(?:\s[^\]\r\n]*)?\]/','',$value)??'';
        $text=Contents::projection(['public_id'=>'','kind'=>'story','title'=>'','body_html'=>$value,'created_at'=>null])['body_text'];
        $text=trim(preg_replace('/\s+/u',' ',$text)??'');if(preg_match('/[\x00-\x1f\x7f]/',$text))self::fail();return$text;
    }
    private static function document(array $row,array $map): array {
        $uuid=$row['public_id'];if(!is_string($uuid)||!preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid))self::fail();
        if(self::integer($row['identity_count'])!==1||self::integer($row['owner_count'])!==1||self::value($map,'_weact_public_id')!==$uuid)self::fail();self::integer($row['native_id']);
        foreach(['domain_title_sha','domain_summary_sha','domain_body_sha']as$key)if(!is_string($row[$key])||!preg_match('/^[a-f0-9]{64}$/D',$row[$key]))self::fail();
        $category=self::value($map,'_weact_board_tab');$source=self::value($map,'_weact_source_url');$import=self::value($map,'_weact_cms_import_source_url');
        if(!isset(CmsCategory::TABS[$category]))$category=CmsCategory::fromSource($import!==''?$import:$source)??(in_array(self::value($map,'_weact_content_kind'),['notice','report'],true)?self::value($map,'_weact_content_kind'):'rescue');
        if(CmsCategory::kind($category)!==$row['kind'])self::fail();$identity=$source===''?null:CmsCategory::sourceIdentity($source);if($source!==''&&(!$identity||$identity['idx']>9007199254740991))self::fail();
        $title=self::plain($row['native_title'],1200);$summary=self::plain($row['native_excerpt'],65536);$body=self::plain($row['native_body'],1048576);if($title===''||strlen($title.$summary.$body)>262144)self::fail();
        $imported=self::value($map,'_weact_cms_imported')==='1';$published=$imported?self::value($map,'_weact_source_published_at'):$row['native_date'];
        $doc=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>self::integer($row['projection_version']),'kind'=>$row['kind'],'category'=>$category,'label'=>CmsCategory::TABS[$category],
            'title'=>$title,'summary'=>$summary,'bodyText'=>$body,'url'=>'/?content='.$uuid,'publishedAt'=>$published===''?null:self::date($published,true),'modifiedAt'=>self::date($row['native_modified'],true),
            'sourceIdentity'=>$identity===null?null:['board'=>$identity['board'],'idx'=>$identity['idx']],
            'snapshotDigest'=>hash('sha256',json_encode($row,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES))];
        $doc['digest']=hash('sha256',json_encode($doc,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));return$doc;
    }
    private function verify(array $eligible,array $params,\DateTimeImmutable $asOf): void {
        if(!$eligible)return;$names=[];$bound=[];foreach(array_keys($eligible)as$i=>$id){$names[]=':owner'.$i;$bound['owner'.$i]=$id;}
        $fresh=$this->read($this->sql('c.id IN ('.implode(',',$names).')'),$params+$bound+['limit'=>count($eligible)],count($eligible));if(count($fresh)!==count($eligible))self::fail('Search source changed');$last=0;
        foreach($fresh as$row){$id=self::integer($row['id']);if($id<=$last||!isset($eligible[$id])||$row!==$eligible[$id][0]||!self::visible($row,self::metadata($row),$asOf))self::fail('Search source changed');$last=$id;}
    }
    public function batch(int $after=0,int $limit=100,?\DateTimeImmutable $asOf=null): array {
        if($after<0||$after>9007199254740991||$limit<1||$limit>100)throw new \DomainException('Invalid native source batch');
        $asOf??=new \DateTimeImmutable('now',new \DateTimeZone('UTC'));$date=$asOf->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
        $params=['published'=>'published','story'=>'story','notice'=>'notice','report'=>'report','wpPrefix'=>'wp:','domainAsOf'=>$date,'nativeType'=>'weact_story','nativeStatus'=>'publish','emptyPassword'=>'','nativeAsOf'=>$date];
        $rows=$this->read($this->sql('c.id>:after'),$params+['after'=>$after,'limit'=>$limit],$limit);$last=$after;$eligible=[];$uuids=[];
        foreach($rows as$row){$id=self::integer($row['id']);if($id<=$last)self::fail();$last=$id;$map=self::metadata($row);if(!self::visible($row,$map,$asOf))continue;
            $doc=self::document($row,$map);if(isset($uuids[$doc['publicId']]))self::fail();$uuids[$doc['publicId']]=true;$eligible[$id]=[$row,$doc];}
        $this->verify($eligible,$params,$asOf);
        $cursor=count($rows)===$limit?self::integer($rows[array_key_last($rows)]['id']):null;
        return['documents'=>array_values(array_map(static fn($entry)=>$entry[1],$eligible)),'nextCursor'=>$cursor];
    }
    /** Controlled public UUID lookup, preserving candidate order without changing
     * domain cursor order or exposing a raw SQL/native-owner execution API. */
    public function current(array $publicIds,?\DateTimeImmutable $asOf=null): array {
        if(!array_is_list($publicIds)||count($publicIds)<1||count($publicIds)>100)throw new \DomainException('Invalid native source lookup');$requested=[];
        foreach($publicIds as$uuid){if(!is_string($uuid)||!preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid)||isset($requested[$uuid]))throw new \DomainException('Invalid native source lookup');$requested[$uuid]=true;}
        $asOf??=new \DateTimeImmutable('now',new \DateTimeZone('UTC'));$date=$asOf->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
        $params=['published'=>'published','story'=>'story','notice'=>'notice','report'=>'report','wpPrefix'=>'wp:','domainAsOf'=>$date,'nativeType'=>'weact_story','nativeStatus'=>'publish','emptyPassword'=>'','nativeAsOf'=>$date];
        $ordinary=[];$exact=[];$bound=[];foreach($publicIds as$i=>$uuid){$ordinary[]=':publicId'.$i;$exact[]=':exactPublicId'.$i;$bound['publicId'.$i]=$uuid;$bound['exactPublicId'.$i]=$uuid;}
        $selection='c.public_id IN ('.implode(',',$ordinary).') AND BINARY c.public_id IN ('.implode(',',$exact).')';
        $rows=$this->read($this->sql($selection),$params+$bound+['limit'=>count($publicIds)],count($publicIds));$last=0;$eligible=[];$documents=[];
        foreach($rows as$row){$id=self::integer($row['id']);if($id<=$last||!is_string($row['public_id'])||!isset($requested[$row['public_id']]))self::fail();$last=$id;
            $map=self::metadata($row);if(!self::visible($row,$map,$asOf))continue;$doc=self::document($row,$map);if(isset($documents[$doc['publicId']]))self::fail();$documents[$doc['publicId']]=$doc;$eligible[$id]=[$row,$doc];}
        $this->verify($eligible,$params,$asOf);$result=[];foreach($publicIds as$uuid)if(isset($documents[$uuid]))$result[]=$documents[$uuid];return$result;
    }
}
