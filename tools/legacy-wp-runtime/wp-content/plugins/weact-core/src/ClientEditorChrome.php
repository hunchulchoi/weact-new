<?php
declare(strict_types=1);
namespace Weact;

/** Client presentation only; object authorization remains in the CMS policy. */
final class ClientEditorChrome
{
    public static function register(): void
    {
        add_filter('block_editor_settings_all',[self::class,'settings'],110,2);
        // Run before Core's directory enqueue action, only on this editor.
        add_action('enqueue_block_editor_assets',[self::class,'enqueue'],0);
        add_filter('admin_body_class',[self::class,'bodyClass']);
        add_filter('should_load_remote_block_patterns',[self::class,'remotePatterns']);
    }
    private static function client(): bool
    {
        $client=class_exists(ClientPolicy::class)?ClientPolicy::isClient():
            (class_exists(AdminChrome::class) && AdminChrome::isClient());
        if($client)return true;
        // The existing native CMS operator needs the same simple presentation
        // before scoped client policy is deployed; this grants no capability.
        $user=wp_get_current_user();
        return $user instanceof \WP_User && in_array('weact_operator',(array)$user->roles,true)
            && !in_array('administrator',(array)$user->roles,true);
    }
    private static function screen(): bool
    {
        if(!self::client() || !function_exists('get_current_screen'))return false;
        $screen=get_current_screen();
        return $screen && in_array($screen->post_type??'',Cms::TYPES,true)
            && (!method_exists($screen,'is_block_editor') || $screen->is_block_editor());
    }
    public static function settings(array $settings,$context): array
    {
        if(!self::client() || !(($context->post??null) instanceof \WP_Post)
            || !in_array($context->post->post_type,Cms::TYPES,true)
            || (isset($context->name) && $context->name!=='core/edit-post'))return $settings;
        foreach(['codeEditingEnabled','canLockBlocks','canEditCSS','enableCustomFields','supportsTemplateMode',
            'enableOpenverseMediaCategory','__experimentalBlockDirectory']as$key)$settings[$key]=false;
        foreach(['availableTemplates','__experimentalBlockPatterns','__experimentalAdditionalBlockPatterns',
            '__experimentalBlockPatternCategories','__experimentalAdditionalBlockPatternCategories']as$key)$settings[$key]=[];
        return $settings;
    }
    public static function remotePatterns(bool $load): bool
    {return self::screen()?false:$load;}
    public static function bodyClass(string $classes): string
    {return self::screen()?$classes.' weact-client-editor-chrome':$classes;}
    public static function enqueue(): void
    {
        if(!self::screen())return;
        remove_action('enqueue_block_editor_assets','wp_enqueue_editor_block_directory_assets');
        $directory=dirname(__DIR__);$plugin=$directory.'/weact-core.php';
        wp_enqueue_style('weact-client-editor-chrome',plugins_url('assets/client-editor-chrome.css',$plugin),[],
            hash_file('sha256',$directory.'/assets/client-editor-chrome.css'));
        wp_enqueue_script('weact-client-editor-chrome',plugins_url('assets/client-editor-chrome.js',$plugin),
            ['wp-editor','wp-data','wp-dom-ready'],hash_file('sha256',$directory.'/assets/client-editor-chrome.js'),true);
        wp_add_inline_script('weact-client-editor-chrome','window.WEACTClientEditorChrome='.wp_json_encode(['enabled'=>true]).';','before');
    }
}
