<?php
declare(strict_types=1);
namespace Weact;

/** Anonymous, bounded text receipts for the four existing native CMS page slugs. */
final class PublicPageBridge
{
    private const SLUGS=['about','volunteer','donate','stories'];
    private const FIELDS=['ID','post_type','post_status','post_password','post_author','post_date','post_date_gmt','post_modified_gmt','post_name','post_title','post_excerpt','post_content','text_oversized'];
    private static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,'공개 안내 페이지를 불러오지 못했습니다.',['status'=>$status]);}
    private static function fail(): never {throw new \RuntimeException('Public page unavailable');}
    private static function rows(string $sql): array {
        global $wpdb;$wpdb->last_error='';$rows=$wpdb->get_results($sql,ARRAY_A);
        if(!is_array($rows)||!array_is_list($rows)||$wpdb->last_error!=='')self::fail();return$rows;
    }
    private static function integer($value,bool $zero=false): int {
        if((!is_int($value)&&!is_string($value))||!preg_match($zero?'/^(?:0|[1-9][0-9]*)$/D':'/^[1-9][0-9]*$/D',(string)$value)||strlen((string)$value)>16||strlen((string)$value)===16&&strcmp((string)$value,'9007199254740991')>0)self::fail();return(int)$value;
    }
    private static function iso($value): ?string {
        if($value===null)return null;
        if(!is_string($value)||!preg_match('/^([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.[0-9]{1,6})?$/D',$value,$matches)||substr($value,0,4)==='0000')self::fail();
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$matches[1],new \DateTimeZone('UTC'));$errors=\DateTimeImmutable::getLastErrors();
        if(!$date||$errors&&($errors['error_count']||$errors['warning_count'])||$date->format('Y-m-d H:i:s')!==$matches[1])self::fail();return$date->format('Y-m-d\TH:i:s\Z');
    }
    private static function text($raw,int $bound,bool $multiline=true): string {
        if($raw===null)$raw='';if(!is_string($raw)||strlen($raw)>$bound||!preg_match('//u',$raw))self::fail();
        // Match the current public content text transformation; never render blocks or shortcodes.
        $raw=preg_replace('#<(script|style)\b[^>]*>.*?(?:</\1\s*>|$)#si','',$raw)??'';
        $raw=preg_replace('#</(?:td|th)\s*>#i',"\t",$raw)??'';
        $raw=preg_replace('#<br\s*/?>|</(?:p|div|li|h[1-6]|figcaption|tr)\s*>#i',"\n",$raw)??'';
        $raw=preg_replace('/\t+\n/',"\n",$raw)??'';
        $text=trim(preg_replace('/\n{3,}/',"\n\n",html_entity_decode(strip_tags($raw),ENT_QUOTES|ENT_HTML5,'UTF-8'))??'');
        if(strlen($text)>$bound||!preg_match('//u',$text)||preg_match($multiline?'/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/':'/[\x00-\x1f\x7f]/',$text))self::fail();return$text;
    }
    private static function owner(string $slug): array|\WP_Error {
        global $wpdb;$table=$wpdb->prefix.'posts';$caps=['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576];$columns=[];$flags=[];
        foreach($caps as$name=>$bound){$flag="OCTET_LENGTH(COALESCE(p.$name,''))>$bound";$columns[]="CASE WHEN $flag THEN NULL ELSE p.$name END $name";$flags[]=$flag;}
        $text=implode(',',$columns).',('.implode(' OR ',$flags).') text_oversized';
        $sql="SELECT p.ID,p.post_type,p.post_status,p.post_password,p.post_author,p.post_date,p.post_date_gmt,p.post_modified_gmt,p.post_name,$text FROM $table p WHERE p.post_type='weact_page' AND p.post_name=%s AND BINARY p.post_name=%s AND p.post_status='publish' AND p.post_password='' AND p.post_date_gmt>='1000-01-01 00:00:00' AND p.post_date_gmt<=UTC_TIMESTAMP() LIMIT 2";
        $rows=self::rows($wpdb->prepare($sql,$slug,$slug));
        if(!$rows)return self::error('NOT_FOUND',404);if(count($rows)!==1)self::fail();$row=$rows[0];
        if(!is_array($row)||count($row)!==count(self::FIELDS)||array_diff(array_keys($row),self::FIELDS))self::fail();
        if(($row['post_type']??null)!=='weact_page'||($row['post_name']??null)!==$slug||($row['post_status']??null)!=='publish'||($row['post_password']??null)!=='')return self::error('NOT_FOUND',404);
        if(!in_array($row['text_oversized']??null,[0,'0'],true))self::fail();
        $id=self::integer($row['ID']);self::integer($row['post_author'],true);
        $post=new \WP_Post((object)array_replace($row,['ID'=>$id]));if(!Cms::isPublicPost($post))return self::error('NOT_FOUND',404);
        self::iso($row['post_date']);self::iso($row['post_date_gmt']);self::iso($row['post_modified_gmt']);
        foreach($caps as$field=>$bound)if(!is_string($row[$field])||strlen($row[$field])>$bound||!preg_match('//u',$row[$field]))self::fail();
        return$row;
    }
    private static function metadata(int $id): array {
        global $wpdb;$table=$wpdb->prefix.'postmeta';$safe='bounds.row_count<=1000 AND bounds.total_bytes<=6291456 AND bounds.largest_value<=2097152';
        $sql="SELECT m.meta_id,CASE WHEN $safe THEN m.meta_key ELSE NULL END meta_key,CASE WHEN $safe THEN m.meta_value ELSE NULL END meta_value,NOT ($safe) meta_oversized FROM $table m CROSS JOIN (SELECT COUNT(*) row_count,COALESCE(SUM(OCTET_LENGTH(meta_key)+OCTET_LENGTH(meta_value)),0) total_bytes,COALESCE(MAX(OCTET_LENGTH(meta_value)),0) largest_value FROM $table WHERE post_id=%d) bounds WHERE m.post_id=%d ORDER BY m.meta_id LIMIT 1001";
        $rows=self::rows($wpdb->prepare($sql,$id,$id));$size=0;$last=0;if(count($rows)>1000)self::fail();
        foreach($rows as$row){
            if(!is_array($row)||count($row)!==4||array_diff(array_keys($row),['meta_id','meta_key','meta_value','meta_oversized'])||!in_array($row['meta_oversized']??null,[0,'0'],true))self::fail();
            $metaId=self::integer($row['meta_id']);if($metaId<=$last)self::fail();$last=$metaId;
            $key=$row['meta_key'];$value=$row['meta_value'];if(!is_string($key)||strlen($key)>1020||!preg_match('//u',$key)||!is_string($value)||strlen($value)>2097152)self::fail();
            $size+=strlen($key)+strlen($value);if($size>6291456)self::fail();
        }return$rows;
    }
    /** Owner-scoped, complete metadata resolver with the actual page/global subtype defaults.
     * Explicit absence bypasses WordPress's get_post_type SELECT * default lookup.
     */
    private static function metadataFilter(int $id,array $rows): \Closure {
        $cache=[];foreach($rows as$row)$cache[$row['meta_key']][]=$row['meta_value'];
        global $wp_meta_keys;$defaults=[];
        foreach(($wp_meta_keys['post']['weact_page']??[])as$key=>$args)if(is_array($args)&&array_key_exists('default',$args))$defaults[$key]=$args['default'];
        foreach(($wp_meta_keys['post']['']??[])as$key=>$args)if(is_array($args)&&array_key_exists('default',$args))$defaults[$key]=$args['default'];
        return static function($prior,$owner,$key,$single)use($id,$cache,$defaults){
            if($owner!==$id)return$prior;if($key==='')return$single?[$cache]:$cache;
            if(isset($cache[$key]))return array_map('maybe_unserialize',$cache[$key]);
            if(array_key_exists($key,$defaults))return[$defaults[$key]];return$single?['']:[];
        };
    }
    private static function receipt(string $slug,array $query,string $rawQuery,bool $rich): array|\WP_Error {
        if(!in_array($slug,self::SLUGS,true)||$query!==[]||$rawQuery!=='')return self::error('INVALID_REQUEST',400);
        try{
            global $wpdb;if(!preg_match('/^[a-zA-Z0-9_]+$/D',$wpdb->prefix))self::fail();
            $before=self::owner($slug);if($before instanceof \WP_Error)return$before;$id=self::integer($before['ID']);$metadata=self::metadata($id);$filter=self::metadataFilter($id,$metadata);
            add_filter('get_post_metadata',$filter,PHP_INT_MAX,4);
            try{
                $post=new \WP_Post((object)array_replace($before,['ID'=>$id]));$version=CmsBridge::version($post);
                if(!preg_match('/^sha256:[a-f0-9]{64}$/D',$version))self::fail();
                $published=get_post_meta($id,'_weact_cms_imported',true)?(get_post_meta($id,'_weact_source_published_at',true)?:null):$before['post_date_gmt'];
                $publishedAt=self::iso($published);if($publishedAt!==null&&$publishedAt>gmdate('Y-m-d\TH:i:s\Z'))return self::error('NOT_FOUND',404);
                $result=['page'=>$slug,'version'=>$version,'title'=>self::text($before['post_title'],1200,false),'summary'=>self::text($before['post_excerpt'],65536)];
                if($rich)$result+=PublicRichBodyParser::parse($before['post_content']);else$result['bodyText']=self::text($before['post_content'],1048576);
                $result+=['publishedAt'=>$publishedAt,'modifiedAt'=>self::iso($before['post_modified_gmt']),'publication'=>'published'];
                if($result['title']===''||$result['modifiedAt']===null)self::fail();
            }finally{remove_filter('get_post_metadata',$filter,PHP_INT_MAX);}
            $freshMetadata=self::metadata($id);$after=self::owner($slug);if($after instanceof \WP_Error)return$after;
            // No metadata hooks or native resolvers after this final public owner receipt.
            if(serialize($before)!==serialize($after)||serialize($metadata)!==serialize($freshMetadata))return self::error('CONFLICT',409);return$result;
        }catch(\Throwable $error){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function get(string $slug,array $query=[],string $rawQuery=''): array|\WP_Error {return self::receipt($slug,$query,$rawQuery,false);}
    public static function getRich(string $slug,array $query=[],string $rawQuery=''): array|\WP_Error {return self::receipt($slug,$query,$rawQuery,true);}
    public static function register(): void {
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/public-cms/page-bodies/(?P<page>about|volunteer|donate|stories)',[
                'methods'=>'GET','permission_callback'=>static fn($request)=>$request->get_method()==='GET'?true:self::error('METHOD_NOT_ALLOWED',405),
                'callback'=>static function($request){
                    if($request->get_method()!=='GET')return self::error('METHOD_NOT_ALLOWED',405);
                    $value=self::getRich((string)($request->get_url_params()['page']??''),$request->get_query_params(),(string)($_SERVER['QUERY_STRING']??''));if($value instanceof \WP_Error)return$value;
                    $response=new \WP_REST_Response($value);$response->header('Cache-Control','private, no-store');$response->header('X-Content-Type-Options','nosniff');return$response;
                },
            ]);
            register_rest_route('weact/v1','/public-cms/pages/(?P<page>about|volunteer|donate|stories)',[
            'methods'=>'GET','permission_callback'=>static fn($request)=>$request->get_method()==='GET'?true:self::error('METHOD_NOT_ALLOWED',405),
            'callback'=>static function($request){
                if($request->get_method()!=='GET')return self::error('METHOD_NOT_ALLOWED',405);
                $value=self::get((string)($request->get_url_params()['page']??''),$request->get_query_params(),(string)($_SERVER['QUERY_STRING']??''));if($value instanceof \WP_Error)return$value;
                $response=new \WP_REST_Response($value);$response->header('Cache-Control','private, no-store');$response->header('X-Content-Type-Options','nosniff');return$response;
            },
        ]);});
    }
}
