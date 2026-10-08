<?php
declare(strict_types=1);
namespace Weact;

final class RestApi
{
    public static function register(): void
    {
        register_rest_route('weact/v1','/animals',['methods'=>'GET','permission_callback'=>'__return_true','callback'=>function($request){
            return self::run(function()use($request){ return self::repo()->publicList($request->get_params()); });
        }]);
        register_rest_route('weact/v1','/animals/(?P<uuid>[0-9a-fA-F-]{36})',['methods'=>'GET','permission_callback'=>'__return_true','callback'=>function($request){
            $row=self::repo()->get($request['uuid']);
            if (!$row || !Policy::isPublic($row)) { return new \WP_Error('weact_missing','찾을 수 없습니다.',['status'=>404]); }
            return rest_ensure_response(self::repo()->publicAnimal($row));
        }]);
        register_rest_route('weact/v1','/manage/animals(?:/(?P<uuid>[0-9a-fA-F-]{36}))?',[
            'methods'=>'POST','permission_callback'=>function(){ return current_user_can('weact_manage')?true:new \WP_Error('weact_forbidden','접근 권한이 없습니다.',['status'=>is_user_logged_in()?403:401]); },
            'callback'=>function($request){ return self::run(function()use($request){
                $body=$request->get_json_params()??$request->get_body_params();
                $input=$body['animal']??$body;
                if (!is_array($input)) { throw new \DomainException('Invalid animal'); }
                // Identity and role are resolved on the server, never from the request.
                unset($input['id'],$input['species_id'],$input['version'],$input['deleted_at']);
                if (!empty($request['uuid'])) { $input['public_id']=$request['uuid']; }
                else { unset($input['public_id']); }
                $version=$body['expected_version']??null;
                if ($version!==null && (!is_int($version) || $version<1)) { throw new \DomainException('Invalid expected version'); }
                return self::repo()->save($input,weact_role(),'wp:'.get_current_user_id(),$version,(string)($body['reason']??''));
            }); }
        ]);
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
