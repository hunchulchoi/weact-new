<?php
/**
 * Plugin Name: WEACT Core
 * Description: 개체·사진·상태·공개 권한을 관리하는 독립 도메인 모듈.
 * Version: 0.1.0
 * Requires PHP: 8.2
 */
declare(strict_types=1);
if (!defined('ABSPATH')) { exit; }
foreach (['Animal','ExternalVideo','Policy','Schema','CmsCategory','CmsOrder','Cms','CmsDemoScope','CmsDraftPilot','CmsBridge','CmsLogout','ClientAccountAccess','ClientManagementBridge','ClientPermissionChangeInput','ClientPermissionReauthentication','ClientPermissionMutation','ClientPermissionMutationBridge','ClientAccountChangeInput','ClientAccountReauthentication','ClientAccountNativeCreate','ClientAccountCreation','ClientAccountMutation','ClientAccountMutationBridge','DomainAnimalBridge','DomainAnimalDashboard','ClientManagementResourceAccess','PopupInput','PopupBridge','PopupMutation','ScheduleInput','ScheduleBridge','ScheduleMutation','DomainAnimalPhotoBridge','DomainAnimalThumbnailBridge','DomainAnimalMutationInput','DomainAnimalMutation','DomainAnimalStateInput','DomainAnimalStateMutation','CmsStorageGuard','CmsMutationInput','CmsCreateInput','CmsEditorTitle','CmsCreate','CmsLifecycle','CmsVisibility','CmsTrash','CmsRevision','CmsEditorTable','CmsEditorLinkCard','CmsEditorBody','CmsMutation','CmsUploadInput','CmsUpload','CmsEditor','ClientEditorChrome','SearchText','Nori','CmsSearch','CmsEffects','CmsRedirect','CmsBoard','BoardLayoutBridge','CmsMedia','Contents','PublicContentBridge','PublicRichBodyParser','PublicPageBridge','PublicContentBatchBridge','PublicContentPhotoBridge','PublicStoriesBridge','PublicHero','Repository','RestApi','ImageProcessor','SigV4','Storage','Media','Maintenance','Collector','GarbageCollector','HtmlCache','ImageCache','MigrationManifest','MigrationDryRun','AdminChrome','DemoLogin','Admin'] as $class) { require_once __DIR__.'/src/'.$class.'.php'; }
\Weact\ClientAccountAccess::register();
\Weact\CmsEditor::register();
\Weact\ClientEditorChrome::register();
\Weact\AdminChrome::register();
\Weact\DemoLogin::register();
\Weact\Admin::register();
\Weact\CmsOrder::register();
\Weact\Cms::register();
\Weact\CmsBridge::register();
\Weact\CmsLogout::register();
\Weact\ClientManagementBridge::register();
\Weact\ClientPermissionMutationBridge::register();
\Weact\ClientAccountMutationBridge::register();
\Weact\DomainAnimalBridge::register();
\Weact\DomainAnimalDashboard::register();
\Weact\PopupBridge::register();
\Weact\ScheduleBridge::register();
\Weact\DomainAnimalPhotoBridge::register();
\Weact\DomainAnimalThumbnailBridge::register();
\Weact\DomainAnimalMutation::register();
\Weact\DomainAnimalStateMutation::register();
\Weact\CmsStorageGuard::register();
\Weact\CmsMutation::register();
\Weact\CmsVisibility::register();
\Weact\CmsTrash::register();
\Weact\CmsSearch::register();
\Weact\CmsEffects::register();
\Weact\CmsRedirect::register();
\Weact\CmsBoard::register();
\Weact\BoardLayoutBridge::register();
(new \Weact\CmsMedia())->register();
\Weact\Maintenance::register();
\Weact\MigrationDryRun::register();
\Weact\PublicContentBridge::register();
\Weact\PublicPageBridge::register();
\Weact\PublicContentPhotoBridge::register();
\Weact\PublicStoriesBridge::register();
add_action('rest_api_init',[\Weact\RestApi::class,'register']);
add_filter('rest_post_dispatch',function($response,$server,$request){
    if(str_starts_with($request->get_route(),'/weact/v1/')){
        $response->header('Cache-Control','private, no-store');
        $response->header('X-Content-Type-Options','nosniff');
    }
    return $response;
},10,3);

register_activation_hook(__FILE__, function (): void {
    global $wpdb;
    \Weact\Schema::install($wpdb,getenv('WEACT_SCHEMA_PATH') ?: '/workspace/db/schema.sql');
    $admin = get_role('administrator');
    if ($admin) { $admin->add_cap('weact_manage'); $admin->add_cap('weact_admin'); }
    add_role('weact_operator','위액트 운영자',['read'=>true,'weact_manage'=>true]);
    add_role('weact_client','클라이언트 관리자',['read'=>true,'weact_manage'=>true]);
});

function weact_role(): string {
    if (current_user_can('weact_admin')) { return 'admin'; }
    if (current_user_can('weact_manage')) { return 'operator'; }
    return 'guest';
}

register_deactivation_hook(__FILE__,function(){wp_clear_scheduled_hook('weact_media_tick');});
