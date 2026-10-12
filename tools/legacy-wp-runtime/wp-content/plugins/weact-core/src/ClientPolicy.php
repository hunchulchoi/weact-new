<?php
declare(strict_types=1);
namespace Weact;
/** Personal business permissions; native maintenance administrators keep their capabilities. */
final class ClientPolicy
{
    public const META='_weact_client_permissions';
    public const OPS=['view','create','edit','delete'];
    public static function catalog(): array
    {
        $rows=['home'=>['홈','page','home'],'about'=>['위액트 소개','page','about'],'adopt'=>['입양하기','animals','adopt']];
        foreach(CmsCategory::TABS as$key=>$label)$rows['stories.'.$key]=[$label,'stories',$key];
        $rows['stories.intro']=['활동 소식 안내','page','stories'];$rows['volunteer']=['함께하기','page','volunteer'];$rows['donate']=['후원하기','page','donate'];$out=[];
        foreach($rows as$id=>[$label,$type,$key]){
            $public=$type==='stories'?home_url('/').'?view=stories&tab='.rawurlencode($key):home_url('/').($id==='home'?'':'?view='.rawurlencode($key));
            $out[$id]=['id'=>$id,'label'=>$label,'type'=>$type,'public_url'=>$public];
            if($type==='page')$out[$id]['page_key']=$key;if($type==='stories')$out[$id]['tab']=$key;
        }
        return $out;
    }
    public static function isClient($user=null): bool
    {
        $user??=wp_get_current_user();return $user instanceof \WP_User && in_array('weact_client',(array)$user->roles,true);
    }
    public static function isDeveloper($user=null): bool
    {
        $user??=wp_get_current_user();return $user instanceof \WP_User && !self::isClient($user) && user_can($user,'manage_options');
    }
    public static function normalize($raw): array
    {
        $out=['version'=>1,'resources'=>[],'accounts'=>['create'=>false,'delete'=>false],'donations'=>false];
        if(!is_array($raw) || ($raw['version']??null)!==1)return $out;
        foreach(self::catalog() as$id=>$resource){
            $given=$raw['resources'][$id]??[];$ops=[];
            foreach(self::OPS as$op)$ops[$op]=is_array($given) && ($given[$op]??null)===true;
            if(!$ops['view'])foreach(self::OPS as$op)$ops[$op]=false;
            if(in_array($resource['type'],['page','home'],true))$ops['create']=$ops['delete']=false;
            $out['resources'][$id]=$ops;
        }
        foreach(['create','delete']as$op)$out['accounts'][$op]=is_array($raw['accounts']??null) && ($raw['accounts'][$op]??null)===true;
        $out['donations']=($raw['donations']??null)===true;return $out;
    }
    public static function policy($user=null): array
    {
        $user??=wp_get_current_user();return self::normalize($user instanceof \WP_User?get_user_meta($user->ID,self::META,true):null);
    }
    public static function allows(string $resource,string $operation,$user=null): bool
    {
        if(!isset(self::catalog()[$resource]) || !in_array($operation,self::OPS,true))return false;
        $user??=wp_get_current_user();if(self::isDeveloper($user))return true;
        if(!self::isClient($user))return $user instanceof \WP_User && user_can($user,'weact_manage');
        if(get_user_meta($user->ID,'_weact_client_disabled',true)==='1')return false;
        return self::policy($user)['resources'][$resource][$operation]??false;
    }
    public static function any(string $operation,$user=null): bool
    {
        foreach(array_keys(self::catalog())as$id)if(self::allows($id,$operation,$user))return true;return false;
    }
    public static function resourceForPost($post): ?string
    {
        if(!$post instanceof \WP_Post)return null;
        if($post->post_type==='weact_story')return 'stories.'.CmsCategory::category($post);
        if($post->post_type==='weact_page'){
            $id=$post->post_name==='stories'?'stories.intro':$post->post_name;
            if(isset(self::catalog()[$id]) && self::catalog()[$id]['type']==='page')return $id;
            $scope=get_post_meta($post->ID,'_weact_menu_resource',true);
            return is_string($scope) && isset(self::catalog()[$scope]) && self::catalog()[$scope]['type']==='page'?$scope:null;
        }
        if(in_array($post->post_type,['revision','attachment'],true) && $post->post_parent)return self::resourceForPost(get_post($post->post_parent));
        return null;
    }
    public static function canPost($post,string $op,$user=null): bool
    {
        $resource=self::resourceForPost($post);return $resource!==null && self::allows($resource,$op,$user);
    }
    public static function canEditPost($post,$user=null): bool
    {
        $user??=wp_get_current_user();
        if(self::canPost($post,'edit',$user))return true;
        if(!$post instanceof \WP_Post || !self::isClient($user))return false;
        if($post->post_type==='weact_story' && $post->post_status==='auto-draft' && (int)$post->post_author===$user->ID
            && self::canPost($post,'create',$user))return true;
        return $user->ID===get_current_user_id() && ClientGuard::canCompletePost($post);
    }
    public static function mappedCaps(array $caps,string $cap,int $userId,array $args): array
    {
        $user=get_userdata($userId);if(!self::isClient($user))return $caps;
        if(get_user_meta($userId,'_weact_client_disabled',true)==='1')return ['do_not_allow'];
        $deny=['manage_options','activate_plugins','edit_plugins','edit_theme_options','switch_themes','update_core','install_plugins','unfiltered_html','unfiltered_upload','list_users','create_users','delete_users','promote_users','edit_users','delete_user','remove_user'];
        if(in_array($cap,$deny,true))return ['do_not_allow'];
        if($cap==='edit_user')return (int)($args[0]??0)===$userId?['read']:['do_not_allow'];
        if(in_array($cap,['read_post','edit_post','delete_post'],true)){
            $post=get_post((int)($args[0]??0));$op=['read_post'=>'view','edit_post'=>'edit','delete_post'=>'delete'][$cap];
            if($op==='edit' && $post instanceof \WP_Post && in_array($post->post_type,Cms::TYPES,true))return self::canEditPost($post,$user)?['read']:['do_not_allow'];
            if($op==='edit' && $post instanceof \WP_Post && $post->post_type==='attachment' && $post->post_parent
                && (int)$post->post_author===$userId && self::canEditPost(get_post($post->post_parent),$user))return ['read'];
            if($post instanceof \WP_Post && $post->post_type==='attachment' && !$post->post_parent && (int)$post->post_author===$userId && $op!=='delete')return self::any('edit',$user) || self::any('create',$user)?['read']:['do_not_allow'];
            return self::canPost($post,$op,$user)?['read']:['do_not_allow'];
        }
        if($cap==='weact_manage')return self::allows('adopt','view',$user)?['read']:['do_not_allow'];
        if($cap==='upload_files')return self::any('edit',$user) || self::any('create',$user)?['read']:['do_not_allow'];
        if(str_contains($cap,'weact_contents')){
            $op=str_starts_with($cap,'delete_')?'delete':(str_starts_with($cap,'read_')?'view':'edit');
            $allowed=self::any($op,$user) || ($cap==='edit_weact_contents' && self::any('create',$user));
            return $allowed?['read']:['do_not_allow'];
        }
        return $caps;
    }
    public static function initializeDemo($user): void
    {
        if(!$user instanceof \WP_User || !self::isClient($user) || !isset(DemoLogin::USERS[$user->user_login]) || metadata_exists('user',$user->ID,self::META))return;
        $policy=['version'=>1,'resources'=>[],'accounts'=>['create'=>false,'delete'=>false],'donations'=>false];
        foreach(self::catalog() as$id=>$row)$policy['resources'][$id]=['view'=>true,'create'=>in_array($row['type'],['stories','animals'],true),'edit'=>true,'delete'=>false];
        if(class_exists(ClientAccounts::class))ClientAccounts::initializeDemoPolicy($user,self::normalize($policy));
        else add_user_meta($user->ID,self::META,self::normalize($policy),true);
    }
    public static function register(): void
    {
        add_filter('map_meta_cap',[self::class,'mappedCaps'],PHP_INT_MAX,4);
        add_filter('wp_authenticate_user',static function($user){return $user instanceof \WP_User && self::isClient($user) && get_user_meta($user->ID,'_weact_client_disabled',true)==='1'?new \WP_Error('weact_account_disabled','이 계정은 비활성 상태입니다.'):$user;},20);
        add_filter('rest_pre_dispatch',[ClientGuard::class,'rest'],5,3);
        add_filter('rest_weact_page_query',[ClientGuard::class,'query'],50,2);
        add_filter('rest_weact_story_query',[ClientGuard::class,'query'],50,2);
        add_filter('ajax_query_attachments_args',[ClientGuard::class,'attachments'],50);
        add_action('pre_get_posts',[ClientGuard::class,'adminQuery'],50);
        add_action('admin_init',[ClientGuard::class,'admin'],1);
        add_filter('delete_post_metadata',[ClientGuard::class,'deleteMetadata'],50,5);
        add_filter('update_post_metadata_by_mid',[ClientGuard::class,'updateMetadataByMid'],50,4);
        add_filter('delete_post_metadata_by_mid',[ClientGuard::class,'deleteMetadataByMid'],50,2);
        add_filter('wp_insert_post_empty_content',[ClientGuard::class,'emptyContent'],PHP_INT_MAX,2);
        add_filter('pre_trash_post',[ClientGuard::class,'trash'],PHP_INT_MAX,3);
        add_filter('pre_delete_post',[ClientGuard::class,'delete'],PHP_INT_MAX,3);
        add_filter('pre_delete_attachment',[ClientGuard::class,'delete'],PHP_INT_MAX,3);
        add_filter('pre_untrash_post',[ClientGuard::class,'untrash'],PHP_INT_MAX,3);
        add_action('wp_after_insert_post',[ClientGuard::class,'finish'],PHP_INT_MAX,4);
        add_filter('rest_request_after_callbacks',[ClientGuard::class,'finishRest'],PHP_INT_MAX,3);
        add_filter('add_post_metadata',[ClientGuard::class,'metadata'],50,5);
        add_filter('update_post_metadata',[ClientGuard::class,'metadata'],50,5);
        add_action('save_post_weact_story',[ClientGuard::class,'initialize'],15,3);
        foreach(['weact_page','weact_story']as$type)add_filter('rest_pre_insert_'.$type,[ClientGuard::class,'save'],5,2);
    }
}
