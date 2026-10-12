<?php
declare(strict_types=1);
namespace Weact;

/** Temporary read/password proof only; no account mutation or stored grant. */
final class ClientAccountReauthentication
{
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.',
            'CONFLICT'=>'계정 자료가 변경되었습니다. 다시 확인해 주세요.','NOT_FOUND'=>'대상을 찾을 수 없습니다.',default=>'자료를 불러올 수 없습니다.'},['status'=>$status]);
    }
    private static function require(bool $yes): void
    {
        if(!$yes)throw new \RuntimeException('Account authority unavailable');
    }
    private static function fresh(int $id): ?\WP_User
    {
        clean_user_cache($id);wp_cache_delete($id,'user_meta');$user=get_userdata($id);
        return $user instanceof \WP_User && $user->ID===$id?$user:null;
    }
    private static function rows(int $id,string $key): array
    {
        global $wpdb;if(isset($wpdb))$wpdb->last_error='';$rows=get_user_meta($id,$key,false);
        self::require((!isset($wpdb) || $wpdb->last_error==='') && is_array($rows) && array_is_list($rows) && count($rows)<=1);return $rows;
    }
    private static function tree(mixed $value,int $depth,int &$nodes): void
    {
        self::require($depth<=16 && ++$nodes<=10000);
        if(is_array($value)){
            self::require(count($value)<=1000);
            foreach($value as$key=>$child){self::require(\ReflectionReference::fromArrayElement($value,$key)===null && (is_int($key) || (is_string($key) && mb_check_encoding($key,'UTF-8'))));self::tree($child,$depth+1,$nodes);}return;
        }
        self::require($value===null || is_bool($value) || is_int($value) || (is_float($value) && is_finite($value)) || (is_string($value) && mb_check_encoding($value,'UTF-8')));
    }
    private static function policy(array $rows): ?array
    {
        $value=$rows[0]??null;if($value===null || $value==='')return null;
        self::require(is_array($value) && count($value)<=16 && ($value['version']??null)===1 && is_array($value['resources']??[]) && is_array($value['accounts']??[]) && count($value['resources']??[])<=100);
        $nodes=0;self::tree($value,0,$nodes);self::require(strlen(serialize($value))<=65536);
        foreach(['create','delete']as$op)if(array_key_exists($op,$value['accounts']??[]))self::require(is_bool($value['accounts'][$op]));return $value;
    }
    /** Roles/caps and raw actor metadata are private RAM proof, never output. */
    private static function actor(int $id,string $operation): array|\WP_Error
    {
        $old=get_current_user_id();if($old>0)self::fresh($old);wp_set_current_user(0);
        $session=CmsLogout::session();if($session instanceof \WP_Error)return $session;
        if($session['actor']['id']!==$id)return self::error('FORBIDDEN',403);
        $user=self::fresh($id);if(!$user)return self::error('AUTH_REQUIRED',401);
        $disabled=self::rows($id,'_weact_client_disabled');self::require(in_array($disabled[0]??null,[null,'','0','1'],true));
        if(($disabled[0]??null)==='1')return self::error('AUTH_REQUIRED',401);
        if(!user_can($user,'read'))return self::error('FORBIDDEN',403);
        $rows=self::rows($id,'_weact_client_permissions');$policy=self::policy($rows);
        $nodes=0;self::tree($user->roles,0,$nodes);self::tree($user->allcaps,0,$nodes);self::require(strlen(serialize([$user->roles,$user->allcaps]))<=65536);
        $developer=!in_array('weact_client',$user->roles,true) && ($user->allcaps['weact_manage_client_policies']??null)===true;
        if(!$developer && !($user->roles===['weact_client'] && ($policy['accounts'][$operation]??null)===true))return self::error('FORBIDDEN',403);
        self::require(is_string($user->user_pass) && $user->user_pass!=='' && strlen($user->user_pass)<=4096 && mb_check_encoding($user->user_pass,'UTF-8'));
        return ['actor'=>$session['actor'],'expiresAt'=>$session['expiresAt'],'cookie'=>$_COOKIE[LOGGED_IN_COOKIE]??null,
            'roles'=>$user->roles,'caps'=>$user->allcaps,'passwordHash'=>$user->user_pass,'policyRows'=>$rows,'disabledRows'=>$disabled];
    }
    private static function operation(array $snapshot,array $input): true|\WP_Error
    {
        if(($snapshot['delegation'][$input['operation']]??null)!==true)return self::error('FORBIDDEN',403);
        if($input['operation']==='create')return true;
        if($input['targetId']===$snapshot['actor']['id'])return self::error('FORBIDDEN',403);
        foreach($snapshot['clients']as$target)if($target['id']===$input['targetId']){
            if($target['disabled'] || $target['protectedReasons']!==[])return self::error('FORBIDDEN',403);return true;
        }
        return self::error('NOT_FOUND',404);
    }
    public static function authorize(array $input): array|\WP_Error
    {
        try{
            $input=ClientAccountChangeInput::validate($input);if($input instanceof \WP_Error)return $input;
            // New account password is not reauthentication material and is not retained here.
            unset($input['password']);$cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
            $snapshot=ClientManagementBridge::snapshot('accounts');if($snapshot instanceof \WP_Error)return $snapshot;
            if($snapshot['version']!==$input['version'])return self::error('CONFLICT',409);
            $allowed=self::operation($snapshot,$input);if($allowed instanceof \WP_Error)return $allowed;
            $actorId=$snapshot['actor']['id'];$first=self::actor($actorId,$input['operation']);if($first instanceof \WP_Error)return $first;
            if($first['actor']!==$snapshot['actor'] || $first['cookie']!==$cookie)return self::error('FORBIDDEN',403);
            $password=$input['reauthPassword'];unset($input['reauthPassword']);
            try{$valid=wp_check_password($password,$first['passwordHash'],$actorId);}finally{unset($password);}
            if($valid!==true)return self::error('FORBIDDEN',403);
            $lastSnapshot=ClientManagementBridge::snapshot('accounts');if($lastSnapshot instanceof \WP_Error)return $lastSnapshot;
            $last=self::actor($actorId,$input['operation']);if($last instanceof \WP_Error)return $last;
            if($last['cookie']!==$cookie || $last['actor']!==$first['actor'] || $last['expiresAt']!==$first['expiresAt'])return self::error('FORBIDDEN',403);
            if($lastSnapshot!==$snapshot || $last!==$first)return self::error('CONFLICT',409);
            $allowed=self::operation($lastSnapshot,$input);if($allowed instanceof \WP_Error)return $allowed;
            return ['actorId'=>$actorId,'operation'=>$input['operation'],'version'=>$snapshot['version']]+($input['operation']==='delete'?['targetId'=>$input['targetId']]:[]);
        }catch(\Throwable $ignored){return self::error('SOURCE_UNAVAILABLE',503);}
    }
}
