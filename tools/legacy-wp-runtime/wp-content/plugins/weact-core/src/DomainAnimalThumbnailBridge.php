<?php
declare(strict_types=1);
namespace Weact;

/** Read-only linked card metadata. Every item shares fresh actor/owner/link fences. */
final class DomainAnimalThumbnailBridge
{
    private const UUID='/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D';
    private static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,'개체 사진을 불러올 수 없습니다.',['status'=>$status]);}
    private static function headers(): array {return['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff'];}
    private static function response(array|\WP_Error $v): \WP_REST_Response {return $v instanceof \WP_Error?new \WP_REST_Response(['code'=>$v->get_error_code()],$v->get_error_data()['status'],self::headers()):new \WP_REST_Response($v,200,self::headers());}
    private static function integer(mixed $value,int $max=9007199254740991,bool $zero=false): int {
        if((!is_int($value)&&(!is_string($value)||preg_match($zero?'/^(?:0|[1-9][0-9]{0,15})$/D':'/^[1-9][0-9]{0,15}$/D',$value)!==1))||(int)$value<($zero?0:1)||(int)$value>$max)throw new \RuntimeException();return(int)$value;
    }
    private static function authority(array $session): array {$actor=$session['actor']['id'];$u=get_userdata($actor);if(!$u instanceof \WP_User)throw new \RuntimeException();return['id'=>$actor,'role'=>weact_role(),'roles'=>$u->roles,'caps'=>$u->allcaps];}
    private static function fence(array $before): true|\WP_Error {$s=DomainAnimalBridge::session();if($s instanceof \WP_Error)return$s;return self::authority($s)===$before?true:self::error('FORBIDDEN',403);}
    private static function owners(array $query): array|\WP_Error {
        if(array_keys($query)!==['owners']||!is_string($query['owners'])||strlen($query['owners'])>8192||!mb_check_encoding($query['owners'],'UTF-8'))return self::error('INVALID_REQUEST',400);
        try{
            $raw=$query['owners'];$values=json_decode($raw,false,4,JSON_THROW_ON_ERROR|JSON_BIGINT_AS_STRING);if(!is_array($values)||count($values)<1||count($values)>24)return self::error('INVALID_REQUEST',400);
            // Duplicate keys are scoped to each object, including escaped aliases.
            $stack=[];for($i=0,$length=strlen($raw);$i<$length;$i++){
                $c=$raw[$i];if($c==='{'||$c==='['){$stack[]=$c==='{'?[]:null;continue;}if($c==='}'||$c===']'){array_pop($stack);continue;}if($c!=='"')continue;
                $start=$i;for(++$i;$i<$length;$i++){if($raw[$i]==='\\'){++$i;continue;}if($raw[$i]==='"')break;}
                $next=$i+1;while($next<$length&&str_contains(" \t\r\n",$raw[$next]))++$next;
                $last=count($stack)-1;if(($raw[$next]??null)===':'&&$last>=0&&is_array($stack[$last])){$key=json_decode(substr($raw,$start,$i-$start+1),false,2,JSON_THROW_ON_ERROR);if(isset($stack[$last][$key]))return self::error('INVALID_REQUEST',400);$stack[$last][$key]=true;}
            }
            $owners=[];$seen=[];foreach($values as$v){if(!$v instanceof \stdClass)return self::error('INVALID_REQUEST',400);$keys=array_keys((array)$v);sort($keys);
                if($keys!==['id','version']||!is_string($v->id)||preg_match(self::UUID,$v->id)!==1||!is_int($v->version)||$v->version<1||$v->version>9007199254740991||isset($seen[$v->id]))return self::error('INVALID_REQUEST',400);
                $seen[$v->id]=true;$owners[]=['id'=>$v->id,'version'=>$v->version];
            }return$owners;
        }catch(\Throwable $e){return self::error('INVALID_REQUEST',400);}
    }
    private static function owner(Repository $repo,array $target,array $authority): array|\WP_Error {
        global $wpdb;$r=$repo->get($target['id']);if(($wpdb->last_error??'')!=='')throw new \RuntimeException();$fence=self::fence($authority);if($fence instanceof \WP_Error)return$fence;
        if(!$r||!Policy::canRead($authority['role'],$r))return self::error('NOT_FOUND',404);
        if(($r['public_id']??null)!==$target['id']||!is_int($r['id']??null)||$r['id']<1)throw new \RuntimeException();if(self::integer($r['version']??null)!==$target['version'])return self::error('CONFLICT',409);return$r;
    }
    private static function manifest(array $r,string $asset,int $version,string $variant): array {
        $internal=self::integer($r['derivative_id']??null);if(self::integer($r['derivative_version']??null)!==$version||($r['mime_type']??null)!=='image/webp'||!is_string($r['sha256']??null)||preg_match('/^[a-f0-9]{64}$/D',$r['sha256'])!==1)throw new \RuntimeException();
        $key=$r['object_key']??null;$pattern='~^derivatives/'.preg_quote($asset,'~').'/v'.$version.'/webp-v[1-9][0-9]{0,5}/'.preg_quote($variant,'~').'\.webp$~D';if(!is_string($key)||preg_match($pattern,$key)!==1)throw new \RuntimeException();
        $card=$variant==='card_320';$width=self::integer($r['width_px']??null,$card?320:960);$height=self::integer($r['height_px']??null,$card?320:16384);$size=self::integer($r['byte_size']??null,20971520);
        if($size<12||$width*$height>40000000||($card&&$width!==$height))throw new \RuntimeException();return['sha'=>$r['sha256'],'width'=>$width,'height'=>$height,'byteSize'=>$size];
    }
    private static function thumbnail(array $rows): ?array {
        if(count($rows)>80)throw new \RuntimeException();$groups=[];$lastAsset=null;$lastPosition=-1;$identities=[];$derivatives=[];
        foreach($rows as$r){if(!is_array($r)||!is_string($r['asset_public_id']??null)||preg_match(self::UUID,$r['asset_public_id'])!==1)throw new \RuntimeException();
            $asset=$r['asset_public_id'];$version=self::integer($r['asset_version']??null);$position=self::integer($r['position']??null,1000000,true);$internal=self::integer($r['asset_id']??null);$processing=$r['processing_status']??null;$rights=$r['rights_status']??null;$alt=$r['alt_text']??null;
            if(!in_array($processing,['pending','processing','ready','failed','quarantined','deleted'],true)||!in_array($rights,['pending','authorized','self_created','rejected'],true)||($alt!==null&&(!is_string($alt)||!mb_check_encoding($alt,'UTF-8')||strlen($alt)>2000||mb_strlen($alt,'UTF-8')>500||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$alt))))throw new \RuntimeException();
            $identity=[$internal,$version,$position,$processing,$rights,$alt];if(!isset($groups[$asset])){if(count($groups)>=40||$position<=$lastPosition)throw new \RuntimeException();$lastPosition=$position;$lastAsset=$asset;$identities[$asset]=$identity;$groups[$asset]=['assetId'=>$asset,'assetVersion'=>$version,'alt'=>$alt,'eligible'=>$processing==='ready'&&in_array($rights,['authorized','self_created'],true),'variants'=>[]];}
            elseif($lastAsset!==$asset||$identities[$asset]!==$identity)throw new \RuntimeException();
            $variant=$r['variant']??null;if($variant!==null&&!in_array($variant,['card_320','detail_960'],true))throw new \RuntimeException();if(!$groups[$asset]['eligible']||$variant===null)continue;
            $manifest=self::manifest($r,$asset,$version,$variant);$derivative=self::integer($r['derivative_id']);if(isset($groups[$asset]['variants'][$variant])||isset($derivatives[$derivative]))throw new \RuntimeException();$derivatives[$derivative]=true;$groups[$asset]['variants'][$variant]=$manifest;
        }
        foreach($groups as$g)if($g['eligible']&&isset($g['variants']['card_320']))return['assetId'=>$g['assetId'],'assetVersion'=>$g['assetVersion'],'alt'=>$g['alt'],'manifest'=>$g['variants']['card_320']];return null;
    }
    public static function listing(array $query=[]): array|\WP_Error {
        try{
            $session=DomainAnimalBridge::session();if($session instanceof \WP_Error)return$session;$authority=self::authority($session);$targets=self::owners($query);if($targets instanceof \WP_Error)return$targets;
            global $wpdb;$repo=new Repository($wpdb);$owners=[];$photos=[];$items=[];
            foreach($targets as$t){$owner=self::owner($repo,$t,$authority);if($owner instanceof \WP_Error)return$owner;$owners[$t['id']]=$owner;}
            foreach($targets as$t){$rows=$repo->photoRows($owners[$t['id']],$authority['role']);if(($wpdb->last_error??'')!=='')throw new \RuntimeException();$fence=self::fence($authority);if($fence instanceof \WP_Error)return$fence;$photos[$t['id']]=$rows;$items[]=['id'=>$t['id'],'version'=>$t['version'],'thumbnail'=>self::thumbnail($rows)];}
            // Re-read the whole batch, then close owner fences once more after its final links read.
            foreach($targets as$t){$current=self::owner($repo,$t,$authority);if($current instanceof \WP_Error)return$current;if($current!==$owners[$t['id']])return self::error('CONFLICT',409);
                $rows=$repo->photoRows($current,$authority['role']);if(($wpdb->last_error??'')!=='')throw new \RuntimeException();$fence=self::fence($authority);if($fence instanceof \WP_Error)return$fence;if($rows!==$photos[$t['id']])return self::error('CONFLICT',409);}
            foreach($targets as$t){$current=self::owner($repo,$t,$authority);if($current instanceof \WP_Error)return$current;if($current!==$owners[$t['id']])return self::error('CONFLICT',409);}
            $fence=self::fence($authority);if($fence instanceof \WP_Error)return$fence;return['items'=>$items];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function register(): void {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        add_filter('rest_post_dispatch',static function($response,$server,$request){if(preg_match('#^/weact/v1/next-cms/animal-thumbnails/?$#D',$request->get_route()))foreach(self::headers()as$k=>$v)$response->header($k,$v);return$response;},10,3);
        add_action('rest_api_init',static function(){register_rest_route('weact/v1','/next-cms/animal-thumbnails',['methods'=>'GET','permission_callback'=>[DomainAnimalBridge::class,'permission'],'callback'=>static function($request){if($request->get_method()!=='GET'){$r=self::response(self::error('INVALID_REQUEST',405));$r->header('Allow','GET');return$r;}return self::response(self::listing($request->get_query_params()));}]);});
    }
}
