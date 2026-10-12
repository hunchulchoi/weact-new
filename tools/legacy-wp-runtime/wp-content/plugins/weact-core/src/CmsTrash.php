<?php
declare(strict_types=1);
namespace Weact;

/** Reversible fixture state only. No deletion, public restore or automatic purge. */
final class CmsTrash
{
    public const STATE='_weact_next_cms_trash_state';
    private const RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
    public static function input(array $raw): array|\WP_Error
    {
        if(count($raw)!==4 || array_diff(array_keys($raw),['id','resource','version','mutationId'])
            || !is_string($raw['id']??null) || !preg_match('/^wp:([1-9][0-9]{0,15})$/D',$raw['id'],$m)
            || (int)$m[1]>9007199254740991 || (string)(int)$m[1]!==$m[1]
            || !is_string($raw['resource']??null) || !in_array($raw['resource'],self::RESOURCES,true)
            || !is_string($raw['version']??null) || !preg_match('/^sha256:[a-f0-9]{64}$/D',$raw['version'])
            || !is_string($raw['mutationId']??null) || !self::uuid($raw['mutationId']))return CmsMutation::error('INVALID_REQUEST',400);
        return ['id'=>$raw['id'],'resource'=>$raw['resource'],'version'=>$raw['version'],'mutationId'=>$raw['mutationId']];
    }
    private static function uuid($value): bool {return is_string($value) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$value);}
    public static function authorize(\WP_Post $post,string $action): array|\WP_Error
    {
        $actor=get_current_user_id();$run=get_post_meta($post->ID,'_weact_next_cms_fixture_run',true);$resource='stories.'.CmsCategory::category($post);
        if(!CmsMutation::enabled() || $actor<1 || $post->post_type!=='weact_story' || !in_array($post->post_status,['draft','publish','trash'],true)
            || (int)$post->post_author!==$actor || $post->post_password!=='' || !in_array($action,['trash','untrash'],true) || !self::uuid($run)
            || !is_string($public=get_post_meta($post->ID,'_weact_public_id',true)) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$public))return CmsMutation::error('FORBIDDEN',403);
        $permission=CmsBridge::deletionPermission($post);if($permission instanceof \WP_Error)return $permission;
        $grant=get_user_meta($actor,'_weact_next_cms_fixture_trash_grant',true);
        if(!is_array($grant) || count($grant)!==5 || array_diff(array_keys($grant),['version','run','resources','actions','expiresAt'])
            || ($grant['version']??null)!==1 || ($grant['run']??null)!==$run || !is_int($grant['expiresAt']??null)
            || $grant['expiresAt']<=time() || $grant['expiresAt']>time()+3600
            || !is_array($grant['resources']??null) || !array_is_list($grant['resources']) || !$grant['resources'] || count($grant['resources'])>5
            || !is_array($grant['actions']??null) || !array_is_list($grant['actions']) || !$grant['actions'] || count($grant['actions'])>2)return CmsMutation::error('FORBIDDEN',403);
        foreach(['resources'=>self::RESOURCES,'actions'=>['trash','untrash']]as$key=>$known){$seen=[];foreach($grant[$key]as$value){
            if(!is_string($value) || !in_array($value,$known,true) || isset($seen[$value]))return CmsMutation::error('FORBIDDEN',403);$seen[$value]=true;
        }}
        return in_array($resource,$grant['resources'],true) && in_array($action,$grant['actions'],true)?$grant:CmsMutation::error('FORBIDDEN',403);
    }
    public static function flags(\WP_Post $post): array
    {
        return ['trash'=>in_array($post->post_status,['draft','publish'],true) && !(self::authorize($post,'trash') instanceof \WP_Error),
            'untrash'=>$post->post_status==='trash' && !(self::authorize($post,'untrash') instanceof \WP_Error)];
    }
    public static function target(\WP_Post $post,string $action): array|\WP_Error
    {
        if(($action==='trash' && !in_array($post->post_status,['draft','publish'],true)) || ($action==='untrash' && $post->post_status!=='trash')
            || !in_array($action,['trash','untrash'],true))return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        foreach([$post->post_date,$post->post_date_gmt]as$date){
            $parsed=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$date,new \DateTimeZone('UTC'));
            if(!$parsed || $parsed->format('Y-m-d H:i:s')!==$date || $date==='0000-00-00 00:00:00')return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        }
        foreach(['_wp_desired_post_slug','_wp_trash_meta_status','_wp_trash_meta_time','_wp_trash_meta_comments_status']as$key)
            if(get_post_meta($post->ID,$key,false)!==[])return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        if($action==='untrash'){
            $state=get_post_meta($post->ID,self::STATE,true);
            if(!is_array($state) || get_post_meta($post->ID,self::STATE,false)!==[$state] || count($state)!==4 || array_diff(array_keys($state),['version','status','date','dateGmt']) || ($state['version']??null)!==1
                || !in_array($state['status']??null,['draft','publish'],true) || ($state['date']??null)!==$post->post_date || ($state['dateGmt']??null)!==$post->post_date_gmt)
                return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        }elseif(get_post_meta($post->ID,self::STATE,false)!==[])return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        return ['status'=>$action==='trash'?'trash':'draft','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt];
    }
    public static function trash(array $input): array|\WP_Error {return CmsMutation::trash($input,'trash');}
    public static function untrash(array $input): array|\WP_Error {return CmsMutation::trash($input,'untrash');}
    /** WP adds __trashed before this native filter. Keep this locked UUID-based slug intact. */
    public static function slugFilter(\WP_Post $owner,array $target): callable
    {
        $id=$owner->ID;$type=$owner->post_type;$slug=$owner->post_name;
        return static function(array $data,array $postarr,array $raw,bool $update)use($id,$type,$slug,$target):array{
            if($update && (int)($raw['ID']??0)===$id && ($data['post_type']??null)===$type && ($data['post_status']??null)===$target['status'])$data['post_name']=wp_slash($slug);
            return $data;
        };
    }
    public static function nativeGuard($result,\WP_Post $post)
    {
        return $post->post_type==='weact_story' && self::uuid(get_post_meta($post->ID,'_weact_next_cms_fixture_run',true))?false:$result;
    }
    public static function deletionGuard($result,\WP_Post $post)
    {
        return $post->post_type==='weact_story' && self::uuid(get_post_meta($post->ID,'_weact_next_cms_fixture_run',true))
            && get_post_meta($post->ID,self::STATE,true)!==''?false:$result;
    }
    public static function register(): void
    {
        // Guards remain effective after write scope is disabled; no native bypass or purge of owned trash.
        add_filter('pre_trash_post',[self::class,'nativeGuard'],PHP_INT_MAX,2);
        add_filter('pre_untrash_post',[self::class,'nativeGuard'],PHP_INT_MAX,2);
        add_filter('pre_delete_post',[self::class,'deletionGuard'],PHP_INT_MAX,2);
    }
}
