<?php
declare(strict_types=1);
namespace Weact;

/** Read-only developer password proof. No hooks, stored grants or policy writes. */
final class ClientPermissionReauthentication
{
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.','INVALID_REQUEST'=>'요청 형식을 확인해 주세요.',
            'CONFLICT'=>'자료가 변경되었습니다. 다시 확인해 주세요.','NOT_FOUND'=>'대상을 찾을 수 없습니다.','NO_CHANGE'=>'변경된 권한이 없습니다.',default=>'자료를 불러올 수 없습니다.'},['status'=>$status]);
    }
    private static function fresh(int $id): ?\WP_User
    {
        clean_user_cache($id);wp_cache_delete($id,'user_meta');$user=get_userdata($id);
        return $user instanceof \WP_User && $user->ID===$id?$user:null;
    }
    private static function disabled(int $id): bool
    {
        global $wpdb;
        if(isset($wpdb))$wpdb->last_error='';
        $values=get_user_meta($id,'_weact_client_disabled',false);
        if((isset($wpdb) && $wpdb->last_error!=='') || !is_array($values) || !array_is_list($values) || count($values)>1
            || !in_array($values[0]??null,[null,'','0','1'],true))throw new \RuntimeException('Invalid actor status');
        return ($values[0]??null)==='1';
    }
    /** CmsLogout validates the exact signed online cookie, not cached currentuser. */
    private static function actor(int $expected): array|\WP_Error
    {
        $current=get_current_user_id();if($current>0)self::fresh($current);wp_set_current_user(0);
        $session=CmsLogout::session();if($session instanceof \WP_Error)return $session;
        if(($session['actor']['id']??null)!==$expected)return self::error('FORBIDDEN',403);
        $user=self::fresh($expected);if(!$user)return self::error('AUTH_REQUIRED',401);
        if(self::disabled($expected))return self::error('AUTH_REQUIRED',401);
        if(in_array('weact_client',$user->roles,true) || ($user->allcaps['weact_manage_client_policies']??null)!==true || !user_can($user,'read'))return self::error('FORBIDDEN',403);
        if(!is_string($user->user_pass) || $user->user_pass==='' || strlen($user->user_pass)>4096 || !mb_check_encoding($user->user_pass,'UTF-8'))return self::error('SOURCE_UNAVAILABLE',503);
        return ['session'=>$session,'user'=>$user];
    }
    private static function target(array $snapshot,int $targetId,int $actorId): array|\WP_Error
    {
        if($targetId===$actorId)return self::error('FORBIDDEN',403);
        foreach($snapshot['clients'] as$target)if($target['id']===$targetId)return $target['disabled']?self::error('FORBIDDEN',403):$target;
        return self::error('NOT_FOUND',404);
    }
    private static function changed(array $target,array $input): bool
    {
        foreach($target['resources']as$resource)foreach(['view','create','edit','delete']as$op){
            if($resource['operations'][$op]==='na')continue;
            if(($resource['operations'][$op]==='allow')!==$input['resources'][$resource['id']][$op])return true;
        }
        foreach(['create','delete']as$op)if($target['accounts'][$op]!==$input['accounts'][$op])return true;
        return false;
    }
    public static function authorize(array $input): array|\WP_Error
    {
        try{
            $input=ClientPermissionChangeInput::validate($input);if($input instanceof \WP_Error)return $input;
            $cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
            $snapshot=ClientManagementBridge::snapshot('permissions');if($snapshot instanceof \WP_Error)return $snapshot;
            if($snapshot['version']!==$input['version'])return self::error('CONFLICT',409);
            $actorId=$snapshot['actor']['id'];$target=self::target($snapshot,$input['targetId'],$actorId);if($target instanceof \WP_Error)return $target;
            if(!self::changed($target,$input))return self::error('NO_CHANGE',422);
            $auth=self::actor($actorId);if($auth instanceof \WP_Error)return $auth;
            if($auth['session']['actor']!==$snapshot['actor'] || ($_COOKIE[LOGGED_IN_COOKIE]??null)!==$cookie)return self::error('FORBIDDEN',403);
            $user=$auth['user'];$hash=$user->user_pass;$roles=$user->roles;$caps=$user->allcaps;$session=$auth['session'];
            $password=$input['reauthPassword'];unset($input['reauthPassword']);
            try{$valid=wp_check_password($password,$hash,$actorId);}finally{unset($password);}
            if($valid!==true)return self::error('FORBIDDEN',403);
            $final=ClientManagementBridge::snapshot('permissions');if($final instanceof \WP_Error)return $final;
            $last=self::actor($actorId);if($last instanceof \WP_Error)return $last;
            if(($_COOKIE[LOGGED_IN_COOKIE]??null)!==$cookie || $last['session']['actor']!==$session['actor']
                || $last['session']['expiresAt']!==$session['expiresAt'])return self::error('FORBIDDEN',403);
            if($final!==$snapshot || $last['user']->user_pass!==$hash || $last['user']->roles!==$roles || $last['user']->allcaps!==$caps)return self::error('CONFLICT',409);
            $currentTarget=self::target($final,$input['targetId'],$actorId);if($currentTarget instanceof \WP_Error)return $currentTarget;
            return ['actorId'=>$actorId,'targetId'=>$input['targetId'],'version'=>$snapshot['version']];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
}
