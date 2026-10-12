<?php
declare(strict_types=1);
namespace Weact;

/** Staging/demo one-click client-admin login. Never enable in production. */
final class DemoLogin
{
    public const USERS=[
        'weact-admin1'=>'관리자1',
        'weact-admin2'=>'관리자2',
    ];

    public static function register(): void
    {
        add_action('init',[self::class,'ensureUsers'],20);
        add_action('admin_post_nopriv_weact_demo_login',[self::class,'handle']);
        add_action('admin_post_weact_demo_login',[self::class,'handle']);
        add_action('login_enqueue_scripts',[self::class,'loginAssets']);
        add_filter('login_message',[self::class,'loginMessage']);
    }

    public static function enabled(): bool
    {
        if(getenv('WEACT_DEMO')==='0')return false;
        if(function_exists('wp_get_environment_type') && wp_get_environment_type()==='production')return false;
        return true;
    }

    public static function ensureUsers(): void
    {
        if(!self::enabled() || !function_exists('wp_insert_user'))return;
        AdminChrome::ensureRole();
        foreach(self::USERS as$login=>$label){
            $user=get_user_by('login',$login);
            if($user instanceof \WP_User){
                if(!in_array('weact_client',(array)$user->roles,true))$user->set_role('weact_client');
                if($user->display_name!==$label)wp_update_user(['ID'=>$user->ID,'display_name'=>$label,'nickname'=>$label]);
                continue;
            }
            $id=wp_insert_user([
                'user_login'=>$login,
                'user_pass'=>wp_generate_password(32,true,true),
                'user_email'=>$login.'@demo.weact.invalid',
                'display_name'=>$label,
                'nickname'=>$label,
                'role'=>'weact_client',
            ]);
            if(is_wp_error($id))continue;
        }
    }

    public static function handle(): void
    {
        if(!self::enabled())wp_die('데모 로그인을 사용할 수 없습니다.',403);
        check_admin_referer('weact_demo_login');
        $login=sanitize_user((string)($_POST['demo_user']??''),true);
        if(!isset(self::USERS[$login]))wp_die('알 수 없는 데모 계정입니다.',400);
        self::ensureUsers();
        $user=get_user_by('login',$login);
        if(!$user instanceof \WP_User)wp_die('데모 계정을 준비하지 못했습니다.',500);
        wp_clear_auth_cookie();
        wp_set_current_user($user->ID);
        wp_set_auth_cookie($user->ID,true);
        do_action('wp_login',$user->user_login,$user);
        wp_safe_redirect(admin_url('admin.php?page=weact-animals'));
        exit;
    }

    public static function buttonsHtml(string $context='bar'): string
    {
        if(!self::enabled())return '';
        $action=esc_url(admin_url('admin-post.php'));
        $class=$context==='login'?'weact-demo-login':'weact-demo-login weact-demo-login--bar';
        $html='<div class="'.$class.'" role="navigation" aria-label="데모 관리자 로그인">';
        if($context==='login')$html.='<p class="weact-demo-login__lead">시연용 원클릭 로그인</p>';
        foreach(self::USERS as$login=>$label){
            $html.='<form method="post" action="'.$action.'">';
            $html.='<input type="hidden" name="action" value="weact_demo_login">';
            $html.='<input type="hidden" name="demo_user" value="'.esc_attr($login).'">';
            $html.=wp_nonce_field('weact_demo_login','_wpnonce',true,false);
            $html.='<button type="submit">'.$label.' 로그인</button>';
            $html.='</form>';
        }
        return $html.'</div>';
    }

    public static function loginMessage(string $message): string
    {
        return self::enabled()?self::buttonsHtml('login').$message:$message;
    }

    public static function loginAssets(): void
    {
        if(!self::enabled())return;
        wp_register_style('weact-demo-login',false,[],null);
        wp_enqueue_style('weact-demo-login');
        wp_add_inline_style('weact-demo-login',
            '.weact-demo-login{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:0 0 18px;padding:14px;border:1px solid #c3c4c7;border-radius:8px;background:#fff}'
            .'.weact-demo-login__lead{flex:1 0 100%;margin:0 0 4px;text-align:center;font-weight:600}'
            .'.weact-demo-login form{margin:0}'
            .'.weact-demo-login button{cursor:pointer;border:0;border-radius:6px;padding:10px 14px;background:#1d2327;color:#fff;font-weight:600}'
            .'.weact-demo-login button:hover{background:#2c3338}'
        );
    }
}
