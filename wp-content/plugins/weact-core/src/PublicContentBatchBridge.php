<?php
declare(strict_types=1);
namespace Weact;

/** @internal Bounded, request-local snapshots for the current ordered public story page. */
final class PublicContentBatchBridge
{
    private const UUID='/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D';
    private const BUDGET=16777216;
    private static function error(int $status): \WP_Error {return new \WP_Error($status===404?'NOT_FOUND':($status===409?'CONFLICT':'SOURCE_UNAVAILABLE'),'활동 소식을 불러오지 못했습니다.',['status'=>$status]);}
    private static function fail(): never {throw new \RuntimeException('Public batch unavailable');}
    private static function integer($value): int {if((!is_int($value)&&!is_string($value))||!preg_match('/^[1-9][0-9]*$/D',(string)$value)||strlen((string)$value)>16||strlen((string)$value)===16&&strcmp((string)$value,'9007199254740991')>0)self::fail();return(int)$value;}
    private static function rows(string $sql,int &$remaining): array {
        global $wpdb;$wpdb->last_error='';$rows=$wpdb->get_results($sql,ARRAY_A);if(!is_array($rows)||$wpdb->last_error!=='')self::fail();
        foreach($rows as$row){if(!is_array($row))self::fail();foreach($row as$value){if($value!==null&&!is_string($value)&&!is_int($value))self::fail();$remaining-=strlen((string)$value);if($remaining<0)self::fail();}}
        return$rows;
    }
    /** Every value is withheld by the same statement when its aggregate exceeds the remaining phase budget. */
    private static function bounded(string $tag,array $columns,array $caps,string $from,string $where,int $remaining,string $order='',int $limit=51): string {
        $bytes='1+'.implode('+',array_map(static fn($expr)=>"OCTET_LENGTH(COALESCE($expr,''))",array_values($columns)));
        $tests=["bounds.total_bytes>$remaining"];foreach($caps as$field=>$cap)$tests[]="OCTET_LENGTH(COALESCE({$columns[$field]},''))>$cap";$over='('.implode(' OR ',$tests).')';$selected=[];
        foreach($columns as$name=>$expr)$selected[]="CASE WHEN $over THEN NULL ELSE $expr END $name";
        return "SELECT /* $tag */ ".implode(',',$selected).",$over text_oversized FROM $from CROSS JOIN (SELECT COALESCE(SUM($bytes),0) total_bytes FROM $from WHERE $where) bounds WHERE $where $order LIMIT $limit";
    }
    private static function validate(array $row,array $keys): void {if(count($row)!==count($keys)||array_diff(array_keys($row),$keys)||!in_array($row['text_oversized']??null,[0,'0'],true))self::fail();}
    private static function date($value): string {
        if(!is_string($value)||!preg_match('/^([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.[0-9]{1,6})?$/D',$value,$m)||substr($value,0,4)==='0000')self::fail();
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$m[1],new \DateTimeZone('UTC'));$errors=\DateTimeImmutable::getLastErrors();if(!$date||$errors&&($errors['warning_count']||$errors['error_count'])||$date->format('Y-m-d H:i:s')!==$m[1])self::fail();return$date->format('Y-m-d\TH:i:s\Z');
    }
    private static function projection(array $identities,int &$remaining): array {
        global $wpdb;$p=$wpdb->prefix;$uuids=implode(',',array_map(static fn($uuid)=>$wpdb->prepare('%s',$uuid),array_keys($identities)));
        $where="c.public_id IN ($uuids) AND BINARY c.public_id IN ($uuids) AND c.publication_status='published' AND c.deleted_at IS NULL AND c.kind IN ('story','notice','report') AND COALESCE(c.source_published_at,c.created_at)<=UTC_TIMESTAMP(6)";
        $from="{$p}weact_contents c LEFT JOIN {$p}weact_content_categories category ON category.id=c.category_id";
        $names=['id','public_id','kind','category_id','slug','publication_status','author_ref','source_published_at','created_at','updated_at','deleted_at','version','title','summary','body_html'];$columns=[];foreach($names as$name)$columns[$name]='c.'.$name;$columns['category_code']='category.code';
        $rows=self::rows(self::bounded('batch_projection',$columns,['title'=>1200,'summary'=>65536,'body_html'=>1048576],$from,$where,$remaining),$remaining);$out=[];
        foreach($rows as$row){self::validate($row,[...array_keys($columns),'text_oversized']);$uuid=$row['public_id'];if(!is_string($uuid)||!isset($identities[$uuid])||isset($out[$uuid]))self::fail();
            self::integer($row['id']);self::integer($row['version']);if(!in_array($row['kind'],['story','notice','report'],true))self::fail();
            if($row['publication_status']!=='published'||$row['deleted_at']!==null)return ['error'=>self::error(404)];
            if(self::date($row['source_published_at']??$row['created_at'])>gmdate('Y-m-d\TH:i:s\Z'))return ['error'=>self::error(404)];
            if(!is_string($row['author_ref'])||!preg_match('/^wp:[1-9][0-9]*$/D',$row['author_ref']))self::fail();$out[$uuid]=$row;
        }
        if(count($out)!==count($identities))return ['error'=>self::error(404)];return$out;
    }
    private static function native(array $identities,int &$remaining): array {
        global $wpdb;$p=$wpdb->prefix;$uuids=implode(',',array_map(static fn($uuid)=>$wpdb->prepare('%s',$uuid),array_keys($identities)));
        $from="{$p}posts p JOIN {$p}postmeta identity ON identity.post_id=p.ID";$where="identity.meta_key='_weact_public_id' AND BINARY identity.meta_key='_weact_public_id' AND identity.meta_value IN ($uuids) AND BINARY identity.meta_value IN ($uuids)";
        $names=['ID','post_type','post_status','post_password','post_author','post_date','post_date_gmt','post_modified_gmt','post_name','post_title','post_excerpt','post_content'];$columns=['public_id'=>'identity.meta_value'];foreach($names as$name)$columns[$name]='p.'.$name;
        $rows=self::rows(self::bounded('batch_native',$columns,['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576],$from,$where,$remaining),$remaining);$out=[];
        foreach($rows as$row){self::validate($row,[...array_keys($columns),'text_oversized']);$uuid=$row['public_id'];if(!is_string($uuid)||!isset($identities[$uuid])||isset($out[$uuid]))self::fail();unset($row['public_id']);
            if($row['post_type']!=='weact_story'||$row['post_status']!=='publish'||$row['post_password']!==''||$row['post_date_gmt']==='0000-00-00 00:00:00')return ['error'=>self::error(404)];
            if(self::date($row['post_date_gmt'])>gmdate('Y-m-d\TH:i:s\Z'))return ['error'=>self::error(404)];
            if(self::integer($row['ID'])!==$identities[$uuid])return ['error'=>self::error(409)];self::integer($row['post_author']);$out[$uuid]=$row;
        }
        if(count($out)!==count($identities))return ['error'=>self::error(404)];return$out;
    }
    private static function metadata(array $identities,int &$remaining): array {
        global $wpdb;$table=$wpdb->prefix.'postmeta';$ids=implode(',',array_values($identities));
        $safe="per.row_count<=1000 AND per.total_bytes<=6291456 AND per.largest_value<=2097152 AND bounds.total_bytes<=$remaining";
        $sql="SELECT /* batch_metadata */ CASE WHEN $safe THEN m.post_id ELSE NULL END post_id,CASE WHEN $safe THEN m.meta_id ELSE NULL END meta_id,CASE WHEN $safe THEN m.meta_key ELSE NULL END meta_key,CASE WHEN $safe THEN m.meta_value ELSE NULL END meta_value,NOT ($safe) meta_oversized FROM $table m JOIN (SELECT post_id,COUNT(*) row_count,COALESCE(SUM(OCTET_LENGTH(meta_key)+OCTET_LENGTH(meta_value)),0) total_bytes,COALESCE(MAX(OCTET_LENGTH(meta_value)),0) largest_value FROM $table WHERE post_id IN ($ids) GROUP BY post_id) per ON per.post_id=m.post_id CROSS JOIN (SELECT COALESCE(SUM(OCTET_LENGTH(meta_key)+OCTET_LENGTH(meta_value)+OCTET_LENGTH(post_id)+OCTET_LENGTH(meta_id)+1),0) total_bytes FROM $table WHERE post_id IN ($ids)) bounds WHERE m.post_id IN ($ids) ORDER BY m.post_id,m.meta_id LIMIT 25001";
        $rows=self::rows($sql,$remaining);$out=array_fill_keys(array_values($identities),[]);$sizes=[];$last=[];
        foreach($rows as$row){if(count($row)!==5||array_diff(array_keys($row),['post_id','meta_id','meta_key','meta_value','meta_oversized'])||!in_array($row['meta_oversized']??null,[0,'0'],true))self::fail();$id=self::integer($row['post_id']);$metaId=self::integer($row['meta_id']);if(!isset($out[$id])||$metaId<=($last[$id]??0))self::fail();$last[$id]=$metaId;
            $key=$row['meta_key'];$value=$row['meta_value'];if(!is_string($key)||!preg_match('//u',$key)||strlen($key)>1020||!is_string($value)||strlen($value)>2097152)self::fail();$sizes[$id]=($sizes[$id]??0)+strlen($key)+strlen($value);if($sizes[$id]>6291456||count($out[$id])>=1000)self::fail();unset($row['post_id']);$out[$id][]=$row;
        }return$out;
    }
    /** Full canonical receipt plus raw snapshot fingerprints; never cached between requests. */
    public static function read(array $candidates,string $category): array|\WP_Error {
        $ids=[];$uuids=[];
        try{
            global $wpdb;if(!preg_match('/^[a-zA-Z0-9_]+$/D',$wpdb->prefix)||!isset(CmsCategory::TABS[$category])||count($candidates)>25||!array_is_list($candidates))self::fail();
            foreach($candidates as$row){if(!is_array($row)||count($row)!==2||array_diff(array_keys($row),['ID','public_id']))self::fail();$id=self::integer($row['ID']);$uuid=$row['public_id'];if(!is_string($uuid)||!preg_match(self::UUID,$uuid)||isset($ids[$id])||isset($uuids[$uuid]))self::fail();$ids[$id]=true;$uuids[$uuid]=$id;}
            if(!$uuids)return ['items'=>[],'hashes'=>[]];$remaining=self::BUDGET;
            $projection=self::projection($uuids,$remaining);if(isset($projection['error']))return$projection['error'];$native=self::native($uuids,$remaining);if(isset($native['error']))return$native['error'];$metadata=self::metadata($uuids,$remaining);$items=[];$hashes=[];
            foreach($uuids as$uuid=>$id){$row=$projection[$uuid];$owner=$native[$uuid];if($row['author_ref']!=='wp:'.self::integer($owner['post_author']))return self::error(409);$cache=[];foreach($metadata[$id]as$meta)$cache[$meta['meta_key']][]=$meta['meta_value'];wp_cache_delete($id,'post_meta');if(!wp_cache_set($id,$cache,'post_meta'))self::fail();
                $filter=PublicContentBridge::metadataFilter($id,$metadata[$id]);add_filter('get_post_metadata',$filter,PHP_INT_MAX,4);
                try{$post=new \WP_Post((object)array_replace($owner,['ID'=>$id]));if(get_post_meta($id,'_weact_public_id',false)!==[$uuid])self::fail();$tab=CmsCategory::category($post);if($tab!==$category||CmsCategory::kind($tab)!==$row['kind'])return self::error(409);$version=CmsBridge::version($post);if(!preg_match('/^sha256:[a-f0-9]{64}$/D',$version))self::fail();$published=get_post_meta($id,'_weact_cms_imported',true)?(get_post_meta($id,'_weact_source_published_at',true)?:null):$owner['post_date_gmt'];
                    $snapshot=['row'=>$row,'native'=>$owner,'metadata'=>$metadata[$id],'version'=>$version,'category'=>$tab,'published'=>$published];$receipt=PublicContentBridge::receiptFromSnapshot($uuid,$snapshot);if($receipt instanceof \WP_Error)return$receipt;$items[]=$receipt;$hashes[]=hash('sha256',serialize($snapshot));
                }finally{remove_filter('get_post_metadata',$filter,PHP_INT_MAX);wp_cache_delete($id,'post_meta');}
            }
            $freshMeta=self::metadata($uuids,$remaining);$freshProjection=self::projection($uuids,$remaining);if(isset($freshProjection['error']))return$freshProjection['error'];$freshNative=self::native($uuids,$remaining);if(isset($freshNative['error']))return$freshNative['error'];
            if(serialize($metadata)!==serialize($freshMeta)||serialize($projection)!==serialize($freshProjection)||serialize($native)!==serialize($freshNative))return self::error(409);
            return ['items'=>$items,'hashes'=>$hashes];
        }catch(\Throwable $e){return self::error(503);}
        finally{foreach($ids as$id=>$_)wp_cache_delete($id,'post_meta');}
    }
}
