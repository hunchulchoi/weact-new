<?php
declare(strict_types=1);
namespace Weact;

/** SELECT-only native fixed-page search projection, without WP runtime or CAS.
 * The reader executes only generated SQL and named bindings; it must throw on
 * query failure. Output is a current read receipt, not an index/publication grant. */
final class NativePagesSearchSource
{
    private const SLUGS=['about','volunteer','donate','stories'];
    private const KEYS=['ID','post_type','post_status','post_password','post_author','post_date','post_date_gmt','post_modified_gmt','post_name','post_title','post_excerpt','post_content','text_oversized','owner_count','metadata_count','metadata_bytes','metadata_largest','metadata_json','metadata_oversized','batch_oversized'];
    private string $prefix;
    private \Closure $reader;
    private static function fail(string $message='Search source unavailable'): never {throw new \RuntimeException($message);}
    public function __construct(string $wordpressTablePrefix,callable $reader) {
        if(!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,39}_$/D',$wordpressTablePrefix))throw new \DomainException('Unsafe native table prefix');
        $this->prefix=$wordpressTablePrefix;$this->reader=\Closure::fromCallable($reader);
    }
    private static function integer($value,bool $zero=false): int {
        if((!is_int($value)&&!is_string($value))||!preg_match($zero?'/^(?:0|[1-9][0-9]*)$/D':'/^[1-9][0-9]*$/D',(string)$value)
            ||strlen((string)$value)>16||strlen((string)$value)===16&&strcmp((string)$value,'9007199254740991')>0)self::fail();return(int)$value;
    }
    private static function iso($value): string {
        if(!is_string($value)||!preg_match('/^([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.[0-9]{1,6})?$/D',$value,$parts)||substr($value,0,4)==='0000')self::fail();
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$parts[1],new \DateTimeZone('UTC'));$errors=\DateTimeImmutable::getLastErrors();
        if(!$date||$errors&&($errors['error_count']||$errors['warning_count'])||$date->format('Y-m-d H:i:s')!==$parts[1])self::fail();return$date->format('Y-m-d\TH:i:s\Z');
    }
    private function read(string $sql,array $params): array {
        try{$rows=($this->reader)($sql,$params);}catch(\Throwable $error){self::fail();}
        if(!is_array($rows)||!array_is_list($rows)||count($rows)>4)self::fail();$out=[];$bytes=0;
        foreach($rows as$row){
            if(!is_array($row)||count($row)!==count(self::KEYS)||array_diff(self::KEYS,array_keys($row)))self::fail();$ordered=[];
            foreach(self::KEYS as$key){$value=$row[$key];if(!is_string($value)&&!is_int($value)&&$value!==null)self::fail();$ordered[$key]=$value;}
            try{$bytes+=strlen(json_encode($ordered,JSON_THROW_ON_ERROR));}catch(\Throwable $error){self::fail();}
            if($bytes>8388608)self::fail();foreach(['text_oversized','metadata_oversized','batch_oversized']as$key)if(!in_array($row[$key],[0,'0'],true))self::fail();
            foreach(['post_type','post_status','post_password','post_date','post_date_gmt','post_modified_gmt','post_name','post_title','post_excerpt','post_content','metadata_json']as$key)if(!is_string($row[$key]))self::fail();$out[]=$ordered;
        }return$out;
    }
    /** A four-owner window is bounded before transferring large strings/JSON.
     * All metadata is retained, not only search keys. Native indexed slug checks
     * are narrowed with normal equality as well as byte-exact equality. */
    private function sql(string $selection='1=1'): string {
        $posts=$this->prefix.'posts';$meta=$this->prefix.'postmeta';
        $inner="SELECT p.ID,p.post_type,p.post_status,p.post_password,p.post_author,p.post_date,p.post_date_gmt,p.post_modified_gmt,p.post_name,p.post_title,p.post_excerpt,p.post_content,"
            ."(OCTET_LENGTH(COALESCE(p.post_title,''))>1200 OR OCTET_LENGTH(COALESCE(p.post_excerpt,''))>65536 OR OCTET_LENGTH(COALESCE(p.post_content,''))>1048576) text_oversized,"
            ."(SELECT COUNT(*) FROM $posts owner_post WHERE owner_post.post_type='weact_page' AND owner_post.post_name=p.post_name AND BINARY owner_post.post_name=BINARY p.post_name AND owner_post.post_status='publish' AND owner_post.post_password='' AND owner_post.post_date_gmt>='1000-01-01 00:00:00' AND owner_post.post_date_gmt<=:duplicateAsOf) owner_count,"
            ."(SELECT COUNT(*) FROM $meta stats WHERE stats.post_id=p.ID) metadata_count,"
            ."(SELECT COALESCE(SUM(OCTET_LENGTH(stats.meta_key)+OCTET_LENGTH(stats.meta_value)),0) FROM $meta stats WHERE stats.post_id=p.ID) metadata_bytes,"
            ."(SELECT COALESCE(MAX(OCTET_LENGTH(stats.meta_value)),0) FROM $meta stats WHERE stats.post_id=p.ID) metadata_largest,"
            ."6*(OCTET_LENGTH(COALESCE(p.post_title,''))+OCTET_LENGTH(COALESCE(p.post_excerpt,''))+OCTET_LENGTH(COALESCE(p.post_content,''))) text_budget "
            ."FROM $posts p WHERE p.post_type=:nativeType AND p.post_status=:nativeStatus AND p.post_password=:emptyPassword AND p.post_date_gmt>='1000-01-01 00:00:00' AND p.post_date_gmt<=:nativeAsOf "
            ."AND p.post_name IN (:slug0,:slug1,:slug2,:slug3) AND BINARY p.post_name IN (:exactSlug0,:exactSlug1,:exactSlug2,:exactSlug3) AND $selection "
            ."ORDER BY FIELD(p.post_name,'about','volunteer','donate','stories'),p.ID LIMIT :limit";
        $window='SUM(s.text_budget+12*s.metadata_bytes+128*s.metadata_count+4096) OVER ()';
        $metaSafe='s.metadata_count<=1000 AND s.metadata_bytes<=6291456 AND s.metadata_largest<=2097152';
        $safe="s.text_oversized=0 AND $metaSafe AND $window<=8388608";$columns=[];
        foreach(self::KEYS as$key){
            if($key==='metadata_json')$columns[]="CASE WHEN $safe THEN COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',CAST(m.meta_id AS CHAR),'key',m.meta_key,'value',m.meta_value) ORDER BY m.meta_id) FROM $meta m WHERE m.post_id=s.ID),'[]') ELSE NULL END metadata_json";
            elseif($key==='metadata_oversized')$columns[]="NOT ($metaSafe) metadata_oversized";
            elseif($key==='batch_oversized')$columns[]="$window>8388608 batch_oversized";
            elseif(in_array($key,['post_title','post_excerpt','post_content'],true))$columns[]="CASE WHEN $safe THEN s.$key ELSE NULL END $key";
            else$columns[]='s.'.$key;
        }
        return'SELECT '.implode(',',$columns).' FROM ('.$inner.") s ORDER BY FIELD(s.post_name,'about','volunteer','donate','stories'),s.ID";
    }
    private static function metadata(array $row): array {
        $count=self::integer($row['metadata_count'],true);$bytes=self::integer($row['metadata_bytes'],true);$largest=self::integer($row['metadata_largest'],true);
        if($count>1000||$bytes>6291456||$largest>2097152||!is_string($row['metadata_json'])||strlen($row['metadata_json'])>8388608)self::fail();
        try{$items=json_decode($row['metadata_json'],true,32,JSON_THROW_ON_ERROR);}catch(\Throwable $error){self::fail();}
        if(!is_array($items)||!array_is_list($items)||count($items)!==$count)self::fail();$sum=0;$max=0;$last=0;$map=[];
        foreach($items as$item){
            if(!is_array($item)||count($item)!==3||array_diff(['id','key','value'],array_keys($item)))self::fail();$id=self::integer($item['id']);if($id<=$last)self::fail();$last=$id;
            if(!is_string($item['key'])||!is_string($item['value'])||strlen($item['key'])>1020||!preg_match('//u',$item['key'].$item['value']))self::fail();
            $sum+=strlen($item['key'])+strlen($item['value']);$max=max($max,strlen($item['value']));$map[$item['key']][]=$item['value'];
        }if($sum!==$bytes||$max!==$largest)self::fail();return$map;
    }
    private static function value(array $map,string $key): string {
        $values=$map[$key]??[];if(count($values)>1)self::fail();return$values[0]??'';
    }
    private static function publication(array $row,array $map): ?string {
        $imported=self::value($map,'_weact_cms_imported');if(!in_array($imported,['','0','1'],true))self::fail();
        $raw=$imported==='1'?self::value($map,'_weact_source_published_at'):$row['post_date_gmt'];return$raw===''?null:self::iso($raw);
    }
    private static function visible(array $row,array $map,\DateTimeImmutable $asOf): bool {
        if($row['post_type']!=='weact_page'||$row['post_status']!=='publish'||$row['post_password']!=='')return false;
        if(!is_string($row['post_date_gmt'])||!preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/D',$row['post_date_gmt']))self::fail();
        $native=self::iso($row['post_date_gmt']);self::iso($row['post_date']);self::iso($row['post_modified_gmt']);
        $published=self::publication($row,$map);return new \DateTimeImmutable($native)<=$asOf&&($published===null||new \DateTimeImmutable($published)<=$asOf);
    }
    private static function replace(string $pattern,string $replacement,string $value): string {
        $result=preg_replace($pattern,$replacement,$value);if($result===null)self::fail();return$result;
    }
    private static function plain($value,int $cap,bool $singleLine=false): string {
        if(!is_string($value)||strlen($value)>$cap||!preg_match('//u',$value)||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$value))self::fail();
        $value=self::replace('#<(script|style)\b[^>]*>.*?(?:</\1\s*>|$)#si','',$value);
        $value=self::replace('#</(?:td|th)\s*>#i',"\t",$value);
        $value=self::replace('#<br\s*/?>|</(?:p|div|li|h[1-6]|figcaption|tr)\s*>#i',"\n",$value);
        $value=self::replace('/\[\/?[a-zA-Z][a-zA-Z0-9_-]*(?:\s[^\]\r\n]*)?\]/','',$value);
        $text=trim(html_entity_decode(strip_tags($value),ENT_QUOTES|ENT_HTML5,'UTF-8'));
        if(!preg_match('//u',$text)||preg_match($singleLine?'/[\x00-\x1f\x7f]/':'/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$text))self::fail();
        return trim(self::replace('/\s+/u',' ',$text));
    }
    private static function document(array $row,array $map): array {
        if(self::integer($row['owner_count'])!==1)self::fail();$page=$row['post_name'];
        $title=self::plain($row['post_title'],1200,true);$summary=self::plain($row['post_excerpt'],65536);$body=self::plain($row['post_content'],1048576);
        if($title===''||strlen($title.$summary.$body)>262144)self::fail();
        $doc=['id'=>'page:'.$page,'page'=>$page,'label'=>'위액트 안내','title'=>$title,'summary'=>$summary,'bodyText'=>$body,'url'=>'/?view='.$page,
            'publishedAt'=>self::publication($row,$map),'modifiedAt'=>self::iso($row['post_modified_gmt']),
            'snapshotDigest'=>hash('sha256',json_encode($row,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR))];
        $doc['digest']=hash('sha256',json_encode($doc,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));return$doc;
    }
    public function documents(?\DateTimeImmutable $asOf=null): array {
        $asOf??=new \DateTimeImmutable('now',new \DateTimeZone('UTC'));$date=$asOf->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $params=['nativeType'=>'weact_page','nativeStatus'=>'publish','emptyPassword'=>'','nativeAsOf'=>$date,'duplicateAsOf'=>$date];foreach(self::SLUGS as$i=>$slug){$params['slug'.$i]=$slug;$params['exactSlug'.$i]=$slug;}
        $rows=$this->read($this->sql(),$params+['limit'=>4]);$eligible=[];$last=-1;$ids=[];
        foreach($rows as$row){
            $rank=array_search($row['post_name'],self::SLUGS,true);if($rank===false||$rank<=$last)self::fail();$last=$rank;$id=self::integer($row['ID']);self::integer($row['post_author'],true);if(isset($ids[$id]))self::fail();$ids[$id]=true;
            $map=self::metadata($row);if(!self::visible($row,$map,$asOf))continue;$eligible[$id]=[$row,self::document($row,$map)];
        }
        if($eligible){$bindings=[];$names=[];foreach(array_keys($eligible)as$i=>$id){$bindings['owner'.$i]=$id;$names[]=':owner'.$i;}
            $fresh=$this->read($this->sql('p.ID IN ('.implode(',',$names).')'),$params+$bindings+['limit'=>count($eligible)]);
            if(count($fresh)!==count($eligible))self::fail('Search source changed');$seen=[];
            foreach($fresh as$i=>$row){$id=self::integer($row['ID']);if(!isset($eligible[$id])||isset($seen[$id])||array_keys($eligible)[$i]!==$id||$row!==$eligible[$id][0])self::fail('Search source changed');$seen[$id]=true;
                if(!self::visible($row,self::metadata($row),$asOf))self::fail('Search source changed');}
        }
        return array_values(array_map(static fn($entry)=>$entry[1],$eligible));
    }
}
