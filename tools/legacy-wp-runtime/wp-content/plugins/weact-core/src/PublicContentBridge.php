<?php
declare(strict_types=1);
namespace Weact;

/** Anonymous text receipt. No renderer, shortcodes, media or storage operations. */
final class PublicContentBridge
{
    private const UUID='/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D';
    private static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,'공개 글을 불러오지 못했습니다.',['status'=>$status]);}
    private static function failed(): never {throw new \RuntimeException('Public content unavailable');}
    private static function rows(string $query): array {global $wpdb;$wpdb->last_error='';$rows=$wpdb->get_results($query,ARRAY_A);if(!is_array($rows)||$wpdb->last_error!=='')self::failed();return$rows;}
    /** Refuse oversized text without transferring an unbounded LONGTEXT value. */
    private static function boundedText(string $alias,array $fields): string {
        $columns=[];$tests=[];foreach($fields as$name=>$bound){$column=$alias.'.'.$name;$test="OCTET_LENGTH(COALESCE($column,''))>$bound";$columns[]="CASE WHEN $test THEN NULL ELSE $column END $name";$tests[]=$test;}
        return implode(',',$columns).',('.implode(' OR ',$tests).') text_oversized';
    }
    private static function bounds(array $row): void {if(!in_array($row['text_oversized']??0,[0,'0'],true))self::failed();}
    private static function integer($value): int {if((!is_int($value)&&!is_string($value))||!preg_match('/^[1-9][0-9]*$/D',(string)$value)||strlen((string)$value)>16||strlen((string)$value)===16&&strcmp((string)$value,'9007199254740991')>0)self::failed();return(int)$value;}
    private static function iso($value): ?string {
        if($value===null)return null;if(!is_string($value)||!preg_match('/^([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.([0-9]{1,6}))?$/D',$value,$m)||substr($value,0,4)==='0000')self::failed();
        $d=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$m[1],new \DateTimeZone('UTC'));$errors=\DateTimeImmutable::getLastErrors();if(!$d||$errors&&($errors['error_count']||$errors['warning_count'])||$d->format('Y-m-d H:i:s')!==$m[1])self::failed();return$d->format('Y-m-d\TH:i:s\Z');
    }
    private static function text($raw,int $bound,bool $multiline=true): string {
        if($raw===null)$raw='';if(!is_string($raw)||strlen($raw)>$bound||!preg_match('//u',$raw))self::failed();
        $raw=preg_replace('#<(script|style)\b[^>]*>.*?(?:</\1\s*>|$)#si','',$raw)??'';
        $raw=preg_replace('#</(?:td|th)\s*>#i',"\t",$raw)??'';
        $raw=preg_replace('#<br\s*/?>|</(?:p|div|li|h[1-6]|figcaption|tr)\s*>#i',"\n",$raw)??'';
        $raw=preg_replace('/\t+\n/',"\n",$raw)??'';
        $text=trim(preg_replace('/\n{3,}/',"\n\n",html_entity_decode(strip_tags($raw),ENT_QUOTES|ENT_HTML5,'UTF-8'))??'');
        if(strlen($text)>$bound||!preg_match('//u',$text)||preg_match($multiline?'/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/':'/[\x00-\x1f\x7f]/',$text))self::failed();return$text;
    }
    /** Same-statement aggregate guards prevent even many medium values from exceeding the envelope. */
    private static function metadata(string $table,int $id): array {
        global $wpdb;
        $safe="bounds.row_count<=1000 AND bounds.total_bytes<=6291456 AND bounds.largest_value<=2097152";
        $sql="SELECT m.meta_id,CASE WHEN $safe THEN m.meta_key ELSE NULL END meta_key,CASE WHEN $safe THEN m.meta_value ELSE NULL END meta_value,NOT ($safe) meta_oversized FROM $table m CROSS JOIN (SELECT COUNT(*) row_count,COALESCE(SUM(OCTET_LENGTH(meta_key)+OCTET_LENGTH(meta_value)),0) total_bytes,COALESCE(MAX(OCTET_LENGTH(meta_value)),0) largest_value FROM $table WHERE post_id=%d) bounds WHERE m.post_id=%d ORDER BY m.meta_id LIMIT 1001";
        $rows=self::rows($wpdb->prepare($sql,$id,$id));$size=0;$cache=[];if(count($rows)>1000)self::failed();
        foreach($rows as$row){if(($row['meta_oversized']??null)!=='0'&&($row['meta_oversized']??null)!==0)self::failed();self::integer($row['meta_id']??null);
            $key=$row['meta_key']??null;$value=$row['meta_value']??null;if(!is_string($key)||!is_string($value)||strlen($key)>1020||strlen($value)>2097152||!preg_match('//u',$key))self::failed();
            $size+=strlen($key)+strlen($value);if($size>6291456)self::failed();$cache[$key][]=$value;
        }
        // WP get_post_meta normally primes ALL metadata. Prime only this bounded complete receipt instead.
        wp_cache_delete($id,'posts');wp_cache_delete($id,'post_meta');if(!wp_cache_set($id,$cache,'post_meta'))self::failed();return$rows;
    }
    /** @internal Resolve only a validated complete raw metadata snapshot. Native
     * subtype defaults are preserved without get_post_type loading SELECT *.
     * The caller must install and remove this owner-scoped filter in finally.
     */
    public static function metadataFilter(int $id,array $rows): \Closure {
        if($id<1)self::failed();$cache=[];
        foreach($rows as$row){if(!is_array($row)||!is_string($row['meta_key']??null)||!is_string($row['meta_value']??null))self::failed();$cache[$row['meta_key']][]=$row['meta_value'];}
        global $wp_meta_keys;$defaults=[];
        foreach(($wp_meta_keys['post']['weact_story']??[]) as$key=>$args)if(is_array($args)&&array_key_exists('default',$args))$defaults[$key]=$args['default'];
        foreach(($wp_meta_keys['post']['']??[]) as$key=>$args)if(is_array($args)&&array_key_exists('default',$args))$defaults[$key]=$args['default'];
        return static function($prior,$owner,$key,$single)use($id,$cache,$defaults){
            if($owner!==$id)return$prior;
            if($key==='')return$single?[$cache]:$cache;
            if(isset($cache[$key]))return array_map('maybe_unserialize',$cache[$key]);
            if(array_key_exists($key,$defaults))return[$defaults[$key]];
            return$single?['']:[];
        };
    }
    private static function snapshot(string $uuid): array|\WP_Error {
        global $wpdb;if(!preg_match('/^[a-zA-Z0-9_]+$/D',$wpdb->prefix))self::failed();$p=$wpdb->prefix;$contents=$p.'weact_contents';$posts=$p.'posts';$meta=$p.'postmeta';
        // Exactly the existing Contents public policy; native ownership is additionally checked below.
        $where="(c.author_ref IS NULL OR c.author_ref NOT LIKE 'wp:%' OR EXISTS (SELECT 1 FROM $posts native JOIN $meta identity ON identity.post_id=native.ID AND identity.meta_key='_weact_public_id' AND identity.meta_value=c.public_id WHERE native.post_type='weact_story' AND native.post_status='publish' AND native.post_password='' AND native.post_date_gmt>'0000-00-00 00:00:00' AND native.post_date_gmt<=UTC_TIMESTAMP())) AND c.publication_status='published' AND c.deleted_at IS NULL AND c.kind IN ('story','notice','report') AND COALESCE(c.source_published_at,c.created_at)<=UTC_TIMESTAMP(6)";
        $text=self::boundedText('c',['title'=>1200,'summary'=>65536,'body_html'=>1048576]);
        $rows=self::rows($wpdb->prepare("SELECT c.id,c.public_id,c.kind,c.category_id,c.slug,c.publication_status,c.author_ref,c.source_published_at,c.created_at,c.updated_at,c.deleted_at,c.version,$text,category.code category_code FROM $contents c LEFT JOIN {$p}weact_content_categories category ON category.id=c.category_id WHERE $where AND c.public_id=%s AND BINARY c.public_id=%s LIMIT 2",$uuid,$uuid));
        if(!$rows)return self::error('NOT_FOUND',404);if(count($rows)!==1)self::failed();$row=$rows[0];
        if(($row['public_id']??null)!==$uuid||!in_array($row['kind']??null,['story','notice','report'],true))self::failed();
        if(($row['publication_status']??null)!=='published'||($row['deleted_at']??null)!==null)return self::error('NOT_FOUND',404);
        self::bounds($row);
        self::integer($row['id']??null);self::integer($row['version']??null);$authority=self::iso($row['source_published_at']??$row['created_at']??null);if(!$authority||$authority>gmdate('Y-m-d\TH:i:s\Z'))return self::error('NOT_FOUND',404);
        $author=$row['author_ref']??null;if($author!==null&&!is_string($author))self::failed();
        $native=null;$metadata=[];$published=$row['source_published_at']??null;$version='sha256:'.hash('sha256',serialize($row));$category=$row['category_code']??null;
        if(is_string($author)&&strncasecmp($author,'wp:',3)===0){
            if(!preg_match('/^wp:[1-9][0-9]*$/D',$author))self::failed();
            $text=self::boundedText('p',['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576]);
            $owners=self::rows($wpdb->prepare("SELECT p.ID,p.post_type,p.post_status,p.post_password,p.post_author,p.post_date,p.post_date_gmt,p.post_modified_gmt,p.post_name,$text FROM $posts p JOIN $meta identity ON identity.post_id=p.ID WHERE identity.meta_key='_weact_public_id' AND BINARY identity.meta_key='_weact_public_id' AND identity.meta_value=%s AND BINARY identity.meta_value=%s LIMIT 2",$uuid,$uuid));
            if(!$owners)return self::error('NOT_FOUND',404);if(count($owners)!==1)self::failed();$native=$owners[0];
            if(($native['post_type']??null)!=='weact_story'||($native['post_status']??null)!=='publish'||($native['post_password']??null)!=='')return self::error('NOT_FOUND',404);
            self::bounds($native);
            if(($native['post_date_gmt']??null)==='0000-00-00 00:00:00')return self::error('NOT_FOUND',404);$date=self::iso($native['post_date_gmt']??null);if(!$date||$date>gmdate('Y-m-d\TH:i:s\Z'))return self::error('NOT_FOUND',404);
            $id=self::integer($native['ID']??null);$owner=self::integer($native['post_author']??null);if($author!=='wp:'.$owner)return self::error('CONFLICT',409);
            $filter=null;try{
                $metadata=self::metadata($meta,$id);$post=new \WP_Post((object)array_replace($native,['ID'=>$id]));
                $filter=self::metadataFilter($id,$metadata);add_filter('get_post_metadata',$filter,PHP_INT_MAX,4);
                if(get_post_meta($id,'_weact_public_id',false)!==[$uuid])self::failed();$category=CmsCategory::category($post);if(CmsCategory::kind($category)!==$row['kind'])return self::error('CONFLICT',409);
                $version=CmsBridge::version($post);if(!preg_match('/^sha256:[a-f0-9]{64}$/D',$version))self::failed();
                $published=get_post_meta($id,'_weact_cms_imported',true)?(get_post_meta($id,'_weact_source_published_at',true)?:null):$native['post_date_gmt'];
                // No metadata or category hooks after this final publication/body/owner receipt.
                $last=self::rows($wpdb->prepare("SELECT p.ID,p.post_type,p.post_status,p.post_password,p.post_author,p.post_date,p.post_date_gmt,p.post_modified_gmt,p.post_name,$text FROM $posts p JOIN $meta identity ON identity.post_id=p.ID WHERE identity.meta_key='_weact_public_id' AND BINARY identity.meta_key='_weact_public_id' AND identity.meta_value=%s AND BINARY identity.meta_value=%s LIMIT 2",$uuid,$uuid));
                if(!$last)return self::error('NOT_FOUND',404);if(count($last)!==1)self::failed();$fresh=$last[0];
                if(($fresh['post_type']??null)!=='weact_story'||($fresh['post_status']??null)!=='publish'||($fresh['post_password']??null)!==''||($fresh['post_date_gmt']??null)==='0000-00-00 00:00:00')return self::error('NOT_FOUND',404);
                self::bounds($fresh);$freshDate=self::iso($fresh['post_date_gmt']??null);if(!$freshDate||$freshDate>gmdate('Y-m-d\TH:i:s\Z'))return self::error('NOT_FOUND',404);
                if(serialize($native)!==serialize($fresh))return self::error('CONFLICT',409);
            }finally{if($filter!==null)remove_filter('get_post_metadata',$filter,PHP_INT_MAX);wp_cache_delete($id,'post_meta');}
        }else{
            if(!is_string($category)||!isset(CmsCategory::TABS[$category])||CmsCategory::kind($category)!==$row['kind'])$category=$row['kind']==='story'?'rescue':$row['kind'];
        }
        return ['row'=>$row,'native'=>$native,'metadata'=>$metadata,'version'=>$version,'category'=>$category,'published'=>$published];
    }
    /** @internal Pure DTO conversion for already validated native batch snapshots.
     * Publication/ownership/identity and before-after receipt checks belong to
     * the caller. This method does not grant authority or perform SQL.
     */
    public static function receiptFromSnapshot(string $uuid,array $snapshot): array|\WP_Error {
        $row=$snapshot['row'];$native=$snapshot['native'];
        $published=$snapshot['published'];
        $result=['publicId'=>$uuid,'version'=>$snapshot['version'],'kind'=>$row['kind'],'category'=>$snapshot['category'],'title'=>self::text($native?$native['post_title']:$row['title'],1200,false),
            'summary'=>self::text($native?$native['post_excerpt']:($row['summary']??null),65536),'bodyText'=>self::text($native?$native['post_content']:($row['body_html']??null),1048576),
            'publishedAt'=>self::iso($published),'modifiedAt'=>self::iso($native?$native['post_modified_gmt']:($row['updated_at']??null)),'publication'=>'published'];
        if($result['title']===''||$result['modifiedAt']===null)self::failed();if($result['publishedAt']!==null&&$result['publishedAt']>gmdate('Y-m-d\TH:i:s\Z'))return self::error('NOT_FOUND',404);
        return $result;
    }
    private static function getReceipt(string $uuid,array $query,string $rawQuery,bool $rich): array|\WP_Error {
        if(!preg_match(self::UUID,$uuid)||$query!==[]||$rawQuery!=='')return self::error('INVALID_REQUEST',400);
        try{
            $before=self::snapshot($uuid);if($before instanceof \WP_Error)return$before;
            $result=self::receiptFromSnapshot($uuid,$before);if($result instanceof \WP_Error)return$result;
            if($rich){
                $raw=$before['native']!==null?$before['native']['post_content']:($before['row']['body_html']??'');
                $body=PublicRichBodyParser::parse($raw);
                $result=['publicId'=>$result['publicId'],'version'=>$result['version'],'kind'=>$result['kind'],'category'=>$result['category'],'title'=>$result['title'],'summary'=>$result['summary']]
                    +$body+['publishedAt'=>$result['publishedAt'],'modifiedAt'=>$result['modifiedAt'],'publication'=>$result['publication']];
            }
            $after=self::snapshot($uuid);if($after instanceof \WP_Error)return$after;
            if(serialize($before)!==serialize($after))return self::error('CONFLICT',409);return$result;
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function get(string $uuid,array $query=[]): array|\WP_Error {return self::getReceipt($uuid,$query,'',false);}
    public static function getRich(string $uuid,array $query=[],string $rawQuery=''): array|\WP_Error {return self::getReceipt($uuid,$query,$rawQuery,true);}
    public static function register(): void {
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/public-cms/content-bodies/(?P<uuid>[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})',[
                'methods'=>'GET','permission_callback'=>static fn($request)=>$request->get_method()==='GET'?true:self::error('METHOD_NOT_ALLOWED',405),
                'callback'=>static function($request){
                    if($request->get_method()!=='GET')return self::error('METHOD_NOT_ALLOWED',405);
                    $value=self::getRich((string)($request->get_url_params()['uuid']??''),$request->get_query_params(),(string)($_SERVER['QUERY_STRING']??''));if($value instanceof \WP_Error)return$value;
                    $response=new \WP_REST_Response($value);$response->header('Cache-Control','private, no-store');$response->header('X-Content-Type-Options','nosniff');return$response;
                },
            ]);
            register_rest_route('weact/v1','/public-cms/contents/(?P<uuid>[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})',[
            'methods'=>'GET','permission_callback'=>static function($request){return $request->get_method()==='GET'?true:self::error('METHOD_NOT_ALLOWED',405);},
            'callback'=>static function($request){$v=self::get((string)($request->get_url_params()['uuid']??''),$request->get_query_params());if($v instanceof \WP_Error)return$v;$response=new \WP_REST_Response($v);$response->header('Cache-Control','private, no-store');$response->header('X-Content-Type-Options','nosniff');return$response;},
        ]);});
    }
}
