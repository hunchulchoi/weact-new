<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/Contents.php';
require_once __DIR__.'/CmsCategory.php';
require_once __DIR__.'/ContentSearchVisibility.php';

/** SELECT-only independent domain adapter, deliberately not registered in WordPress.
 * Reader receives SQL + bound parameters and must throw on DB errors (including
 * last_error). PDO adapters must use exception mode/native prepared parameters.
 * No native WP authority, index writes, alias changes or cutover are supplied. */
final class ContentsSearchSource
{
    private string $prefix;
    private \Closure $reader;
    private const CAP=8388608;
    private const ROW_KEYS=['id','public_id','version','kind','title','summary','body_html','publication_status','author_ref','source_published_at','created_at','updated_at','deleted_at',
        'source_count','source_system','source_key','source_url','source_observed_at','source_mapping_status','source_entity_kind','source_animal_id'];
    public function __construct(string $domainTablePrefix,callable $reader)
    {
        if(!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,39}_$/D',$domainTablePrefix))throw new \DomainException('Unsafe domain table prefix');
        $this->prefix=$domainTablePrefix;$this->reader=\Closure::fromCallable($reader);
    }
    private static function integer($value,bool $zero=false): int
    {
        if((!is_string($value)&&!is_int($value))||!preg_match($zero?'/^(?:0|[1-9][0-9]*)$/D':'/^[1-9][0-9]*$/D',(string)$value)
            ||filter_var($value,FILTER_VALIDATE_INT)===false||(int)$value>9007199254740991)throw new \RuntimeException('Search source unavailable');
        return(int)$value;
    }
    private function read(string $sql,array $parameters,int $limit): array
    {
        try{$rows=($this->reader)($sql,$parameters);}
        catch(\Throwable $e){throw new \RuntimeException('Search source unavailable');}
        if(!is_array($rows)||!array_is_list($rows)||count($rows)>$limit)throw new \RuntimeException('Search source unavailable');
        $size=0;foreach($rows as$row){if(!is_array($row)||array_diff(self::ROW_KEYS,array_keys($row)))throw new \RuntimeException('Search source unavailable');
            try{$size+=strlen(json_encode($row,JSON_THROW_ON_ERROR));}catch(\Throwable $e){throw new \RuntimeException('Search source unavailable');}}
        if($size>self::CAP)throw new \RuntimeException('Search source unavailable');return$rows;
    }
    private function columns(): string
    {
        $sources=$this->prefix.'source_records';$sql='c.id,c.public_id,c.version,c.kind,c.title,c.summary,c.body_html,c.publication_status,c.author_ref,c.source_published_at,c.created_at,c.updated_at,c.deleted_at';
        $sql.=",(SELECT COUNT(*) FROM $sources sr WHERE sr.content_id=c.id) source_count";
        foreach(['source_system'=>'source_system','source_key'=>'source_key','source_url'=>'source_url','observed_at'=>'source_observed_at',
            'mapping_status'=>'source_mapping_status','entity_kind'=>'source_entity_kind','animal_id'=>'source_animal_id']as$field=>$alias)
            $sql.=",(SELECT sr.$field FROM $sources sr WHERE sr.content_id=c.id ORDER BY sr.id LIMIT 1) $alias";
        return$sql;
    }
    private static function parameters(\DateTimeImmutable $now): array
    {
        return['published'=>'published','story'=>'story','notice'=>'notice','report'=>'report','seedAuthor'=>ContentSearchVisibility::AUTHORS[0],
            'importAuthor'=>ContentSearchVisibility::AUTHORS[1],'asOf'=>$now->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s.u')];
    }
    private static function where(): string
    {
        // Same domain facets as Contents::publicWhere, strictly narrowed to known
        // independent authors. The native EXISTS branch is never bypassed/promoted.
        return "c.publication_status=:published AND c.deleted_at IS NULL AND c.kind IN (:story,:notice,:report) AND (c.author_ref IS NULL OR BINARY c.author_ref IN (:seedAuthor,:importAuthor)) AND COALESCE(c.source_published_at,c.created_at)<=:asOf";
    }
    private static function plain($value,int $limit): string
    {
        if($value===null)return'';
        if(!is_string($value)||strlen($value)>$limit||!mb_check_encoding($value,'UTF-8'))throw new \RuntimeException('Search source unavailable');
        // Shared projection removes scripts/styles and preserves paragraphs.
        // Tables require cell boundaries; shortcode markers are not searchable text.
        $value=preg_replace('#<(script|style)\b[^>]*>.*?(?:</\1\s*>|$)#si','',$value)??'';
        $value=preg_replace('#</(?:td|th|tr)\s*>#i',' ',$value)??'';
        $value=preg_replace('/\[\/?[a-zA-Z][a-zA-Z0-9_-]*(?:\s[^\]\r\n]*)?\]/','',$value)??'';
        $text=Contents::projection(['public_id'=>'','kind'=>'story','title'=>'','body_html'=>$value,'created_at'=>null])['body_text'];
        return trim(preg_replace('/\s+/u',' ',$text)??'');
    }
    private static function document(array $row): array
    {
        $uuid=$row['public_id']??null;
        if(!is_string($uuid)||!preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid))throw new \RuntimeException('Search source unavailable');
        $version=self::integer($row['version']??null);$source=null;$category=null;$label=['story'=>'활동 소식','notice'=>'공지사항','report'=>'활동 보고'][$row['kind']];
        if((int)$row['source_count']===1){
            $url=$row['source_url']??null;$reference=Contents::sourceReference($url,$row['source_observed_at']??null);
            $identity=is_string($url)?CmsCategory::sourceIdentity($url):null;
            if(!$reference||!$identity||$identity['idx']>9007199254740991||($row['source_key']??null)!=='board:'.$identity['board'].':'.$identity['idx'])throw new \RuntimeException('Search source unavailable');
            self::timestampRequired($row['source_observed_at']??null);$category=CmsCategory::fromSource($url);
            if(CmsCategory::kind($category)!==$row['kind'])throw new \RuntimeException('Search source unavailable');
            $label=CmsCategory::TABS[$category];$source=['board'=>$identity['board'],'idx'=>$identity['idx']];
        }else{
            foreach(['source_system','source_key','source_url','source_observed_at','source_mapping_status','source_entity_kind','source_animal_id']as$key)
                if(($row[$key]??null)!==null)throw new \RuntimeException('Search source unavailable');
        }
        $title=self::plain($row['title']??null,1020);$summary=self::plain($row['summary']??null,262144);$body=self::plain($row['body_html']??null,1048576);
        if($title===''||strlen($title.$summary.$body)>262144)throw new \RuntimeException('Search source unavailable');
        $doc=['id'=>'content:'.$uuid,'publicId'=>$uuid,'version'=>$version,'kind'=>$row['kind'],'category'=>$category,'label'=>$label,
            'title'=>$title,'summary'=>$summary,'bodyText'=>$body,'url'=>'/?content='.$uuid,
            // Missing source publication is unknown, never the import/created time.
            'publishedAt'=>ContentSearchVisibility::timestamp($row['source_published_at']??null),
            'modifiedAt'=>self::timestampRequired($row['updated_at']??null),'sourceIdentity'=>$source];
        $doc['digest']=hash('sha256',json_encode($doc,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));return$doc;
    }
    private static function timestampRequired($value): string
    {
        $v=ContentSearchVisibility::timestamp($value);if($v===null)throw new \RuntimeException('Search source unavailable');return$v;
    }
    /** Fixed snapshot clock + ascending native cursor. nextCursor is not a count.
     * Every selected document and source receipt is freshly re-read before return.
     * Callers must still revalidate authority before any later index/result write. */
    public function batch(int $after=0,int $limit=100,?\DateTimeImmutable $asOf=null): array
    {
        if($after<0||$after>9007199254740991||$limit<1||$limit>100)throw new \DomainException('Invalid search source batch');
        $asOf??=new \DateTimeImmutable('now',new \DateTimeZone('UTC'));$params=self::parameters($asOf);$table=$this->prefix.'contents';
        $rows=$this->read('SELECT '.$this->columns()." FROM $table c WHERE ".self::where().' AND c.id>:after ORDER BY c.id ASC LIMIT :limit',$params+['after'=>$after,'limit'=>$limit],$limit);
        $eligible=[];$last=$after;$uuids=[];
        foreach($rows as$row){$id=self::integer($row['id']??null);if($id<=$last)throw new \RuntimeException('Search source unavailable');$last=$id;
            if(!ContentSearchVisibility::allows($row,$asOf))continue;
            $doc=self::document($row);if(isset($uuids[$doc['publicId']]))throw new \RuntimeException('Search source unavailable');$uuids[$doc['publicId']]=true;$eligible[$id]=[$row,$doc];}
        if($eligible){$bound=[];$names=[];foreach(array_keys($eligible)as$i=>$id){$names[]=':owner'.$i;$bound['owner'.$i]=$id;}
            $fresh=$this->read('SELECT '.$this->columns()." FROM $table c WHERE ".self::where().' AND c.id IN ('.implode(',',$names).') ORDER BY c.id ASC LIMIT :limit',$params+$bound+['limit'=>count($eligible)],count($eligible));
            if(count($fresh)!==count($eligible))throw new \RuntimeException('Search source changed');$seen=[];
            foreach($fresh as$row){$id=self::integer($row['id']??null);if(isset($seen[$id])||!isset($eligible[$id])||$row!==$eligible[$id][0]||!ContentSearchVisibility::allows($row,$asOf))throw new \RuntimeException('Search source changed');$seen[$id]=true;}
        }
        return['documents'=>array_values(array_map(static fn($row)=>$row[1],$eligible)),'nextCursor'=>count($rows)===$limit?$last:null];
    }
}
