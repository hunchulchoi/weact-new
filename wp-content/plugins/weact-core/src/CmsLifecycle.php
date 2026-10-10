<?php
declare(strict_types=1);
namespace Weact;

/** Explicit publication authority for owned stage fixtures; ordinary edit never implies publish. */
final class CmsLifecycle
{
    private const RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
    private const ACTIONS=['publish','unpublish','editPublished'];
    public static function authorize(\WP_Post $post,string $action): array|\WP_Error
    {
        $actor=get_current_user_id();$run=get_post_meta($post->ID,'_weact_next_cms_fixture_run',true);
        $uuid=get_post_meta($post->ID,'_weact_public_id',true);$resource='stories.'.CmsCategory::category($post);
        if(!CmsMutation::enabled() || $actor<1 || $post->post_type!=='weact_story' || !in_array($post->post_status,['draft','publish'],true)
            || (int)$post->post_author!==$actor || $post->post_password!=='' || !in_array($action,self::ACTIONS,true)
            || !is_string($run) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)
            || !is_string($uuid) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid))return CmsMutation::error('FORBIDDEN',403);
        $permission=CmsBridge::publicationPermission($post,$action);if($permission instanceof \WP_Error)return$permission;
        $grant=get_user_meta($actor,'_weact_next_cms_fixture_lifecycle_grant',true);
        if(!is_array($grant) || count($grant)!==5 || array_diff(array_keys($grant),['version','run','resources','actions','expiresAt'])
            || ($grant['version']??null)!==1 || ($grant['run']??null)!==$run
            || !is_int($grant['expiresAt']??null) || $grant['expiresAt']<=time() || $grant['expiresAt']>time()+3600
            || !is_array($grant['resources']??null) || !array_is_list($grant['resources']) || !$grant['resources'] || count($grant['resources'])>5
            || !is_array($grant['actions']??null) || !array_is_list($grant['actions']) || !$grant['actions'] || count($grant['actions'])>3)return CmsMutation::error('FORBIDDEN',403);
        foreach(['resources'=>self::RESOURCES,'actions'=>self::ACTIONS]as$key=>$known){$seen=[];foreach($grant[$key]as$value){
            if(!is_string($value) || !in_array($value,$known,true) || isset($seen[$value]))return CmsMutation::error('FORBIDDEN',403);$seen[$value]=true;
        }}
        return in_array($resource,$grant['resources'],true) && in_array($action,$grant['actions'],true)
            && ($action==='editPublished' || in_array('editPublished',$grant['actions'],true))?$grant:CmsMutation::error('FORBIDDEN',403);
    }
    public static function flags(\WP_Post $post): array
    {
        return ['publish'=>$post->post_status==='draft' && !(self::authorize($post,'publish') instanceof \WP_Error),
            'unpublish'=>$post->post_status==='publish' && !(self::authorize($post,'editPublished') instanceof \WP_Error) && !(self::authorize($post,'unpublish') instanceof \WP_Error)];
    }
    public static function state(\WP_Post $post): array
    {
        return ['version'=>1,'status'=>$post->post_status,'date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt];
    }
    /** SQL DATETIME(6) adds zero microseconds to WP's exact second-precision dates. */
    public static function projectionDateMatches($stored,string $native): bool
    {
        return is_string($stored) && ($stored===$native || $stored===$native.'.000000');
    }
    /** Select dates once. Republish gets a new server publication time; other writes preserve dates. */
    public static function target(\WP_Post $post,string $intent): array|\WP_Error
    {
        $status=$post->post_status;
        if($intent==='save' && in_array($status,['private','future'],true)){
            if($status==='future' && ($post->post_date_gmt==='0000-00-00 00:00:00' || $post->post_date_gmt<=gmdate('Y-m-d H:i:s')))return CmsMutation::error('UNSUPPORTED_CONTENT',422);
            return ['status'=>$status,'date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt];
        }
        if(!in_array($status,['draft','publish'],true) || !in_array($intent,['draft','save','publish','unpublish'],true)
            || ($intent==='draft' && $status!=='draft') || ($intent==='publish' && $status!=='draft') || ($intent==='unpublish' && $status!=='publish'))return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        if($status==='publish'){
            $gmt=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$post->post_date_gmt,new \DateTimeZone('UTC'));
            $local=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$post->post_date,new \DateTimeZone('UTC'));
            if(!$gmt || !$local || $gmt->format('Y-m-d H:i:s')!==$post->post_date_gmt || $local->format('Y-m-d H:i:s')!==$post->post_date
                || $post->post_date_gmt==='0000-00-00 00:00:00' || $post->post_date_gmt>gmdate('Y-m-d H:i:s'))return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        }
        if($intent==='publish'){$gmt=current_time('mysql',true);return ['status'=>'publish','date'=>get_date_from_gmt($gmt),'dateGmt'=>$gmt];}
        return ['status'=>$intent==='unpublish'?'draft':$status,'date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt];
    }
}
