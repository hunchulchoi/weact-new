<?php
declare(strict_types=1);
namespace Weact;

/** Trim WordPress admin chrome for the client-admin role. */
final class AdminChrome
{
    public static function register(): void
    {
        add_action('init',[self::class,'ensureRole'],5);
        add_action('admin_menu',[self::class,'trimMenus'],999);
        add_action('admin_bar_menu',[self::class,'trimBar'],999);
        add_filter('login_redirect',[self::class,'loginRedirect'],10,3);
        add_action('admin_init',[self::class,'bounceHome']);
        add_filter('admin_footer_text',static fn($text)=>self::isClient()? 'WEACT 클라이언트 관리자 · 시연용 간편 화면':$text);
    }

    public static function ensureRole(): void
    {
        if(get_role('weact_client'))return;
        add_role('weact_client','클라이언트 관리자',[
            'read'=>true,
            'weact_manage'=>true,
        ]);
    }

    public static function isClient(): bool
    {
        $user=wp_get_current_user();
        return $user instanceof \WP_User && in_array('weact_client',(array)$user->roles,true);
    }

    public static function loginRedirect($redirect,$request,$user)
    {
        if($user instanceof \WP_User && in_array('weact_client',(array)$user->roles,true)){
            $next=class_exists(CmsBridge::class)?CmsBridge::loginReturn($request):null;
            if($next!==null)return$next;
            return admin_url('admin.php?page=weact-animals');
        }
        return $redirect;
    }

    public static function bounceHome(): void
    {
        if(!self::isClient() || wp_doing_ajax())return;
        if(class_exists(CmsBridge::class) && CmsBridge::isBootstrapRequest())return;
        if(class_exists(CmsLogout::class) && CmsLogout::isBootstrapRequest())return;
        if(class_exists(ClientManagementBridge::class) && ClientManagementBridge::isBootstrapRequest())return;
        if(class_exists(BoardLayoutBridge::class) && BoardLayoutBridge::isBootstrapRequest())return;
        if(class_exists(DomainAnimalBridge::class) && DomainAnimalBridge::isBootstrapRequest())return;
        if(class_exists(PopupBridge::class) && PopupBridge::isBootstrapRequest())return;
        if(class_exists(ScheduleBridge::class) && ScheduleBridge::isBootstrapRequest())return;
        global $pagenow;
        $page=(string)($_GET['page']??'');
        if($pagenow==='admin.php' && $page==='weact-animals')return;
        if(in_array($pagenow,['profile.php','user-edit.php'],true))return;
        wp_safe_redirect(admin_url('admin.php?page=weact-animals'));
        exit;
    }

    public static function trimMenus(): void
    {
        if(!self::isClient())return;
        global $menu;
        if(is_array($menu)){
            foreach(array_keys($menu) as$index){
                $slug=(string)($menu[$index][2]??'');
                if($slug==='' || $slug==='weact-animals' || $slug==='profile.php')continue;
                remove_menu_page($slug);
            }
        }
        foreach([
            'index.php','edit.php','upload.php','edit-comments.php','themes.php','plugins.php',
            'users.php','tools.php','options-general.php','edit.php?post_type=page',
            'edit.php?post_type=weact_page','edit.php?post_type=weact_story',
        ] as$slug)remove_menu_page($slug);
        add_menu_page('내 프로필','내 프로필','read','profile.php','','dashicons-admin-users',80);
    }

    public static function trimBar(\WP_Admin_Bar $bar): void
    {
        if(!self::isClient())return;
        foreach(['wp-logo','about','site-name','comments','new-content','customize','updates','search'] as$id){
            $bar->remove_node($id);
        }
    }
}
