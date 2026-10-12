<?php
declare(strict_types=1);
namespace Weact;

/** Native current-session logout, independent of content and fixture write grants. */
final class CmsLogout
{
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,$status===401?'로그인이 필요합니다.':($status===400?'요청 형식을 확인해 주세요.':'로그아웃하지 못했습니다. 다시 시도해 주세요.'),['status'=>$status]);
    }
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        foreach(['admin_post_','admin_post_nopriv_']as$prefix)add_action($prefix.'weact_cms_logout_session',[self::class,'bootstrap']);
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/next-cms/logout',['methods'=>'POST','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($request){
                    try {
                        if($request->get_method()!=='POST' || $request->get_query_params()!==[]
                            || !is_string($request->get_body()) || strlen($request->get_body())>256
                            || !preg_match('/^\s*\{\s*\}\s*$/D',$request->get_body()) || $request->get_json_params()!==[])return self::error('INVALID_REQUEST',400);
                        return self::logout();
                    }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
                }]);
        });
    }
    public static function isBootstrapRequest(): bool
    {
        global $pagenow;
        return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && $pagenow==='admin-post.php'
            && ($_SERVER['REQUEST_METHOD']??'')==='GET' && ($_GET['action']??null)==='weact_cms_logout_session';
    }
    public static function session(): array|\WP_Error
    {
        if(class_exists(CmsVisibility::class) && CmsVisibility::workerActive())return self::error('AUTH_REQUIRED',401);
        $cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
        if(!is_string($cookie) || $cookie==='' || strlen($cookie)>4096)return self::error('AUTH_REQUIRED',401);
        $id=wp_validate_auth_cookie($cookie,'logged_in');$parts=wp_parse_auth_cookie($cookie,'logged_in');
        $expiry=$parts['expiration']??null;$token=$parts['token']??null;
        if(!$id || !is_string($expiry) || !ctype_digit($expiry) || (int)$expiry<=time()
            || !is_string($token) || $token==='' || strlen($token)>256)return self::error('AUTH_REQUIRED',401);
        $user=get_userdata($id);if(!$user instanceof \WP_User)return self::error('AUTH_REQUIRED',401);
        // A disabled account or a revoked content policy can still end its own session.
        wp_set_current_user($id);
        return ['actor'=>['id'=>(int)$id,'label'=>$user->display_name],'restNonce'=>wp_create_nonce('wp_rest'),'expiresAt'=>(int)$expiry*1000];
    }
    public static function bootstrap(): void
    {
        nocache_headers();header('Cache-Control: private, no-store');header('Vary: Cookie');header('X-Content-Type-Options: nosniff');
        try {$result=($_SERVER['REQUEST_METHOD']??'')==='GET'?self::session():self::error('INVALID_REQUEST',405);}
        catch(\Throwable $e){$result=self::error('SOURCE_UNAVAILABLE',503);}
        if($result instanceof \WP_Error)wp_send_json(['code'=>$result->get_error_code()],$result->get_error_data()['status']);
        wp_send_json($result);
    }
    public static function permission($request): true|\WP_Error
    {
        $session=self::session();if($session instanceof \WP_Error)return $session;
        $nonce=$request->get_header('x_wp_nonce');
        return is_string($nonce) && wp_verify_nonce($nonce,'wp_rest')?true:self::error('AUTH_REQUIRED',401);
    }
    public static function logout(): array|\WP_Error
    {
        try {
            $actor=get_current_user_id();if($actor>0){clean_user_cache($actor);wp_cache_delete($actor,'user_meta');}
            wp_set_current_user(0);$session=self::session();if($session instanceof \WP_Error)return $session;
            $id=$session['actor']['id'];$parts=wp_parse_auth_cookie($_COOKIE[LOGGED_IN_COOKIE],'logged_in');$token=$parts['token']??null;
            if(!is_string($token) || $token==='')return self::error('AUTH_REQUIRED',401);
            wp_logout();
            clean_user_cache($id);wp_cache_delete($id,'user_meta');
            if(\WP_Session_Tokens::get_instance($id)->verify($token))return self::error('SOURCE_UNAVAILABLE',503);
            return ['loggedOut'=>true];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
}
