<?php
declare(strict_types=1);
namespace Weact;

/** Fresh disabled-account fence across native authentication providers; no role inference. */
final class ClientAccountAccess
{
    // Request-local only. Cookie/provider ID filters cannot return WP_Error to core.
    private static ?\WP_Error $principalError=null;
    private static bool $checking=false;
    private static bool $reentered=false;

    public static function register(): void
    {
        add_filter('wp_authenticate_user',[self::class,'authenticateUser'],PHP_INT_MAX,1);
        add_filter('authenticate',[self::class,'finalAuthenticate'],PHP_INT_MAX,3);
        add_filter('determine_current_user',[self::class,'determineCurrentUser'],PHP_INT_MAX,1);
        add_filter('rest_authentication_errors',[self::class,'restAuthenticationError'],PHP_INT_MAX,1);
    }
    private static function error(int $status): \WP_Error
    {
        return new \WP_Error($status===401?'AUTH_REQUIRED':'SOURCE_UNAVAILABLE',
            $status===401?'로그인이 필요합니다.':'인증 정보를 확인할 수 없습니다.',['status'=>$status]);
    }
    private static function validId(mixed $id): bool
    {
        return is_int($id) && $id>0 && $id<=9007199254740991;
    }
    private static function check(mixed $id): true|\WP_Error
    {
        if(!self::validId($id))return self::error(503);
        if(self::$checking){self::$reentered=true;return self::error(503);}
        self::$checking=true;self::$reentered=false;
        try{
            global $wpdb;
            if(!is_object($wpdb) || !isset($wpdb->last_error) || !is_string($wpdb->last_error))return self::error(503);
            $wpdb->last_error='';
            clean_user_cache($id);wp_cache_delete($id,'user_meta');
            $user=get_userdata($id);
            if(self::$reentered || $wpdb->last_error!=='')return self::error(503);
            if(!$user instanceof \WP_User)return self::error(401);
            if(!self::validId($user->ID) || $user->ID!==$id)return self::error(503);
            $wpdb->last_error='';$rows=get_user_meta($id,'_weact_client_disabled',false);
            if(self::$reentered || $wpdb->last_error!=='' || !is_array($rows) || !array_is_list($rows) || count($rows)>1)return self::error(503);
            $value=$rows[0]??null;
            if(!in_array($value,[null,'','0','1'],true))return self::error(503);
            return $value==='1'?self::error(401):true;
        }catch(\Throwable $ignored){return self::error(503);}
        finally{self::$checking=false;}
    }
    public static function authenticateUser(mixed $user): mixed
    {
        if($user instanceof \WP_Error || $user===null || $user===false || $user===0)return $user;
        if(!$user instanceof \WP_User)return self::error(503);
        $result=self::check($user->ID);return $result===true?$user:$result;
    }
    public static function finalAuthenticate(mixed $user,mixed $username=null,#[\SensitiveParameter] mixed $password=null): mixed
    {
        // Credentials are neither inspected nor retained; every provider's successful principal is checked.
        return self::authenticateUser($user);
    }
    public static function determineCurrentUser(mixed $id): mixed
    {
        if($id===null || $id===false || $id===0)return $id;
        // Never call wp_get_current_user/get_current_user_id here: this hook resolves that principal.
        $result=self::check($id);
        if($result!==true){self::$principalError=$result;return 0;}
        self::$principalError=null;return $id;
    }
    public static function restAuthenticationError(mixed $error): mixed
    {
        if($error instanceof \WP_Error)return $error;
        // Preserve an earlier cookie/provider refusal even if core has made the principal anonymous.
        if(self::$principalError instanceof \WP_Error)return self::$principalError;
        try{
            $user=wp_get_current_user();
            if(!$user instanceof \WP_User)return self::error(503);
            if($user->ID===0)return self::$principalError??$error;
            // wp_get_current_user above can invoke determineCurrentUser on an unresolved request.
            if(self::$principalError instanceof \WP_Error)return self::$principalError;
            $result=self::check($user->ID);return $result===true?$error:$result;
        }catch(\Throwable $ignored){return self::error(503);}
    }
}
