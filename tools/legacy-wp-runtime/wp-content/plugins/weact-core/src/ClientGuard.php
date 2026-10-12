<?php
declare(strict_types=1);
namespace Weact;
/** The same object policy gates native routes, collections, editor saves and domain APIs. */
final class ClientGuard
{
    private static ?string $creationTab=null;
    private static array $completion=[];
    private static array $writeTabs=[];
    private const IDENTITIES=['_weact_public_id','_weact_menu_resource','_weact_cms_import_source_url','_weact_cms_import_pending',
        '_weact_cms_imported','_weact_cms_import_state','_weact_cms_import_fingerprint','_weact_source_observed_at',
        '_weact_source_published_at','_weact_cms_content_quality'];
    private const SCOPES=['_weact_board_tab','_weact_content_kind'];
    private static function ownAutoDraft($post): bool
    {return $post instanceof \WP_Post && $post->post_type==='weact_story' && $post->post_status==='auto-draft'
        && (int)$post->post_author===get_current_user_id() && ClientPolicy::canPost($post,'create');}
    private static function writable($post): bool
    {return $post instanceof \WP_Post && $post->post_type==='attachment'?current_user_can('edit_post',$post->ID):
        (ClientPolicy::canPost($post,'edit') || self::ownAutoDraft($post));}
    private static function assetsValid($old,array $data): bool
    {try{return !class_exists(ClientAssetGuard::class) || ClientAssetGuard::validate($old,$data);}catch(\Throwable $e){return false;}}
    private static function thumbnailValid(int $id,$value): bool
    {try{return !class_exists(ClientAssetGuard::class) || ClientAssetGuard::thumbnail($id,$value);}catch(\Throwable $e){return false;}}
    public static function canCompletePost($post): bool
    {
        $plan=$post instanceof \WP_Post?(self::$completion[$post->ID]??null):null;
        return is_array($plan) && (int)$post->post_author===$plan['author'] && $post->post_type==='weact_story'
            && $post->post_status==='draft' && CmsCategory::category($post)===$plan['tab']
            && ClientPolicy::allows('stories.'.$plan['tab'],'create');
    }
    public static function finish(int $id,$post=null,$update=false,$before=null): void {unset(self::$completion[$id],self::$writeTabs[$id]);}
    public static function finishRest($response,$handler=null,$request=null)
    {self::$completion=[];self::$writeTabs=[];self::$creationTab=null;return $response;}
    private static function tabAfter($post,array $meta): ?string
    {
        if(array_key_exists('_weact_board_tab',$meta))return is_string($meta['_weact_board_tab']) && isset(CmsCategory::TABS[$meta['_weact_board_tab']])?$meta['_weact_board_tab']:null;
        $explicit=get_post_meta($post->ID,'_weact_board_tab',true);
        if(is_string($explicit) && isset(CmsCategory::TABS[$explicit]))return $explicit;
        $immutable=get_post_meta($post->ID,'_weact_cms_import_source_url',true);
        $url=$immutable?:($meta['_weact_source_url']??get_post_meta($post->ID,'_weact_source_url',true));
        $source=is_string($url) && $url!==''?CmsCategory::fromSource($url):null;if($source!==null)return $source;
        $kind=$meta['_weact_content_kind']??get_post_meta($post->ID,'_weact_content_kind',true);
        return in_array($kind,['notice','report'],true)?$kind:'rescue';
    }
    private static function denied(): \WP_Error{return new \WP_Error('weact_scope_forbidden','이 메뉴의 작업 권한이 없습니다.',['status'=>403]);}
    public static function allowedIds(?string $type=null): array
    {
        $posts=get_posts(['post_type'=>$type?:Cms::TYPES,'post_status'=>['publish','draft','pending','private','future','trash','auto-draft'],
            'numberposts'=>-1,'suppress_filters'=>true,'_weact_client_unscoped'=>true,'update_post_meta_cache'=>true]);
        return array_map(static fn($p)=>(int)$p->ID,array_values(array_filter($posts,static fn($p)=>ClientPolicy::canPost($p,'view'))));
    }
    public static function query(array $args,$request): array
    {
        if(!ClientPolicy::isClient())return $args;
        $ids=self::allowedIds();if(isset($args['post__in']))$ids=array_intersect($ids,$args['post__in']);$args['post__in']=array_values($ids)?:[0];return $args;
    }
    public static function adminQuery($query): void
    {
        if(!ClientPolicy::isClient() || !is_admin() || $query->get('_weact_client_unscoped'))return;
        $type=$query->get('post_type');if(!in_array($type,Cms::TYPES,true))return;
        $query->set('post__in',self::allowedIds($type)?:[0]);
    }
    public static function attachments(array $args): array
    {
        if(!ClientPolicy::isClient())return $args;
        $parents=self::allowedIds();global $wpdb;
        $in=$parents?implode(',',array_map('intval',$parents)):'0';
        $ids=$wpdb->get_col($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_type='attachment' AND (post_parent IN ($in) OR (post_parent=0 AND post_author=%d))",get_current_user_id()));
        if($wpdb->last_error)$ids=[];$args['post__in']=array_map('intval',$ids)?:[0];return $args;
    }
    public static function rest($result,$server,$request)
    {
        if(!ClientPolicy::isClient())return $result;
        if(get_user_meta(get_current_user_id(),'_weact_client_disabled',true)==='1')return self::denied();
        $route=$request->get_route();$method=$request->get_method();
        if(preg_match('#^/weact/v1/manage/cms/([1-9][0-9]*)/preview/?$#D',$route,$preview))return $method==='GET' && ClientPolicy::canPost(get_post((int)$preview[1]),'view')?$result:self::denied();
        if(str_starts_with($route,'/weact/v1/manage/') && !preg_match('#^/weact/v1/manage/(?:workspace|cms-items|cms-detail|client-permissions|client-accounts|dashboard|link-card|home)(?:/|$)#',$route)){
            $op=$method==='GET'?'view':'edit';
            if(preg_match('#^/weact/v1/manage/animals/?$#D',$route) && $method==='POST')$op='create';
            if(!ClientPolicy::allows('adopt',$op))return self::denied();return $result;
        }
        if(preg_match('#^/wp/v2/(?:weact-pages|weact-stories)(?:/([1-9][0-9]*)(?:/(?:autosaves|revisions)(?:/[1-9][0-9]*)?)?)?/?$#D',$route,$m)){
            if(!empty($m[1])){
                $post=get_post((int)$m[1]);$op=$method==='GET'?'view':($method==='DELETE'?'delete':'edit');
                if(!($op==='edit'?self::writable($post):ClientPolicy::canPost($post,$op)))return self::denied();
                if($method==='DELETE' && $request->get_param('force'))return self::denied();
            }elseif($method!=='GET'){
                $type=str_contains($route,'weact-stories')?'weact_story':'weact_page';$body=$request->get_json_params()??[];
                $tab=$body['meta']['_weact_board_tab']??'';
                if($method!=='POST' || $type!=='weact_story' || !is_string($tab) || !isset(CmsCategory::TABS[$tab]) || !ClientPolicy::allows('stories.'.$tab,'create'))return self::denied();
                if(in_array($body['status']??'draft',['publish','future'],true) && !ClientPolicy::allows('stories.'.$tab,'edit'))return self::denied();
                self::$creationTab=$tab;
            }
            return $result;
        }
        if(preg_match('#^/wp/v2/media(?:/([1-9][0-9]*))?/?$#D',$route,$m)){
            if(!empty($m[1])){
                if($method==='DELETE')return self::denied();
                $post=get_post((int)$m[1]);$op=$method==='GET'?'view':($method==='DELETE'?'delete':'edit');
                if(!current_user_can($op==='view'?'read_post':($op==='delete'?'delete_post':'edit_post'),(int)$m[1]))return self::denied();
            }elseif($method==='GET'){
                // Native media collection is constrained with the same parent-object scope.
                add_filter('rest_attachment_query',static fn($args)=>self::attachments($args),50);
            }elseif(!current_user_can('upload_files'))return self::denied();
            $parent=$request->get_param('post');if($parent && !self::writable(get_post((int)$parent)))return self::denied();return $result;
        }
        if(preg_match('#^/wp/v2/(?:users|settings|plugins|themes|templates|template-parts|posts|pages|blocks|menus)(?:/|$)#',$route)){
            if($route==='/wp/v2/users/me' && $method==='GET')return $result;return self::denied();
        }
        return $result;
    }
    public static function save($post,$request)
    {
        if(!ClientPolicy::isClient())return $post;
        $id=(int)($post->ID??0);$old=$id?get_post($id):null;$body=$request->get_json_params()??[];
        if(array_key_exists('meta',$body) && !is_array($body['meta']))return self::denied();
        $meta=$body['meta']??[];
        foreach(['_weact_board_tab','_weact_content_kind']as$key)if(array_key_exists($key,$meta) && !is_string($meta[$key]))return self::denied();
        if(!is_array($meta) || isset($meta['_weact_menu_resource'],$meta['_weact_public_id']) || isset($meta['_weact_menu_resource']) || isset($meta['_weact_public_id']))return self::denied();
        foreach(array_keys($meta)as$key)if(!in_array($key,['_weact_board_tab','_weact_content_kind','_weact_source_url'],true))return self::denied();
        if(isset($post->post_author) && (int)$post->post_author!==($old?(int)$old->post_author:get_current_user_id()))return self::denied();
        if($old && !self::writable($old))return self::denied();
        if($old && $old->post_type==='weact_page' && isset($post->post_name) && $post->post_name!==$old->post_name)return self::denied();
        if(($post->post_type??$old?->post_type)==='weact_story'){
            $tab=$old?self::tabAfter($old,$meta):($meta['_weact_board_tab']??'');
            $op=$old && !self::ownAutoDraft($old)?'edit':'create';if(!is_string($tab) || !isset(CmsCategory::TABS[$tab]) || !ClientPolicy::allows('stories.'.$tab,$op))return self::denied();
            if(($old && self::ownAutoDraft($old) || !$old) && !ClientPolicy::allows('stories.'.$tab,'edit')
                && (($old && $tab!==CmsCategory::category($old)) || !in_array($post->post_status??'draft',['auto-draft','draft'],true)))return self::denied();
            if(isset($meta['_weact_content_kind']) && $meta['_weact_content_kind']!==CmsCategory::kind($tab))return self::denied();
            if(in_array($post->post_status??'draft',['publish','future'],true) && !ClientPolicy::allows('stories.'.$tab,'edit'))return self::denied();
        }
        if(!self::assetsValid($old,(array)$post+$body))return self::denied();
        if($old && $old->post_type==='weact_story')self::$writeTabs[$id]=$tab;
        return $post;
    }
    public static function metadata($check,$id,$key,$value,$previous=null)
    {
        if(!ClientPolicy::isClient())return $check;
        $post=get_post((int)$id);if(!$post instanceof \WP_Post || !in_array($post->post_type,Cms::TYPES,true))return $check;
        if(!self::writable($post) && !self::canCompletePost($post))return false;
        if(in_array($key,self::IDENTITIES,true) && $key!=='_weact_public_id')return false;
        if($key==='_weact_menu_resource')return false;
        if($key==='_weact_public_id' && (get_post_meta($id,$key,true)!=='' || !is_string($value) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D',$value)))return false;
        if($key==='_weact_board_tab'){
            if(!is_string($value) || !isset(CmsCategory::TABS[$value]))return false;
            if(!ClientPolicy::allows('stories.'.$value,'edit') && !((self::ownAutoDraft($post) || self::canCompletePost($post)) && $value===CmsCategory::category($post)))return false;
        }
        if($post->post_type==='weact_story' && in_array($key,['_weact_content_kind','_weact_source_url'],true)){
            $tab=self::$writeTabs[(int)$id]??self::tabAfter($post,[$key=>$value]);
            if($tab===null || (!ClientPolicy::allows('stories.'.$tab,'edit') && !((self::ownAutoDraft($post) || self::canCompletePost($post)) && $tab===CmsCategory::category($post))))return false;
            if($key==='_weact_content_kind' && $value!==CmsCategory::kind($tab))return false;
        }
        if($key==='_thumbnail_id' && !self::thumbnailValid((int)$id,$value))return false;
        return $check;
    }
    public static function deleteMetadata($check,$id,$key,$value=null,$all=false)
    {
        if(!ClientPolicy::isClient())return $check;
        if(in_array($key,array_merge(self::IDENTITIES,self::SCOPES),true))return false;
        if($all)return false;
        $post=get_post((int)$id);
        if($post instanceof \WP_Post && in_array($post->post_type,Cms::TYPES,true) && !self::writable($post) && !self::canCompletePost($post))return false;
        return $check;
    }
    public static function updateMetadataByMid($check,$mid,$value,$key=false)
    {
        if(!ClientPolicy::isClient())return $check;
        $meta=get_metadata_by_mid('post',(int)$mid);if(!$meta)return false;
        $oldKey=$meta->meta_key;$newKey=$key===false?$oldKey:$key;
        if(!is_string($newKey) || ($oldKey!==$newKey && (in_array($oldKey,array_merge(self::IDENTITIES,self::SCOPES),true) || in_array($newKey,array_merge(self::IDENTITIES,self::SCOPES),true))))return false;
        $post=get_post((int)$meta->post_id);if(!$post || !self::writable($post))return false;
        if(in_array($oldKey,self::IDENTITIES,true))return false;
        return self::metadata($check,(int)$meta->post_id,$newKey,$value,$meta->meta_value);
    }
    public static function deleteMetadataByMid($check,$mid)
    {
        if(!ClientPolicy::isClient())return $check;
        $meta=get_metadata_by_mid('post',(int)$mid);if(!$meta)return false;
        $post=get_post((int)$meta->post_id);if(!$post || !self::writable($post))return false;
        return self::deleteMetadata($check,(int)$meta->post_id,$meta->meta_key,$meta->meta_value,false);
    }
    /** Native wp_insert_post/wp_update_post have no intrinsic capability check. */
    public static function emptyContent(bool $empty,array $data): bool
    {
        if($empty || !ClientPolicy::isClient())return $empty;
        try{return self::nativeEmpty($data);}catch(\Throwable $e){return true;}
    }
    private static function nativeEmpty(array $data): bool
    {
        if(get_user_meta(get_current_user_id(),'_weact_client_disabled',true)==='1')return true;
        $id=(int)($data['ID']??0);$old=$id?get_post($id):null;
        if($id && !$old)return true;
        $type=$data['post_type']??$old?->post_type??'post';
        if($old && $type!==$old->post_type)return true;
        $author=(int)($data['post_author']??($old?->post_author??get_current_user_id()));
        if(!$old && $author===0)$author=get_current_user_id();
        if($author!==($old?(int)$old->post_author:get_current_user_id()))return true;
        $parent=(int)($data['post_parent']??$old?->post_parent??0);
        if($old && $type!=='attachment' && $parent!==(int)$old->post_parent)return true;
        $status=$data['post_status']??$old?->post_status??'draft';
        $meta=$data['meta_input']??[];if(!is_array($meta))return true;
        foreach(array_keys($meta)as$key)if(in_array($key,self::IDENTITIES,true))return true;
        foreach(self::SCOPES as$key)if(array_key_exists($key,$meta) && !is_string($meta[$key]))return true;
        if($type==='revision'){
            $owner=get_post($parent);
            return !$owner || !in_array($owner->post_type,Cms::TYPES,true) || (!self::writable($owner) && !self::canCompletePost($owner)) || $status!=='inherit'
                || ($old && (int)$old->post_author!==get_current_user_id())
                || !self::assetsValid($owner,wp_unslash($data));
        }
        if($type==='attachment'){
            if($old && $old->post_status==='trash')return true;
            if($status==='trash'){
                if(!$old || !ClientPolicy::canPost($old,'delete') || $meta)return true;
                foreach(['post_title','post_content','post_excerpt']as$key)if(isset($data[$key]) && wp_unslash($data[$key])!==($old->$key??''))return true;
                return false;
            }
            if($old && !current_user_can('edit_post',$id))return true;
            $owner=$parent?get_post($parent):null;
            return !current_user_can('upload_files') || ($parent && (!$owner || !in_array($owner->post_type,Cms::TYPES,true) || !self::writable($owner)));
        }
        if(!in_array($type,Cms::TYPES,true))return true;
        if(!is_string($status) || !in_array($status,['auto-draft','draft','pending','private','publish','future','trash'],true))return true;
        if($old && $old->post_status!=='auto-draft' && $status==='auto-draft')return true;
        if($old && isset($data['post_name']) && $data['post_name']!==$old->post_name)return true;
        if($old && $old->post_status==='trash')return true;
        if($status==='trash'){
            if(!$old || !ClientPolicy::canPost($old,'delete'))return true;
            foreach(['post_title','post_content','post_excerpt']as$key)if(isset($data[$key]) && wp_unslash($data[$key])!==($old->$key??''))return true;
            return (bool)$meta;
        }
        if($old && !self::writable($old))return true;
        if(!$old && $type!=='weact_story')return true;
        if($type==='weact_story'){
            $tab=$old?CmsCategory::category($old):self::$creationTab;
            if($tab===null && $status==='auto-draft'){
                $resource=$_GET['weact_resource']??'';
                if(is_string($resource) && str_starts_with($resource,'stories.'))$tab=substr($resource,8);
            }
            $newTab=$old?self::tabAfter($old,$meta):($meta['_weact_board_tab']??$tab);
            if(!is_string($tab) || !isset(CmsCategory::TABS[$tab]) || !is_string($newTab) || !isset(CmsCategory::TABS[$newTab]))return true;
            if(!$old && $newTab!==$tab)return true;
            $op=$old && !self::ownAutoDraft($old)?'edit':'create';
            if(!ClientPolicy::allows('stories.'.$newTab,$op))return true;
            if(array_key_exists('_weact_content_kind',$meta) && $meta['_weact_content_kind']!==CmsCategory::kind($newTab))return true;
            if(($old && self::ownAutoDraft($old) || !$old) && !ClientPolicy::allows('stories.'.$newTab,'edit') && (!in_array($status,['auto-draft','draft'],true) || $newTab!==$tab))return true;
            if(in_array($status,['publish','future'],true) && !ClientPolicy::allows('stories.'.$newTab,'edit'))return true;
            if($old && self::ownAutoDraft($old) && $status==='draft')self::$completion[$id]=['author'=>get_current_user_id(),'tab'=>$newTab];
        }
        $assetData=wp_unslash($data);
        if(array_key_exists('_thumbnail_id',$meta))$assetData['featured_media']=$meta['_thumbnail_id'];
        if(!self::assetsValid($old,$assetData)){unset(self::$completion[$id]);return true;}
        if($old && $type==='weact_story' && $meta)self::$writeTabs[$id]=$newTab;
        return false;
    }
    public static function trash($check,$post,$previous=null)
    {return ClientPolicy::isClient() && !ClientPolicy::canPost($post,'delete')?false:$check;}
    public static function delete($check,$post,$force=false)
    {return ClientPolicy::isClient()?false:$check;}
    public static function untrash($check,$post,$previous=null)
    {return ClientPolicy::isClient()?false:$check;}
    public static function initialize(int $id,$post,$update): void
    {
        if($update || !ClientPolicy::isClient() || $post->post_type!=='weact_story' || (int)$post->post_author!==get_current_user_id())return;
        $tab=self::$creationTab;self::$creationTab=null;
        if($tab===null){
            if($post->post_status!=='auto-draft')return;
            $resource=$_GET['weact_resource']??'';
            if(!is_string($resource) || !str_starts_with($resource,'stories.'))return;
            $tab=substr($resource,8);
        }
        if(!isset(CmsCategory::TABS[$tab]) || !ClientPolicy::allows('stories.'.$tab,'create'))return;
        // The native new-post screen needs its correct category before the editor loads.
        remove_filter('add_post_metadata',[self::class,'metadata'],50);remove_filter('update_post_metadata',[self::class,'metadata'],50);
        try{update_post_meta($id,'_weact_board_tab',$tab);update_post_meta($id,'_weact_content_kind',CmsCategory::kind($tab));}
        finally{add_filter('add_post_metadata',[self::class,'metadata'],50,5);add_filter('update_post_metadata',[self::class,'metadata'],50,5);}
        if($post->post_status==='draft' && get_post_meta($id,'_weact_board_tab',true)===$tab)
            self::$completion[$id]=['author'=>get_current_user_id(),'tab'=>$tab];
    }
    public static function admin(): void
    {
        if(!ClientPolicy::isClient())return;
        nocache_headers();if(get_user_meta(get_current_user_id(),'_weact_client_disabled',true)==='1'){wp_clear_auth_cookie();wp_die('계정이 비활성 상태입니다.',403);}
        global $pagenow;
        if($pagenow==='post.php'){
            $id=(int)($_REQUEST['post']??$_REQUEST['post_ID']??0);$op=in_array($_REQUEST['action']??'', ['trash','delete','untrash'],true)?'delete':'edit';
            if(!$id || !($op==='edit'?self::writable(get_post($id)):ClientPolicy::canPost(get_post($id),$op)) || ($_REQUEST['action']??'')==='delete' || ($_REQUEST['action']??'')==='untrash')wp_die('이 글의 작업 권한이 없습니다.',403);
        }
        if($pagenow==='post-new.php'){
            $resource=$_GET['weact_resource']??'';
            if(!is_string($resource) || !str_starts_with($resource,'stories.') || !ClientPolicy::allows($resource,'create') || ($_GET['post_type']??'')!=='weact_story')wp_die('작성 권한이 없습니다.',403);
        }
    }
}
