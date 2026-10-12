<?php
declare(strict_types=1);
namespace Weact;

require_once __DIR__.'/CmsCategory.php';

/** Current CMS menu authority only. Private receipts must never be returned to a browser. */
final class ClientManagementResourceAccess
{
    private static function error(string $code,int $status): \WP_Error
    {return new \WP_Error($code,'관리 메뉴 권한을 확인하지 못했습니다.',['status'=>$status]);}
    private static function tree(mixed $value,int $depth,int &$nodes,int &$bytes): bool
    {
        if($depth>16 || ++$nodes>10000)return false;
        if(is_array($value)){
            if(count($value)>1000)return false;
            foreach($value as$key=>$child){
                if(\ReflectionReference::fromArrayElement($value,$key)!==null || (!is_int($key) && (!is_string($key) || preg_match('//u',$key)!==1)))return false;
                if(is_string($key))$bytes+=strlen($key);
                if($bytes>65536 || !self::tree($child,$depth+1,$nodes,$bytes))return false;
            }
            return true;
        }
        if(is_string($value)){$bytes+=strlen($value);if($bytes>65536)return false;}
        return $value===null || is_bool($value) || is_int($value) || (is_float($value) && is_finite($value)) || (is_string($value) && preg_match('//u',$value)===1);
    }
    private static function plain(mixed $value): bool
    {$nodes=0;$bytes=0;return self::tree($value,0,$nodes,$bytes) && strlen(serialize($value))<=65536;}
    private static function rows(int $actor,string $key): array|\WP_Error
    {
        global $wpdb;$wpdb->last_error='';$rows=get_user_meta($actor,$key,false);
        if($wpdb->last_error!=='' || !is_array($rows) || !array_is_list($rows) || count($rows)>1 || !self::plain($rows))return self::error('SOURCE_UNAVAILABLE',503);
        return $rows;
    }
    private static function snapshot(string $resource,string $operation): array|\WP_Error
    {
        $actor=get_current_user_id();if($actor>0){clean_user_cache($actor);wp_cache_delete($actor,'user_meta');}wp_set_current_user(0);
        $session=CmsLogout::session();if($session instanceof \WP_Error)return $session;
        $actor=$session['actor']['id'];$cookie=hash('sha256',(string)($_COOKIE[LOGGED_IN_COOKIE]??''));
        clean_user_cache($actor);wp_cache_delete($actor,'user_meta');wp_set_current_user(0);wp_set_current_user($actor);
        $policy=self::rows($actor,'_weact_client_permissions');if($policy instanceof \WP_Error)return $policy;
        $disabled=self::rows($actor,'_weact_client_disabled');if($disabled instanceof \WP_Error)return $disabled;
        if(!in_array($disabled[0]??null,[null,'','0','1'],true))return self::error('SOURCE_UNAVAILABLE',503);
        if(($disabled[0]??null)==='1')return self::error('AUTH_REQUIRED',401);
        $raw=$policy[0]??null;
        if($raw!==null && $raw!==''){
            if(!is_array($raw) || count($raw)>16 || ($raw['version']??null)!==1 || !is_array($raw['resources']??null) || count($raw['resources'])>100)return self::error('SOURCE_UNAVAILABLE',503);
            foreach($raw['resources']as$key=>$ops){
                if(!is_string($key) || !is_array($ops))return self::error('SOURCE_UNAVAILABLE',503);
                foreach(['view','create','edit','delete','publish']as$op)if(array_key_exists($op,$ops) && !is_bool($ops[$op]))return self::error('SOURCE_UNAVAILABLE',503);
            }
            if(array_key_exists('accounts',$raw)){
                if(!is_array($raw['accounts']))return self::error('SOURCE_UNAVAILABLE',503);
                foreach(['create','delete']as$op)if(array_key_exists($op,$raw['accounts']) && !is_bool($raw['accounts'][$op]))return self::error('SOURCE_UNAVAILABLE',503);
            }
        }
        // Metadata callbacks can change the cookie or actor during the read. Validate again before interpreting flags.
        clean_user_cache($actor);$latest=CmsLogout::session();if($latest instanceof \WP_Error)return $latest;
        if($latest!==$session || hash('sha256',(string)($_COOKIE[LOGGED_IN_COOKIE]??''))!==$cookie)return self::error('AUTH_REQUIRED',401);
        $user=get_userdata($actor);if(!$user instanceof \WP_User || $user->ID!==$actor)return self::error('AUTH_REQUIRED',401);
        if(!is_array($user->roles) || !array_is_list($user->roles) || !self::plain($user->roles) || !is_array($user->allcaps) || !self::plain($user->allcaps))return self::error('SOURCE_UNAVAILABLE',503);
        foreach($user->roles as$role)if(!is_string($role))return self::error('SOURCE_UNAVAILABLE',503);
        if(!user_can($user,'read'))return self::error('FORBIDDEN',403);
        if(class_exists(CmsDemoScope::class) && !CmsDemoScope::allowsResource($resource))return self::error('FORBIDDEN',403);
        $client=in_array('weact_client',$user->roles,true);
        if($client && $user->roles!==['weact_client'])return self::error('FORBIDDEN',403);
        if($client || ($raw!==null && $raw!=='')){
            $ops=$raw['resources'][$resource]??null;
            if(!is_array($ops) || ($ops['view']??null)!==true || ($ops[$operation]??null)!==true)return self::error('FORBIDDEN',403);
        }elseif(!user_can($user,'edit_weact_contents'))return self::error('FORBIDDEN',403);
        return ['session'=>$session,'authority'=>['actor'=>$actor,'roles'=>$user->roles,'caps'=>$user->allcaps,'policy'=>$policy,'disabled'=>$disabled,'cookie'=>$cookie]];
    }
    /** @internal Two fresh native snapshots, not a persistent write grant. */
    public static function authorize(string $resource,string $operation='view'): array|\WP_Error
    {
        $resources=array_merge(['popups','schedules'],array_map(static fn($tab)=>'stories.'.$tab,array_keys(CmsCategory::TABS)));
        if(!in_array($resource,$resources,true) || !in_array($operation,['view','create','edit','delete'],true))return self::error('FORBIDDEN',403);
        try{
            $before=self::snapshot($resource,$operation);if($before instanceof \WP_Error)return $before;
            $after=self::snapshot($resource,$operation);if($after instanceof \WP_Error)return $after;
            return $before===$after?$after:self::error('FORBIDDEN',403);
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function permission(string $resource,string $operation='view'): true|\WP_Error
    {$value=self::authorize($resource,$operation);return $value instanceof \WP_Error?$value:true;}
}
