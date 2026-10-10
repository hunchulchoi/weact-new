<?php
declare(strict_types=1);
namespace Weact;

/** Anonymous text-only native story pages; ordering is the existing source-v1 SQL policy. */
final class PublicStoriesBridge
{
    private const UUID='/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D';
    private static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,'활동 소식을 불러오지 못했습니다.',['status'=>$status]);}
    private static function failed(): never {throw new \RuntimeException('Public stories unavailable');}
    private static function rows(string $sql): array {global $wpdb;$wpdb->last_error='';$rows=$wpdb->get_results($sql,ARRAY_A);if(!is_array($rows)||$wpdb->last_error!=='')self::failed();return $rows;}
    private static function integer($value): int {if((!is_int($value)&&!is_string($value))||!preg_match('/^[1-9][0-9]*$/D',(string)$value)||strlen((string)$value)>16||strlen((string)$value)===16&&strcmp((string)$value,'9007199254740991')>0)self::failed();return (int)$value;}
    /** Match CmsCategory::category's first native metadata value without collecting every matching ID. */
    private static function category(string $posts,string $meta): string {
        global $wpdb;
        $value=static fn(string $key)=>"(SELECT cat.meta_value FROM $meta cat WHERE cat.post_id=$posts.ID AND BINARY cat.meta_key='$key' ORDER BY cat.meta_id LIMIT 1)";
        $board=$value('_weact_board_tab');$import=$value('_weact_cms_import_source_url');$source=$value('_weact_source_url');$kind=$value('_weact_content_kind');
        $url="CASE WHEN $import IS NULL OR OCTET_LENGTH($import)=0 OR BINARY $import='0' THEN COALESCE($source,'') ELSE $import END";
        $inferred='CASE';foreach(CmsCategory::sourcePatterns()as$tab=>$pattern)$inferred.=$wpdb->prepare(" WHEN BINARY ($url) REGEXP %s THEN %s",$pattern,$tab);
        $inferred.=" ELSE CASE WHEN BINARY $kind IN ('notice','report') THEN $kind ELSE 'rescue' END END";
        return "CASE WHEN BINARY $board IN ('rescue','animal_updates','press','notice','report') THEN $board ELSE $inferred END";
    }
    /** Transfers only 25 owner identities, never a post body or an unbounded matchingIds array. */
    private static function candidates(string $category,int $page): array {
        global $wpdb;$p=$wpdb->prefix;if(!preg_match('/^[a-zA-Z0-9_]+$/D',$p))self::failed();$posts=$p.'posts';$meta=$p.'postmeta';$contents=$p.'weact_contents';
        $query=new class {public function get(string $key){return ['weact_cms_public_order'=>'source-v1','post_type'=>'weact_story'][$key]??null;}};
        $clauses=CmsOrder::clauses(['join'=>'','orderby'=>''],$query);if(!is_string($clauses['join'])||!is_string($clauses['orderby'])||$clauses['orderby']==='')self::failed();
        $membership=self::category($posts,$meta);$filter=$wpdb->prepare("BINARY ($membership)=%s AND c.kind=%s",$category,CmsCategory::kind($category));$offset=($page-1)*24;
        $sql="SELECT $posts.ID,identity.meta_value public_id FROM $posts JOIN $meta identity ON identity.post_id=$posts.ID AND identity.meta_key='_weact_public_id' AND BINARY identity.meta_key='_weact_public_id' JOIN $contents c ON c.public_id=identity.meta_value AND BINARY c.public_id=BINARY identity.meta_value AND BINARY c.author_ref=BINARY CONCAT('wp:',$posts.post_author) {$clauses['join']} WHERE $posts.post_type='weact_story' AND $posts.post_status='publish' AND $posts.post_password='' AND $posts.post_author>0 AND $posts.post_date_gmt>'0000-00-00 00:00:00' AND $posts.post_date_gmt<=UTC_TIMESTAMP() AND c.publication_status='published' AND c.deleted_at IS NULL AND c.kind IN ('story','notice','report') AND COALESCE(c.source_published_at,c.created_at)<=UTC_TIMESTAMP(6) AND $filter ORDER BY {$clauses['orderby']} LIMIT 25 OFFSET $offset";
        $rows=self::rows($sql);if(count($rows)>25)self::failed();$seenIds=[];$seenUuids=[];
        foreach($rows as$row){if(array_diff(array_keys($row),['ID','public_id'])||count($row)!==2)self::failed();$id=self::integer($row['ID']??null);$uuid=$row['public_id']??null;
            if(!is_string($uuid)||!preg_match(self::UUID,$uuid)||isset($seenIds[$id])||isset($seenUuids[$uuid]))self::failed();$seenIds[$id]=true;$seenUuids[$uuid]=true;
        }
        return $rows;
    }
    /** Read the option afresh and feed its bounded value to the existing layout compatibility policy. */
    private static function layout(string $category): array {
        global $wpdb;$table=$wpdb->prefix.'options';$rows=self::rows("SELECT CASE WHEN OCTET_LENGTH(option_value)>65536 THEN NULL ELSE option_value END option_value,(OCTET_LENGTH(option_value)>65536) option_oversized FROM $table WHERE BINARY option_name='weact_board_layouts' LIMIT 2");
        if(count($rows)>1)self::failed();$raw=null;$value=[];
        if($rows){$row=$rows[0];if(!in_array($row['option_oversized']??null,[0,'0'],true)||!is_string($row['option_value']??null)||strlen($row['option_value'])>65536)self::failed();$raw=$row['option_value'];$decoded=@unserialize($raw,['allowed_classes'=>false]);if(is_array($decoded))$value=$decoded;}
        $filter=static fn()=> $value;$hook='pre_option_weact_board_layouts';add_filter($hook,$filter,PHP_INT_MAX);
        try{$layout=CmsBoard::layout($category);if(!in_array($layout,CmsBoard::LAYOUTS,true))self::failed();return ['layout'=>$layout,'raw'=>$raw];}
        finally{remove_filter($hook,$filter,PHP_INT_MAX);}
    }
    private static function receipt(string $uuid,string $category): array|\WP_Error {
        $receipt=PublicContentBridge::get($uuid);if($receipt instanceof \WP_Error){$status=$receipt->get_error_data()['status']??503;return self::error(in_array($status,[404,409],true)?($status===404?'NOT_FOUND':'CONFLICT'):'SOURCE_UNAVAILABLE',in_array($status,[404,409],true)?$status:503);}
        if(!is_array($receipt)||count($receipt)!==10||array_diff(array_keys($receipt),['publicId','version','kind','category','title','summary','bodyText','publishedAt','modifiedAt','publication']))self::failed();
        if($receipt['publicId']!==$uuid||$receipt['category']!==$category||$receipt['kind']!==CmsCategory::kind($category)||$receipt['publication']!=='published')return self::error('CONFLICT',409);
        return $receipt;
    }
    private static function rawQuery(string $raw,array $query): bool {
        if(strlen($raw)>1024||preg_match('/%(?![a-fA-F0-9]{2})/',$raw))return false;$pairs=explode('&',$raw);if(count($pairs)!==2)return false;$decoded=[];
        foreach($pairs as$pair){if(substr_count($pair,'=')!==1)return false;[$key,$value]=array_map('urldecode',explode('=',$pair,2));if(!preg_match('//u',$key)||!preg_match('//u',$value)||!in_array($key,['category','page'],true)||array_key_exists($key,$decoded))return false;$decoded[$key]=$value;}
        ksort($decoded);ksort($query);return $decoded===$query;
    }
    public static function get(array $query,?string $rawQuery=null): array|\WP_Error {
        if($rawQuery!==null&&!self::rawQuery($rawQuery,$query))return self::error('INVALID_REQUEST',400);
        if(count($query)!==2||array_diff(array_keys($query),['category','page'])||!is_string($query['category']??null)||!isset(CmsCategory::TABS[$query['category']])||!is_string($query['page']??null)||!preg_match('/^[1-9][0-9]{0,4}$/D',$query['page'])||(int)$query['page']>10000)return self::error('INVALID_REQUEST',400);
        $category=$query['category'];$page=(int)$query['page'];
        try{
            $before=self::candidates($category,$page);$layout=self::layout($category);$items=[];$hashes=[];
            foreach($before as$row){$receipt=self::receipt($row['public_id'],$category);if($receipt instanceof \WP_Error)return $receipt;$hashes[]=hash('sha256',serialize($receipt));unset($receipt['bodyText']);
                if(!is_string($receipt['summary'])||!preg_match('//u',$receipt['summary']))self::failed();preg_match('/^.{0,300}/us',$receipt['summary'],$teaser);$receipt['summary']=$teaser[0];$items[]=$receipt;
            }
            $freshLayout=self::layout($category);$freshCandidates=self::candidates($category,$page);
            if(serialize($before)!==serialize($freshCandidates)||serialize($layout)!==serialize($freshLayout))return self::error('CONFLICT',409);
            // Full receipt comparison includes hidden sentinel/body changes that do not change page membership.
            foreach($before as$n=>$row){$receipt=self::receipt($row['public_id'],$category);if($receipt instanceof \WP_Error)return $receipt;if(!hash_equals($hashes[$n],hash('sha256',serialize($receipt))))return self::error('CONFLICT',409);}
            $freshLayout=self::layout($category);$freshCandidates=self::candidates($category,$page);
            if(serialize($before)!==serialize($freshCandidates)||serialize($layout)!==serialize($freshLayout))return self::error('CONFLICT',409);
            $result=['category'=>$category,'layout'=>$layout['layout'],'page'=>$page,'perPage'=>24,'hasMore'=>count($before)>24,'items'=>array_slice($items,0,24)];
            $encoded=wp_json_encode($result);if(!is_string($encoded)||strlen($encoded)>524288)self::failed();return $result;
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function register(): void {
        add_action('rest_api_init',static function(){register_rest_route('weact/v1','/public-cms/stories',[
            'methods'=>'GET','permission_callback'=>static fn($request)=>$request->get_method()==='GET'?true:self::error('METHOD_NOT_ALLOWED',405),
            'callback'=>static function($request){$value=self::get($request->get_query_params(),isset($_SERVER['QUERY_STRING'])?(string)$_SERVER['QUERY_STRING']:null);if($value instanceof \WP_Error)return $value;$response=new \WP_REST_Response($value);$response->header('Cache-Control','private, no-store');$response->header('X-Content-Type-Options','nosniff');return $response;},
        ]);});
    }
}
