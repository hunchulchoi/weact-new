<?php
declare(strict_types=1);
namespace Weact;

require_once __DIR__.'/ClientManagementResourceAccess.php';

/** Isolated fixture schedule collection. No story posts or public website activation. */
final class ScheduleBridge
{
    public static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,'일정 관리 요청을 처리하지 못했습니다.',['status'=>$status]);}
    private static function headers(): array {return ['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff'];}
    private static function response(array|\WP_Error $value): \WP_REST_Response {return$value instanceof \WP_Error?new \WP_REST_Response(['code'=>$value->get_error_code()],$value->get_error_data()['status'],self::headers()):new \WP_REST_Response($value,200,self::headers());}
    /** Internal authority/ledger only. Never serialize this context to a browser. */
    public static function context(string $operation='view',?array $ledger=null): array|\WP_Error
    {
        try{
            global $wpdb;if(getenv('WEACT_DATA_SCOPE')!=='weact-new' || wp_get_environment_type()!=='staging' || $wpdb->prefix!=='weactnew_')return self::error('SOURCE_UNAVAILABLE',503);
            $access=ClientManagementResourceAccess::authorize('schedules',$operation==='stop'?'edit':$operation);if($access instanceof \WP_Error)return$access;
            $session=$access['session'];$actor=$session['actor']['id'];$user=get_userdata($actor);
            $wpdb->last_error='';$markers=get_user_meta($actor,'_weact_next_schedule_fixture_run',false);
            if($wpdb->last_error!=='' || !is_array($markers) || !array_is_list($markers))return self::error('SOURCE_UNAVAILABLE',503);
            $wpdb->last_error='';$grants=get_user_meta($actor,'_weact_next_schedule_fixture_grant',false);
            if($wpdb->last_error!=='' || !is_array($grants) || !array_is_list($grants))return self::error('SOURCE_UNAVAILABLE',503);
            if(count($markers)!==1 || !ScheduleInput::uuid($markers[0]) || !$user instanceof \WP_User || $user->roles!==['weact_client'] || $user->user_login!=='nextcms_schedule_'.str_replace('-','',$markers[0]))return self::error('FORBIDDEN',403);
            $ledger??=ScheduleMutation::readLedger($markers[0]);
            $grant=['version'=>1,'run'=>$ledger['run'],'expiresAt'=>$ledger['expiresAt']];
            if($markers!==[$ledger['run']] || $ledger['actor']!==$actor || $ledger['expiresAt']<=time() || $grants!==[$grant])return self::error('FORBIDDEN',403);
            $after=ClientManagementResourceAccess::authorize('schedules',$operation==='stop'?'edit':$operation);if($after instanceof \WP_Error)return$after;
            if($after!==$access)return self::error('FORBIDDEN',403);
            return ['session'=>$session,'ledger'=>$ledger,'authority'=>$access['authority']+['marker'=>$markers,'grant'=>$grants]];
        }catch(ScheduleDenied $e){return$e->error;}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function session(): array|\WP_Error {$value=self::context();return$value instanceof \WP_Error?$value:$value['session'];}
    public static function permission($request): true|\WP_Error {$session=self::session();if($session instanceof \WP_Error)return$session;return is_string($request->get_header('x_wp_nonce')) && wp_verify_nonce($request->get_header('x_wp_nonce'),'wp_rest')?true:self::error('AUTH_REQUIRED',401);}
    public static function listing(array $query=[]): array|\WP_Error
    {
        $before=self::context();if($before instanceof \WP_Error)return$before;if($query!==[])return self::error('INVALID_REQUEST',400);
        $operations=['view'=>true];foreach(['create','edit','stop']as$op){
            $permission=CmsMutation::enabled()?ClientManagementResourceAccess::permission('schedules',$op==='stop'?'edit':$op):false;
            if($permission instanceof \WP_Error && $permission->get_error_code()!=='FORBIDDEN')return$permission;
            $operations[$op]=$permission===true;
        }
        $after=self::context();if($after instanceof \WP_Error)return$after;if($after['authority']!==$before['authority'])return self::error('FORBIDDEN',403);
        if($after['ledger']!==$before['ledger'])return self::error('CONFLICT',409);
        $items=$before['ledger']['items'];usort($items,static function($a,$b){if($a['startsAt']===null && $b['startsAt']!==null)return 1;if($a['startsAt']!==null && $b['startsAt']===null)return -1;return strcmp($a['startsAt']??'',$b['startsAt']??'')?:strcmp($a['id'],$b['id']);});
        return ['items'=>$items,'operations'=>$operations,'asOf'=>gmdate('Y-m-d\TH:i:s\Z')];
    }
    public static function isBootstrapRequest(): bool {global $pagenow;return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && $pagenow==='admin-post.php' && ($_SERVER['REQUEST_METHOD']??'')==='GET' && ($_GET['action']??null)==='weact_schedule_session';}
    public static function bootstrap(): void {nocache_headers();foreach(self::headers()as$key=>$value)header($key.': '.$value);$value=($_SERVER['REQUEST_METHOD']??'')==='GET'?self::session():self::error('INVALID_REQUEST',405);if($value instanceof \WP_Error)wp_send_json(['code'=>$value->get_error_code()],$value->get_error_data()['status']);wp_send_json($value);}
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        foreach(['admin_post_','admin_post_nopriv_']as$prefix)add_action($prefix.'weact_schedule_session',[self::class,'bootstrap']);
        add_filter('rest_post_dispatch',static function($response,$server,$request){if(preg_match('#^/weact/v1/next-cms/schedules(?:/save)?/?$#D',$request->get_route()))foreach(self::headers()as$key=>$value)$response->header($key,$value);return$response;},10,3);
        add_action('rest_api_init',static function(){foreach([''=>'GET','/save'=>'POST']as$suffix=>$method)register_rest_route('weact/v1','/next-cms/schedules'.$suffix,['methods'=>$method,'permission_callback'=>[self::class,'permission'],'callback'=>static function($request)use($method){
            try{
                if($request->get_method()!==$method){$response=self::response(self::error('INVALID_REQUEST',405));$response->header('Allow',$method);return$response;}
                if($request->get_query_params()!==[])return self::response(self::error('INVALID_REQUEST',400));
                if($method==='GET')return self::response(self::listing());
                if(!preg_match('/^application\/json(?:\s*;\s*charset=utf-8)?$/iD',(string)$request->get_header('content-type')))return self::response(self::error('INVALID_REQUEST',400));
                $input=ScheduleInput::parse($request->get_body());return self::response($input instanceof \WP_Error?$input:ScheduleMutation::save($input));
            }catch(\Throwable $e){return self::response(self::error('SOURCE_UNAVAILABLE',503));}
        }]);});
    }
}
