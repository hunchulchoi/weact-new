<?php
declare(strict_types=1);
namespace Weact;

/** Authenticated linked-gallery reads. Never serve accepted, unlinked uploads. */
final class DomainAnimalPhotoBridge
{
    private const LIMIT=20971520;
    private const VARIANTS=['card_320','detail_960'];
    private static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,'개체 사진을 불러올 수 없습니다.',['status'=>$status]);}
    private static function headers(): array {return ['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff'];}
    private static function response(array|\WP_Error $data): \WP_REST_Response {return $data instanceof \WP_Error?new \WP_REST_Response(['code'=>$data->get_error_code()],$data->get_error_data()['status'],self::headers()):new \WP_REST_Response($data,200,self::headers());}
    private static function methodNotAllowed(): \WP_REST_Response {$response=self::response(self::error('INVALID_REQUEST',405));$response->header('Allow','GET');return$response;}
    private static function uuid(mixed $id): bool {return is_string($id) && (bool)preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$id);}
    private static function integer(mixed $value,int $max=9007199254740991,bool $zero=false): int
    {
        if((!is_int($value) && (!is_string($value) || !preg_match($zero?'/^(?:0|[1-9][0-9]{0,15})$/D':'/^[1-9][0-9]{0,15}$/D',$value))) || (int)$value<($zero?0:1) || (int)$value>$max)throw new \DomainException();return(int)$value;
    }
    private static function authority(array $session): array {$user=get_userdata($session['actor']['id']);if(!$user instanceof \WP_User)throw new \RuntimeException();return ['id'=>$session['actor']['id'],'role'=>weact_role(),'roles'=>$user->roles,'caps'=>$user->allcaps];}
    private static function fence(array $before): true|\WP_Error {$session=DomainAnimalBridge::session();if($session instanceof \WP_Error)return$session;return self::authority($session)===$before?true:self::error('FORBIDDEN',403);}
    private static function owner(Repository $repo,string $id,int $version,array $authority): array|\WP_Error
    {
        global $wpdb;$row=$repo->get($id);if(!empty($wpdb->last_error))throw new \RuntimeException();$fence=self::fence($authority);if($fence instanceof \WP_Error)return$fence;
        if(!$row || !Policy::canRead($authority['role'],$row))return self::error('NOT_FOUND',404);
        if(($row['public_id']??null)!==$id)throw new \RuntimeException();if(self::integer($row['version']??null)!==$version)return self::error('CONFLICT',409);return$row;
    }
    private static function manifest(array $row,string $asset,int $version): array
    {
        $variant=$row['variant']??null;if(!in_array($variant,self::VARIANTS,true) || self::integer($row['derivative_version']??null)!==$version || !isset($row['derivative_id']) || self::integer($row['derivative_id'])<1 || ($row['mime_type']??null)!=='image/webp' || !is_string($row['sha256']??null) || !preg_match('/^[a-f0-9]{64}$/D',$row['sha256']))throw new \RuntimeException();
        $key=$row['object_key']??null;$pattern='~^derivatives/'.preg_quote($asset,'~').'/v'.$version.'/webp-v[1-9][0-9]{0,5}/'.preg_quote($variant,'~').'\.webp$~D';if(!is_string($key) || !preg_match($pattern,$key))throw new \RuntimeException();
        $width=self::integer($row['width_px']??null,$variant==='card_320'?320:960);$height=self::integer($row['height_px']??null,$variant==='card_320'?320:16384);$size=self::integer($row['byte_size']??null,self::LIMIT);
        if($size<12 || $width*$height>40000000 || ($variant==='card_320' && $width!==$height))throw new \RuntimeException();
        return ['sha'=>$row['sha256'],'width'=>$width,'height'=>$height,'byteSize'=>$size];
    }
    /** Pluck the browser DTO; retain canonical storage descriptors only locally. */
    private static function gallery(array $rows): array
    {
        if(count($rows)>80)throw new \RuntimeException();$items=[];$descriptors=[];$identities=[];$lastPosition=-1;$lastAsset=null;$seenDerivatives=[];
        foreach($rows as$row){
            if(!is_array($row) || !self::uuid($row['asset_public_id']??null))throw new \RuntimeException();$id=$row['asset_public_id'];$version=self::integer($row['asset_version']??null);$internal=self::integer($row['asset_id']??null);$position=self::integer($row['position']??null,1000000,true);
            $processing=$row['processing_status']??null;$rights=$row['rights_status']??null;if(!in_array($processing,['pending','processing','ready','failed','quarantined','deleted'],true) || !in_array($rights,['pending','authorized','self_created','rejected'],true))throw new \RuntimeException();
            $alt=$row['alt_text']??null;if($alt!==null && (!is_string($alt) || !mb_check_encoding($alt,'UTF-8') || strlen($alt)>2000 || mb_strlen($alt)>500 || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$alt)))throw new \RuntimeException();
            $hasCaption=array_key_exists('caption',$row);$caption=$hasCaption?$row['caption']:null;
            if($caption!==null && (!is_string($caption) || !mb_check_encoding($caption,'UTF-8') || strlen($caption)>16000 || mb_strlen($caption,'UTF-8')>4000 || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$caption)))throw new \RuntimeException();
            $identity=[$internal,$version,$position,$alt,$processing,$rights,$hasCaption,$caption];
            if(!isset($items[$id])){if($position<=$lastPosition || count($items)>=40)throw new \RuntimeException();$lastPosition=$position;$lastAsset=$id;$identities[$id]=$identity;$items[$id]=['assetId'=>$id,'assetVersion'=>$version,'alt'=>$alt,'processingStatus'=>$processing,'rightsStatus'=>$rights,'variants'=>$processing==='ready'?[]:null];if($hasCaption)$items[$id]['caption']=$caption;}
            elseif($lastAsset!==$id || $identities[$id]!==$identity)throw new \RuntimeException();
            if($processing!=='ready')continue;
            $manifest=self::manifest($row,$id,$version);$variant=$row['variant'];$derivative=self::integer($row['derivative_id']);if(isset($items[$id]['variants'][$variant]) || isset($seenDerivatives[$derivative]))throw new \RuntimeException();$seenDerivatives[$derivative]=true;
            $items[$id]['variants'][$variant]=$manifest;$descriptors[$id][$variant]=$row['object_key'];
        }
        foreach($items as&$item)if($item['processingStatus']==='ready'){if(count($item['variants'])!==2 || !isset($item['variants']['card_320'],$item['variants']['detail_960']))throw new \RuntimeException();$item['variants']=['card_320'=>$item['variants']['card_320'],'detail_960'=>$item['variants']['detail_960']];}unset($item);
        return ['items'=>array_values($items),'descriptors'=>$descriptors];
    }
    public static function listing(string $id,mixed $version): array|\WP_Error
    {
        try{
            $session=DomainAnimalBridge::session();if($session instanceof \WP_Error)return$session;$before=self::authority($session);
            try{if(!self::uuid($id))throw new \DomainException();$version=self::integer($version);}catch(\DomainException $e){return self::error('INVALID_REQUEST',400);}
            global $wpdb;$repo=new Repository($wpdb);$owner=self::owner($repo,$id,$version,$before);if($owner instanceof \WP_Error)return$owner;
            $rows=$repo->photoRows($owner,$before['role']);if(!empty($wpdb->last_error))throw new \RuntimeException();$fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            $current=self::owner($repo,$id,$version,$before);if($current instanceof \WP_Error)return$current;$gallery=self::gallery($rows);
            return ['id'=>$id,'version'=>$version,'items'=>$gallery['items']];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function bytes(string $id,mixed $version,string $asset,mixed $assetVersion,string $variant,string $sha): array|\WP_Error
    {
        try{
            $session=DomainAnimalBridge::session();if($session instanceof \WP_Error)return$session;$before=self::authority($session);
            try{if(!self::uuid($id) || !self::uuid($asset) || !in_array($variant,self::VARIANTS,true) || !preg_match('/^[a-f0-9]{64}$/D',$sha))throw new \DomainException();$version=self::integer($version);$assetVersion=self::integer($assetVersion);}catch(\DomainException $e){return self::error('INVALID_REQUEST',400);}
            global $wpdb;$repo=new Repository($wpdb);$owner=self::owner($repo,$id,$version,$before);if($owner instanceof \WP_Error)return$owner;
            $rows=$repo->photoRows($owner,$before['role']);if(!empty($wpdb->last_error))throw new \RuntimeException();$fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;$gallery=self::gallery($rows);$item=null;foreach($gallery['items']as$candidate)if($candidate['assetId']===$asset)$item=$candidate;
            if(!$item || $item['processingStatus']!=='ready')return self::error('NOT_FOUND',404);$manifest=$item['variants'][$variant];if($item['assetVersion']!==$assetVersion || !hash_equals($manifest['sha'],$sha))return self::error('CONFLICT',409);
            $preStorageOwner=self::owner($repo,$id,$version,$before);if($preStorageOwner instanceof \WP_Error)return$preStorageOwner;
            $bytes=(new Storage())->get('derivatives',$gallery['descriptors'][$asset][$variant]);
            // Remote storage is an authority boundary: refresh token/role/owner/links before emit.
            $fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;$current=self::owner($repo,$id,$version,$before);if($current instanceof \WP_Error)return$current;
            $after=$repo->photoRows($current,$before['role']);if(!empty($wpdb->last_error))throw new \RuntimeException();$fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            $finalOwner=self::owner($repo,$id,$version,$before);if($finalOwner instanceof \WP_Error)return$finalOwner;
            if($after!==$rows)return self::error('CONFLICT',409);
            if(!is_string($bytes) || strlen($bytes)!==$manifest['byteSize'] || strlen($bytes)>self::LIMIT || strlen($bytes)<12 || !hash_equals($sha,hash('sha256',$bytes)) || substr($bytes,0,4)!=='RIFF' || substr($bytes,8,4)!=='WEBP' || unpack('V',substr($bytes,4,4))[1]!==strlen($bytes)-8)throw new \RuntimeException();
            $info=@getimagesizefromstring($bytes);if(!$info || ($info['mime']??null)!=='image/webp' || $info[0]!==$manifest['width'] || $info[1]!==$manifest['height'])throw new \RuntimeException();
            return ['bytes'=>$bytes,'mime'=>'image/webp'];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/next-cms/animals/(?P<uuid>[a-f0-9-]{36})/photos',['methods'=>'GET','permission_callback'=>[DomainAnimalBridge::class,'permission'],'callback'=>static function($request){if($request->get_method()!=='GET')return self::methodNotAllowed();$q=$request->get_query_params();if(array_keys($q)!==['version'])return self::response(self::error('INVALID_REQUEST',400));return self::response(self::listing($request->get_url_params()['uuid']??'',$q['version']));}]);
            register_rest_route('weact/v1','/next-cms/animals/(?P<uuid>[a-f0-9-]{36})/photos/(?P<asset>[a-f0-9-]{36})',['methods'=>'GET','permission_callback'=>[DomainAnimalBridge::class,'permission'],'callback'=>static function($request){
                if($request->get_method()!=='GET')return self::methodNotAllowed();
                $q=$request->get_query_params();$keys=array_keys($q);sort($keys);if($keys!==['asset_version','sha','variant','version'] || !is_string($q['variant']) || !is_string($q['sha']))return self::response(self::error('INVALID_REQUEST',400));
                $url=$request->get_url_params();$value=self::bytes($url['uuid']??'',$q['version'],$url['asset']??'',$q['asset_version'],$q['variant'],$q['sha']);if($value instanceof \WP_Error)return self::response($value);
                foreach(self::headers()as$key=>$header)header($key.': '.$header);header('Content-Type: image/webp');header('Content-Length: '.strlen($value['bytes']));echo$value['bytes'];exit;
            }]);
        });
    }
}
