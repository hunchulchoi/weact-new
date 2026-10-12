<?php
declare(strict_types=1);
namespace Weact;

final class RestApi
{
    public static function register(): void
    {
        self::mediaRoutes();
        self::manageMediaRoutes();
        register_rest_route('weact/v1','/contents',['methods'=>'GET','permission_callback'=>'__return_true','callback'=>function($request){
            return self::run(function()use($request){
                $limit=$request->get_param('limit')??3;
                if(!is_int($limit) && (!is_string($limit) || !preg_match('/^[1-6]$/D',$limit)))throw new \DomainException('Content limit must be 1 to 6');
                global $wpdb;return (new Contents($wpdb))->publicList((int)$limit);
            });
        }]);
        register_rest_route('weact/v1','/contents/(?P<uuid>[0-9a-fA-F-]{36})',['methods'=>'GET','permission_callback'=>'__return_true','callback'=>function($request){
            return self::run(function()use($request){
                global $wpdb;$content=(new Contents($wpdb))->publicGet(($request->get_url_params()['uuid']??null));
                return $content??new \WP_Error('weact_missing','찾을 수 없습니다.',['status'=>404]);
            });
        }]);
        register_rest_route('weact/v1','/manage/animals(?:/(?P<uuid>[0-9a-fA-F-]{36}))?',[
            'methods'=>'GET','permission_callback'=>[self::class,'managePermission'],'callback'=>function($request){
                if(empty(($request->get_url_params()['uuid']??null)))return self::run(fn()=>self::repo()->manageList(weact_role(),$request->get_params()));
                $row=self::repo()->get(($request->get_url_params()['uuid']??null));
                if(!$row || !Policy::canRead(weact_role(),$row))return new \WP_Error('weact_missing','찾을 수 없습니다.',['status'=>404]);
                global $wpdb;$media=new Media($wpdb,new Storage());$row['gallery']=$media->manageGallery($row,weact_role());
                $row['videos']=self::repo()->videos($row);
                $row['pending_uploads']=$media->pendingUploads($row['public_id'],weact_role(),'wp:'.get_current_user_id());
                return rest_ensure_response($row);
            }
        ]);
        register_rest_route('weact/v1','/manage/animals/(?P<uuid>[0-9a-fA-F-]{36})/preview',[
            'methods'=>'GET','permission_callback'=>[self::class,'managePermission'],'callback'=>function($request){
                $row=self::repo()->get(($request->get_url_params()['uuid']??null));
                if(!$row || !Policy::canRead(weact_role(),$row))return new \WP_Error('weact_missing','찾을 수 없습니다.',['status'=>404]);
                global $wpdb;$preview=Policy::previewProjection(weact_role(),$row);
                $preview['videos']=self::repo()->videos($row);
                $preview['gallery']=(new Media($wpdb,new Storage()))->manageGallery($row,weact_role());
                return rest_ensure_response($preview);
            }
        ]);
        register_rest_route('weact/v1','/animals',['methods'=>'GET','permission_callback'=>'__return_true','callback'=>function($request){
            return self::run(function()use($request){ return self::repo()->publicList($request->get_params()); });
        }]);
        register_rest_route('weact/v1','/animals/(?P<uuid>[0-9a-fA-F-]{36})',['methods'=>'GET','permission_callback'=>'__return_true','callback'=>function($request){
            $row=self::repo()->get(($request->get_url_params()['uuid']??null));
            if (!$row || !Policy::isPublic($row)) { return new \WP_Error('weact_missing','찾을 수 없습니다.',['status'=>404]); }
            return rest_ensure_response(self::repo()->publicAnimal($row));
        }]);
        register_rest_route('weact/v1','/manage/animals(?:/(?P<uuid>[0-9a-fA-F-]{36}))?',[
            'methods'=>'POST','permission_callback'=>[self::class,'managePermission'],
            'callback'=>function($request){ return self::run(function()use($request){
                $body=$request->get_json_params()??$request->get_body_params();
                $input=$body['animal']??$body;
                if (!is_array($input)) { throw new \DomainException('Invalid animal'); }
                // The URL capture fixes the target; query/JSON cannot rewrite create/update.
                // Role and actor are resolved on the server.
                unset($input['id'],$input['species_id'],$input['version'],$input['deleted_at']);
                if (!empty(($request->get_url_params()['uuid']??null))) { $input['public_id']=($request->get_url_params()['uuid']??null); }
                else { unset($input['public_id']); }
                $version=$body['expected_version']??null;
                if ($version!==null && (!is_int($version) || $version<1)) { throw new \DomainException('Invalid expected version'); }
                $reason=$body['reason']??'';
                if (!is_string($reason)) { throw new \DomainException('Invalid state change reason'); }
                return self::repo()->save($input,weact_role(),'wp:'.get_current_user_id(),$version,$reason);
            }); }
        ]);
    }
    public static function managePermission($request=null)
    {
        if(!is_user_logged_in())return new \WP_Error('weact_forbidden','접근 권한이 없습니다.',['status'=>401]);
        if(!is_object($request) || !method_exists($request,'get_method') || !method_exists($request,'get_url_params') || !method_exists($request,'get_route'))return new \WP_Error('weact_forbidden','접근 권한이 없습니다.',['status'=>403]);
        $method=$request->get_method();$route=$request->get_route();$url=$request->get_url_params();
        if(!is_string($route) || !is_array($url))return new \WP_Error('weact_forbidden','접근 권한이 없습니다.',['status'=>403]);
        $collection=$route==='/weact/v1/manage/animals';
        $operation=match($method){'GET','HEAD'=>'view','PUT'=>'edit','POST'=>$collection && !isset($url['uuid'])?'create':'edit',default=>null};
        return $operation===null?new \WP_Error('weact_forbidden','접근 권한이 없습니다.',['status'=>403]):DomainAnimalBridge::menuPermission($operation);
    }
    private static function media(): Media { global $wpdb;return new Media($wpdb,new Storage()); }
    private static function manageMediaRoutes(): void
    {
        register_rest_route('weact/v1','/manage/uploads/(?P<owner>[0-9a-f-]{36})',[
            'methods'=>'POST','permission_callback'=>[self::class,'managePermission'],'callback'=>function($request){return self::run(function()use($request){
                $file=$request->get_file_params()['file']??null;
                if(!is_array($file) || ($file['error']??UPLOAD_ERR_NO_FILE)!==UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name']??''))throw new \DomainException('Image upload required');
                if(($file['size']??0)>ImageProcessor::LIMIT)throw new \DomainException('Image too large');
                $bytes=file_get_contents($file['tmp_name'],false,null,0,ImageProcessor::LIMIT+1);
                if($bytes===false)throw new \RuntimeException('Upload read failed');
                $asset=self::media()->ingest($request->get_url_params()['owner'],$bytes,(string)$file['type'],(string)$file['name'],weact_role(),'wp:'.get_current_user_id(),(string)$request->get_header('X-Weact-Retry-Key'));
                return new \WP_REST_Response(Media::summary($asset),202);
            });}
        ]);
        register_rest_route('weact/v1','/manage/media/(?P<asset>[0-9a-f-]{36})/process',[
            'methods'=>'POST','permission_callback'=>[self::class,'managePermission'],'callback'=>fn($request)=>self::run(fn()=>Media::summary(self::media()->process($request->get_url_params()['asset'],weact_role(),'wp:'.get_current_user_id())))
        ]);
        register_rest_route('weact/v1','/manage/media/(?P<asset>[0-9a-f-]{36})/rights',[
            'methods'=>'POST','permission_callback'=>[self::class,'managePermission'],'callback'=>function($request){return self::run(function()use($request){
                $body=$request->get_json_params()??[];
                if(!is_string($body['status']??null) || !is_string($body['evidence']??null))throw new \DomainException('Rights fields required');
                return Media::summary(self::media()->approveRights($request->get_url_params()['asset'],$body['status'],$body['evidence'],weact_role(),'wp:'.get_current_user_id()));
            });}
        ]);
        register_rest_route('weact/v1','/manage/animals/(?P<owner>[0-9a-f-]{36})/gallery',[
            'methods'=>'PUT','permission_callback'=>[self::class,'managePermission'],'callback'=>function($request){return self::run(function()use($request){
                $body=$request->get_json_params()??[];
                if(!is_array($body['photos']??null) || !is_int($body['expected_version']??null))throw new \DomainException('Gallery/version required');
                return self::media()->setGallery($request->get_url_params()['owner'],$body['photos'],weact_role(),'wp:'.get_current_user_id(),$body['expected_version']);
            });}
        ]);
        register_rest_route('weact/v1','/manage/animals/(?P<owner>[0-9a-f-]{36})/history',[
            'methods'=>'GET','permission_callback'=>[self::class,'managePermission'],'callback'=>function($request){return self::run(function()use($request){
                $repo=self::repo();$animal=$repo->get($request->get_url_params()['owner']);
                if(!$animal || !Policy::canRead(weact_role(),$animal))return new \WP_Error('weact_missing','찾을 수 없습니다.',['status'=>404]);
                return $repo->stateHistory($animal,weact_role());
            });}
        ]);
        register_rest_route('weact/v1','/manage/preview-media/(?P<owner>[0-9a-f-]{36})/(?P<revision>[0-9]+)/(?P<asset>[0-9a-f-]{36})/v(?P<version>[0-9]+)/(?P<variant>card_320|card_640|detail_960|detail_1600)\.webp',[
            'methods'=>'GET','permission_callback'=>[self::class,'managePermission'],'callback'=>function($request){
                try{$image=self::media()->previewServe($request->get_url_params()['owner'],$request->get_url_params()['asset'],$request->get_url_params()['variant'],(int)$request->get_url_params()['version'],(int)$request->get_url_params()['revision'],weact_role(),'wp:'.get_current_user_id());return new \WP_REST_Response($image['bytes'],200,['Content-Type'=>'image/webp']);}
                catch(\DomainException $e){return new \WP_Error('weact_preview_missing','찾을 수 없습니다.',['status'=>404]);}
                catch(\Throwable $e){return new \WP_Error('weact_preview_failed','사진을 불러올 수 없습니다.',['status'=>503]);}
            }
        ]);
    }
    private static function mediaRoutes(): void
    {
        register_rest_route('weact/v1','/media/animal/(?P<owner>[0-9a-f-]{36})/(?P<revision>[0-9]+)/(?P<asset>[0-9a-f-]{36})/v(?P<version>[0-9]+)/(?:(?P<digest>[0-9a-f]{64})/)?(?P<variant>card_320|card_640|detail_960|detail_1600)\.webp',[
            'methods'=>'GET','permission_callback'=>'__return_true','callback'=>function($request){
                try{
                    // Identity comes from matched URL captures; query parameters cannot
                    // rewrite a stale revision/digest or select another owner/variant.
                    global $wpdb;$path=$request->get_url_params();
                    $image=(new Media($wpdb,new Storage()))->serve($path['owner'],$path['asset'],$path['variant'],(int)$path['version'],(int)$path['revision'],($path['digest']??'')!==''?$path['digest']:null);
                    return new \WP_REST_Response($image['bytes'],200,['Content-Type'=>'image/webp','Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff','X-Weact-Media-Cache'=>$image['cache_status'],'ETag'=>'"'.$image['etag'].'"']);
                }catch(\DomainException $e){return new \WP_Error('weact_photo_missing','찾을 수 없습니다.',['status'=>404]);}
                catch(\Throwable $e){return new \WP_Error('weact_photo_unavailable','사진을 불러올 수 없습니다.',['status'=>503]);}
            }
        ]);
        add_filter('rest_pre_serve_request',function($served,$result,$request){
            if((str_starts_with($request->get_route(),'/weact/v1/media/') || str_starts_with($request->get_route(),'/weact/v1/manage/preview-media/')) && $result->get_status()===200 && ($result->get_headers()['Content-Type']??'')==='image/webp'){
                if($request->get_method()!=='HEAD')echo $result->get_data();return true;
            }return $served;
        },10,3);
    }
    private static function repo(): Repository { global $wpdb; return new Repository($wpdb); }
    private static function run(callable $call)
    {
        try { return rest_ensure_response($call()); }
        catch (Conflict $e) { return new \WP_Error('weact_conflict','다른 수정 사항이 있습니다. 새로고침 후 다시 저장해 주세요.',['status'=>409]); }
        catch (\DomainException $e) { return new \WP_Error('weact_invalid',$e->getMessage(),['status'=>422]); }
        catch (\Throwable $e) { return new \WP_Error('weact_failure','저장에 실패했습니다. 다시 시도해 주세요.',['status'=>500]); }
    }
}
