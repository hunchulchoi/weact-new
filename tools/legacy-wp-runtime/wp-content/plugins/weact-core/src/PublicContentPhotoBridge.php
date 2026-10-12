<?php
declare(strict_types=1);
namespace Weact;

/** Public selected-photo identities only. Native helpers decide selection/reference/publication. */
final class PublicContentPhotoBridge
{
    private const UUID='/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D';
    private const KEYS=['_thumbnail_id','_weact_cms_media','_weact_cms_media_fenced','_wp_attached_file','_wp_attachment_image_alt'];
    private static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,'공개 사진 정보를 불러오지 못했습니다.',['status'=>$status]);}
    private static function failed(): never {throw new \RuntimeException('Public photo unavailable');}
    private static function integer($v): int {if((!is_int($v)&&!is_string($v))||!preg_match('/^[1-9][0-9]*$/D',(string)$v)||strlen((string)$v)>16||strlen((string)$v)===16&&strcmp((string)$v,'9007199254740991')>0)self::failed();return(int)$v;}
    private static function rows(string $sql): array {global$wpdb;$wpdb->last_error='';$rows=$wpdb->get_results($sql,ARRAY_A);if(!is_array($rows)||$wpdb->last_error!=='')self::failed();return$rows;}
    private static function owner(string $uuid): array|\WP_Error {
        global$wpdb;$p=$wpdb->prefix;
        $limits=['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576];$cols=[];$tests=[];
        foreach($limits as$key=>$limit){$test="OCTET_LENGTH(COALESCE(p.$key,''))>$limit";$cols[]="CASE WHEN $test THEN NULL ELSE p.$key END $key";$tests[]=$test;}
        $rows=self::rows($wpdb->prepare("SELECT p.ID,p.post_type,p.post_status,p.post_password,p.post_author,p.post_date,p.post_date_gmt,p.post_modified_gmt,p.post_name,".implode(',',$cols).',('.implode(' OR ',$tests).") text_oversized FROM {$p}posts p JOIN {$p}postmeta identity ON identity.post_id=p.ID AND identity.meta_key='_weact_public_id' AND BINARY identity.meta_key='_weact_public_id' JOIN {$p}weact_contents c ON c.public_id=identity.meta_value AND BINARY c.public_id=BINARY identity.meta_value AND BINARY c.author_ref=BINARY CONCAT('wp:',p.post_author) WHERE identity.meta_value=%s AND BINARY identity.meta_value=%s AND c.public_id=%s AND c.publication_status='published' AND c.deleted_at IS NULL AND c.kind IN ('story','notice','report') AND COALESCE(c.source_published_at,c.created_at)<=UTC_TIMESTAMP(6) LIMIT 2",$uuid,$uuid,$uuid));
        if(!$rows)return self::error('NOT_FOUND',404);if(count($rows)!==1)self::failed();$row=$rows[0];self::integer($row['ID']??null);self::integer($row['post_author']??null);
        if(!in_array($row['text_oversized']??0,[0,'0'],true))self::failed();foreach($limits as$key=>$limit)if(!is_string($row[$key]??null)||strlen($row[$key])>$limit||!preg_match('//u',$row[$key]))self::failed();
        $post=new \WP_Post((object)array_replace($row,['ID'=>self::integer($row['ID'])]));if($post->post_type!=='weact_story'||!Cms::isPublicPost($post))return self::error('NOT_FOUND',404);return$row;
    }
    private static function attachment(int $id): array|\WP_Error {
        global$wpdb;$rows=self::rows($wpdb->prepare("SELECT ID,post_type,post_status,post_parent,post_author,post_mime_type FROM {$wpdb->prefix}posts WHERE ID=%d LIMIT 2",$id));
        if(!$rows)return self::error('NOT_FOUND',404);if(count($rows)!==1||self::integer($rows[0]['ID']??null)!==$id)self::failed();$row=$rows[0];if(($row['post_type']??null)!=='attachment'||($row['post_status']??null)==='trash')return self::error('NOT_FOUND',404);return$row;
    }
    /** Direct bounded fixed-key metadata reads; native fresh() cannot trigger an all-meta cache load. */
    private static function rawMeta(int $id,string $key): ?string {
        global$wpdb;$limit=$key==='_wp_attachment_image_alt'?8192:65536;
        $rows=self::rows($wpdb->prepare("SELECT meta_id,CASE WHEN OCTET_LENGTH(meta_value)>$limit THEN NULL ELSE meta_value END meta_value,(OCTET_LENGTH(meta_value)>$limit) meta_oversized FROM {$wpdb->prefix}postmeta WHERE post_id=%d AND BINARY meta_key=%s ORDER BY meta_id LIMIT 2",$id,$key));
        if(count($rows)>1)self::failed();if(!$rows)return null;$row=$rows[0];self::integer($row['meta_id']??null);$value=$row['meta_value']??null;if(!in_array($row['meta_oversized']??null,[0,'0'],true)||!is_string($value)||strlen($value)>$limit||!preg_match('//u',$value))self::failed();return$value;
    }
    private static function decode(?string $raw){
        if($raw===null)return'';
        if($raw==='N;'||preg_match('/^[abisOdC]:/',$raw)){
            $decoded=@unserialize($raw,['allowed_classes'=>false,'max_depth'=>32]);if($decoded===false&&$raw!=='b:0;')self::failed();
            $walk=static function($v)use(&$walk):void {if(is_object($v)||is_resource($v))self::failed();if(is_array($v))foreach($v as$item)$walk($item);};$walk($decoded);return$decoded;
        }return$raw;
    }
    private static function parse(array $image,int $owner,string $variant): array {
        $url=$image['url']??null;$home=home_url('/');$origin=parse_url($home);if(!is_array($origin)||($origin['scheme']??null)!=='https'||!is_string($origin['host']??null)||isset($origin['user'])||isset($origin['pass'])||isset($origin['query'])||isset($origin['fragment']))self::failed();
        $base='https://'.$origin['host'].(isset($origin['port'])?':'.$origin['port']:'');$pattern='#^'.preg_quote($base,'#').'/wp-json/weact/v1/cms-media/([1-9][0-9]*)/([1-9][0-9]*)/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})/v([1-9][0-9]*)/([a-f0-9]{64})/(card_320|card_640)\.webp$#D';
        if(!is_string($url)||!preg_match($pattern,$url,$m)||self::integer($m[1])!==$owner||$m[6]!==$variant)self::failed();
        return ['owner'=>$owner,'attachment'=>self::integer($m[2]),'uuid'=>$m[3],'assetVersion'=>self::integer($m[4]),'sha'=>$m[5]];
    }
    private static function image(array $identity,array $image,$manifest,string $variant): array {
        if(!is_array($manifest)||($manifest['uuid']??null)!==$identity['uuid']||($manifest['version']??null)!==$identity['assetVersion'])self::failed();
        foreach(['card_320','card_640','detail_960','detail_1600']as$name){$v=$manifest['variants'][$name]??null;
            if(!is_array($v)||($v['key']??null)!=="cms/derivatives/{$identity['uuid']}/v{$identity['assetVersion']}/".ImageProcessor::VERSION."/$name.webp"||($v['mime']??null)!=='image/webp'||!is_string($v['sha256']??null)||!preg_match('/^[a-f0-9]{64}$/D',$v['sha256'])||!is_int($v['width']??null)||!is_int($v['height']??null)||$v['width']<1||$v['width']>1600||$v['height']<1||$v['height']>16384||$v['width']*$v['height']>40000000||!is_int($v['bytes']??null)||$v['bytes']<12||$v['bytes']>ImageProcessor::LIMIT)self::failed();
        }
        $v=$manifest['variants'][$variant];$max=$variant==='card_320'?320:640;$alt=$image['alt']??null;
        if($v['sha256']!==$identity['sha']||$v['width']>$max||($image['width']??null)!==$v['width']||($image['height']??null)!==$v['height']||!is_string($alt)||strlen($alt)>2000||!preg_match('//u',$alt)||preg_match_all('/./us',$alt)>500||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$alt))self::failed();
        return ['width'=>$v['width'],'height'=>$v['height'],'byteSize'=>$v['bytes'],'alt'=>$alt,'variant'=>$variant];
    }
    private static function doc(string $uuid): array|\WP_Error {
        $v=PublicContentBridge::get($uuid);if($v instanceof \WP_Error)return$v;if(!is_array($v)||($v['publicId']??null)!==$uuid||!is_string($v['version']??null)||!preg_match('/^sha256:[a-f0-9]{64}$/D',$v['version']))self::failed();return$v;
    }
    private static function rawQuery(string $raw,array $query): bool {
        if(strlen($raw)>128||str_contains($raw,'&')||substr_count($raw,'=')!==1||preg_match('/%(?![a-fA-F0-9]{2})/',$raw))return false;[$key,$value]=array_map('urldecode',explode('=',$raw,2));return $key==='variant'&&preg_match('//u',$value)&&['variant'=>$value]===$query;
    }
    public static function get(string $uuid,array $query,?string $rawQuery=null): array|\WP_Error {
        if($rawQuery!==null&&!self::rawQuery($rawQuery,$query))return self::error('INVALID_REQUEST',400);
        if(!preg_match(self::UUID,$uuid)||count($query)!==1||array_keys($query)!==['variant']||!is_string($query['variant'])||!in_array($query['variant'],['card_320','card_640'],true))return self::error('INVALID_REQUEST',400);
        $filter=null;
        try{
            global$wpdb;if(!preg_match('/^[a-zA-Z0-9_]+$/D',$wpdb->prefix))self::failed();$doc=self::doc($uuid);if($doc instanceof \WP_Error)return$doc;$owner=self::owner($uuid);if($owner instanceof \WP_Error)return$owner;$ownerId=self::integer($owner['ID']);$variant=$query['variant'];$seen=[];$ids=[];$fault=null;
            $filter=static function($value,$id,$key,$single)use(&$seen,&$ids,&$fault){
                try{$id=self::integer($id);if(!in_array($key,self::KEYS,true))return$value;$ids[$id]=true;if(count($ids)>3)self::failed();$raw=self::rawMeta($id,$key);
                    if(array_key_exists($key,$seen[$id]??[])&&$seen[$id][$key]!==$raw){$fault=self::error($key==='_weact_cms_media_fenced'&&$raw!==null&&$raw!==''?'NOT_FOUND':'CONFLICT',$key==='_weact_cms_media_fenced'&&$raw!==null&&$raw!==''?404:409);self::failed();}
                    $seen[$id][$key]=$raw;$decoded=self::decode($raw);return$single?[$decoded]:($raw===null?[]:[$decoded]);
                }catch(\Throwable $e){$fault??=self::error('SOURCE_UNAVAILABLE',503);throw$e;}
            };
            add_filter('get_post_metadata',$filter,PHP_INT_MAX,4);
            $assets=[];
            $resolver=static function(int $attachment,int $postId,string $name)use($uuid,$owner,$ownerId,&$fault,&$assets):?array {
                if($fault!==null)return null;
                try{
                    if($postId!==$ownerId)self::failed();$current=self::owner($uuid);if($current instanceof \WP_Error){$fault=$current;return null;}
                    if(serialize($current)!==serialize($owner)){$fault=self::error('CONFLICT',409);return null;}
                    $asset=self::attachment($attachment);if($asset instanceof \WP_Error)return null;
                    if(isset($assets[$attachment])&&serialize($assets[$attachment])!==serialize($asset)){$fault=self::error('CONFLICT',409);return null;}$assets[$attachment]=$asset;
                    return CmsMedia::publicImageFromSnapshots(new \WP_Post((object)array_replace($current,['ID'=>$ownerId,'filter'=>'raw'])),new \WP_Post((object)array_replace($asset,['ID'=>$attachment,'filter'=>'raw'])),$name);
                }catch(\Throwable $e){$fault??=self::error('SOURCE_UNAVAILABLE',503);return null;}
            };
            $image=Cms::storyImage(new \WP_Post((object)array_replace($owner,['ID'=>$ownerId,'filter'=>'raw'])),$variant,$resolver);if($fault)return$fault;if($image===null)return self::error('NOT_FOUND',404);
            $identity=self::parse($image,$ownerId,$variant);$id=$identity['attachment'];$asset=self::attachment($id);if($asset instanceof \WP_Error)return$asset;if(!isset($assets[$id])||serialize($asset)!==serialize($assets[$id]))return self::error('CONFLICT',409);
            $manifest=get_post_meta($id,CmsMedia::META,true);$shape=self::image($identity,$image,$manifest,$variant);
            $again=$resolver($id,$ownerId,$variant);if($fault)return$fault;if($again===null)return self::error('NOT_FOUND',404);if(serialize($again)!==serialize($image))return self::error('CONFLICT',409);
            remove_filter('get_post_metadata',$filter,PHP_INT_MAX);$filter=null;
            $after=self::doc($uuid);if($after instanceof \WP_Error)return$after;if(serialize($doc)!==serialize($after))return self::error('CONFLICT',409);
            // Hooks above may mutate metadata or native rows. The final receipts below have no metadata callbacks.
            foreach($seen as$postId=>$fields)foreach($fields as$key=>$raw){$current=self::rawMeta((int)$postId,$key);if($current!==$raw)return self::error($key==='_weact_cms_media_fenced'&&$current!==null&&$current!==''?'NOT_FOUND':'CONFLICT',$key==='_weact_cms_media_fenced'&&$current!==null&&$current!==''?404:409);}
            $assetAfter=self::attachment($id);if($assetAfter instanceof \WP_Error)return$assetAfter;if(serialize($asset)!==serialize($assetAfter))return self::error('CONFLICT',409);
            $ownerAfter=self::owner($uuid);if($ownerAfter instanceof \WP_Error)return$ownerAfter;if(serialize($owner)!==serialize($ownerAfter))return self::error('CONFLICT',409);
            return ['publicId'=>$uuid,'documentVersion'=>$doc['version']]+$identity+$shape;
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
        finally{if($filter!==null)remove_filter('get_post_metadata',$filter,PHP_INT_MAX);}
    }
    public static function register(): void {
        add_action('rest_api_init',static function(){register_rest_route('weact/v1','/public-cms/contents/(?P<uuid>[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})/photo',[
            'methods'=>'GET','permission_callback'=>static fn($request)=>$request->get_method()==='GET'?true:self::error('METHOD_NOT_ALLOWED',405),
            'callback'=>static function($request){$v=self::get((string)($request->get_url_params()['uuid']??''),$request->get_query_params(),isset($_SERVER['QUERY_STRING'])?(string)$_SERVER['QUERY_STRING']:null);if($v instanceof \WP_Error)return$v;$r=new \WP_REST_Response($v);$r->header('Cache-Control','private, no-store');$r->header('X-Content-Type-Options','nosniff');return$r;},
        ]);});
    }
}
