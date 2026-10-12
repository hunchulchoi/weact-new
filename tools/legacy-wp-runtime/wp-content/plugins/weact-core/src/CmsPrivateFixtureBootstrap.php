<?php
declare(strict_types=1);
namespace Weact;

/** Clone-only startup restriction. Not a grant or complete WordPress write sandbox. */
final class CmsPrivateFixtureBootstrap
{
    private const ERROR='Private CMS fixture bootstrap refused';
    private const INIT=[
        [AdminChrome::class,'ensureRole',5],
        [DemoLogin::class,'ensureUsers',20],
        [Cms::class,'grantRoles',20],
        [CmsVisibility::class,'reconcile',30],
        [CmsEffects::class,'reconcile',31],
    ];
    // Core installs these exact checks at admin_init priority 10. A private
    // CMS session request does not need update checks or their transient writes.
    private const ADMIN_UPDATES=['_maybe_update_core','_maybe_update_plugins','_maybe_update_themes'];
    private static function context(): array
    {
        global $wpdb;
        $expected=[
            'WEACT_NEXT_CMS_PRIVATE_FIXTURE'=>'1',
            'WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN'=>'http://127.0.0.1:18082',
            'WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1',
            'WEACT_DATA_SCOPE'=>'weact-new',
            'WEACT_WORKER_ENABLED'=>'0',
            'WEACT_DEMO'=>'0',
            'WEACT_SEARCH_HTTP_SERVE_ALLOW'=>'0',
        ];
        foreach($expected as$key=>$value)if(getenv($key)!==$value)throw new \RuntimeException(self::ERROR);
        $run=getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN');
        if(!is_string($run)||!preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)
            ||!function_exists('wp_get_environment_type')||wp_get_environment_type()!=='staging'
            ||!is_object($wpdb)||($wpdb->prefix??null)!=='weactnew_'
            ||!defined('DISABLE_WP_CRON')||DISABLE_WP_CRON!==true)throw new \RuntimeException(self::ERROR);
        $scope=getenv('WEACT_NEXT_CMS_WRITE_SCOPE');$allow=getenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW');$pilotRun=getenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN');
        if($scope!=='fixture' && !($scope==='disabled'&&$allow==='1'&&$pilotRun===$run))throw new \RuntimeException(self::ERROR);
        // Pin both modes and even unused dedicated flags: no mid-startup switch.
        return $expected+['run'=>$run,'prefix'=>$wpdb->prefix,'environment'=>'staging',
            'writeScope'=>$scope,'mode'=>$scope==='fixture'?'fixture':'draftPilot','draftPilotAllow'=>$allow,'draftPilotRun'=>$pilotRun];
    }
    private static function prune(array $context): void
    {
        if(self::context()!==$context)throw new \RuntimeException(self::ERROR);
        foreach(self::INIT as[$class,$method,$priority]){
            if(!class_exists($class,false))throw new \RuntimeException(self::ERROR);
            remove_action('init',[$class,$method],$priority);
        }
        foreach(self::ADMIN_UPDATES as$callback)remove_action('admin_init',$callback,10);
    }
    /** @internal Optional class loading is inert outside the private clone.
     * The clone-only MU script requires explicit valid configuration; refusal
     * aborts the request rather than running the normal automatic callbacks.
     */
    public static function register(bool $required=false): bool
    {
        $flag=getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE');
        if(!$required&&($flag===false||$flag==='0'))return false;
        $context=self::context();
        add_action('plugins_loaded',static function()use($context):void{self::prune($context);},PHP_INT_MAX);
        // Recheck mutable process configuration before any native init callback.
        add_action('init',static function()use($context):void{self::prune($context);},PHP_INT_MIN);
        // Recheck the captured private context before admin-post's admin_init.
        add_action('admin_init',static function()use($context):void{self::prune($context);},PHP_INT_MIN);
        return true;
    }
}
