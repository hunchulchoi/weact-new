<?php
declare(strict_types=1);
namespace Weact;

/** Atomic CMS writer with separate fixture, pilot and existing-content save scopes. */
final class CmsMutation
{
    private static int $writing = 0;
    public static function enabled(): bool
    {
        global $wpdb;
        return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture'
            && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_';
    }
    /** Dedicated existing-content save scope; never opens the fixture/global writer. */
    public static function ordinaryEnabled(): bool
    {
        global $wpdb;
        return getenv('WEACT_NEXT_CMS_CONTENT_WRITE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_CONTENT_WRITE_SCOPE')==='cms'
            && getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='disabled'
            && in_array(getenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW'),[false,'0'],true)
            && in_array(getenv('WEACT_WORKER_ENABLED'),[false,'0'],true)
            && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_';
    }
    private static function ordinaryEditable(\WP_Post $post): bool
    {
        if(!self::ordinaryEnabled() || !in_array($post->post_status,['draft','publish'],true) || $post->post_password!=='')return false;
        $scope=self::scopeAuthority();
        if($scope===false || (is_array($scope) && ($scope['present']??true)))return false;
        if(get_post_meta($post->ID,'_weact_next_cms_fixture_run',false)!==[])return false;
        $uuid=get_post_meta($post->ID,'_weact_public_id',false);
        if(!is_array($uuid) || !array_is_list($uuid) || count($uuid)!==1 || !is_string($uuid[0])
            || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid[0]))return false;
        if($post->post_type==='weact_story'){
            $tab=get_post_meta($post->ID,'_weact_board_tab',false);
            if(!is_array($tab) || !array_is_list($tab) || count($tab)!==1 || !is_string($tab[0]) || !isset(CmsCategory::TABS[$tab[0]]))return false;
            $resource='stories.'.$tab[0];
        }elseif($post->post_type==='weact_page'){
            $resource=$post->post_name==='stories'?'stories.intro':$post->post_name;
            if(!in_array($resource,['about','volunteer','donate','stories.intro'],true))return false;
        }else return false;
        $owner=CmsBridge::postFor($resource,$post->ID,'edit');
        return $owner instanceof \WP_Post && $owner->ID===$post->ID && self::scopeMatches($owner,$scope);
    }
    /** Read restrictions remain restrictions: an absent scope supplies no write grant. */
    private static function scopeAuthority(): array|false|null
    {
        if(!class_exists(CmsDemoScope::class))return null;
        try{
            global $wpdb;wp_cache_delete(get_current_user_id(),'user_meta');$wpdb->last_error='';
            $authority=CmsDemoScope::authority();
            return $wpdb->last_error===''?$authority:false;
        }catch(\Throwable $ignored){return false;}
    }
    private static function scopeMatches(\WP_Post $post,array|false|null $expected): bool
    {
        if($expected===false || self::scopeAuthority()!==$expected)return false;
        if($expected===null)return true;
        if($expected['present']){
            if(!class_exists(CmsCategory::class) || !CmsDemoScope::allowsPost($post,'stories.'.CmsCategory::category($post)))return false;
            // Scope membership must not select the first of conflicting native identities.
            foreach(['_weact_board_tab','_weact_public_id']as$key){
                $rows=get_post_meta($post->ID,$key,false);
                if(!is_array($rows) || !array_is_list($rows) || count($rows)!==1)return false;
            }
        }
        global $wpdb;
        return $wpdb->last_error==='' && self::scopeAuthority()===$expected;
    }
    public static function editable(\WP_Post $post): bool
    {
        if(self::ordinaryEnabled())return self::ordinaryEditable($post);
        if(!self::enabled())return class_exists(CmsDraftPilot::class)&&CmsDraftPilot::allowsPost($post);
        if(!(($post->post_status==='draft' || ($post->post_status==='publish' && class_exists(CmsLifecycle::class) && !(CmsLifecycle::authorize($post,'editPublished') instanceof \WP_Error))
            || (in_array($post->post_status,['private','future'],true) && class_exists(CmsVisibility::class) && !(CmsVisibility::authorize($post,$post->post_status==='private'?'editPrivate':'editScheduled') instanceof \WP_Error)))
            && $post->post_password==='' && (int)$post->post_author===get_current_user_id()))return false;
        $rows=get_post_meta($post->ID,'_weact_next_cms_fixture_run',false);
        if(!is_array($rows) || !array_is_list($rows) || count($rows)!==1 || !is_string($rows[0])
            || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$rows[0]))return false;
        return self::scopeMatches($post,self::scopeAuthority());
    }
    public static function register(): void
    {
        // Keep the native guard when writes are disabled: controlled trash must not be republished outside CAS.
        add_filter('wp_insert_post_empty_content',static function($empty,$input){
            $id=(int)($input['ID']??0);$post=$id?get_post($id):null;
            return $post instanceof \WP_Post && in_array($post->post_type,Cms::TYPES,true)
                && get_post_meta($id,'_weact_next_cms_fixture_run',true)!=='' && self::$writing!==$id ? true:$empty;
        },PHP_INT_MAX,2);
    }
    public static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'CONFLICT'=>'다른 곳에서 수정된 글입니다. 입력은 그대로 유지됩니다.',
            'FORBIDDEN'=>'접근 권한이 없습니다.','UNSUPPORTED_CONTENT'=>'원문 구조를 보존하기 위해 저장을 중단했습니다.',
            'WRITE_DISABLED'=>'저장 연결을 준비 중입니다.',default=>'저장하지 못했습니다. 다시 시도해 주세요.'},['status'=>$status]);
    }
    /** Strict basic prose only; comments, legacy blocks, media and metadata are never flattened. */
    public static function basicSupported(string $html): bool
    {
        if(str_contains($html,'<!--') || preg_match('/\[(?:\/?[a-zA-Z][\w-]*)(?:\s|\])/',$html))return false;
        $tags=array_fill_keys(['p','h2','h3','strong','b','em','i','u','s','br','ul','ol','li','blockquote','hr'],[]);
        preg_match_all('~<a\b(?:[^"\'>]|"[^"]*"|\'[^\']*\')*>~is',$html,$anchors);
        foreach($anchors[0]as$anchor){
            if(!preg_match('~^<a href="([^"]*)">$~D',$anchor,$match) || !class_exists(CmsEditorLinkCard::class)
                || !CmsEditorLinkCard::ordinaryUrl(html_entity_decode($match[1],ENT_QUOTES|ENT_HTML5,'UTF-8')))return false;
        }
        if($anchors[0])$tags['a']=['href'=>true];
        return wp_kses($html,$tags)===$html;
    }
    public static function supported(string $html,?\WP_Post $owner=null): bool
    {
        return self::basicSupported($html) || ($owner && class_exists(CmsEditorBody::class) && CmsEditorBody::supportedNative($html,$owner));
    }
    private static function meta(int $id,string $key,$value): void
    {
        global $wpdb;
        $wpdb->last_error='';update_post_meta($id,$key,wp_slash($value));
        if($wpdb->last_error!=='' || get_post_meta($id,$key,true)!=$value)throw new \RuntimeException('Metadata write failed');
    }
    private static function snapshot(\WP_Post $post): int
    {
        global $wpdb;
        $wpdb->last_error='';
        $force=static fn()=>false;
        if(function_exists('add_filter'))add_filter('wp_save_post_revision_check_for_changes',$force,PHP_INT_MAX);
        try{$id=wp_save_post_revision($post->ID);}finally{if(function_exists('remove_filter'))remove_filter('wp_save_post_revision_check_for_changes',$force,PHP_INT_MAX);}
        if($wpdb->last_error!=='')throw new \RuntimeException('Revision failed');
        $revision=is_int($id) && $id>0?get_post($id):null;
        if(!$revision instanceof \WP_Post || $revision->post_type!=='revision' || (int)$revision->post_parent!==$post->ID
            || $revision->post_title!==$post->post_title || $revision->post_content!==$post->post_content || $revision->post_excerpt!==$post->post_excerpt)
            throw new \RuntimeException('Revision not preserved');
        // update_post_meta redirects revision IDs to their parent; bind directly to this new revision.
        $featured=(int)get_post_meta($post->ID,'_thumbnail_id',true);$wpdb->last_error='';
        update_metadata('post',$id,'_weact_next_cms_revision_featured',$featured);
        if($wpdb->last_error!=='' || get_post_meta($id,'_weact_next_cms_revision_featured',true)!=$featured)throw new \RuntimeException('Revision metadata failed');
        if(class_exists(CmsLifecycle::class)){
            $state=CmsLifecycle::state($post);$wpdb->last_error='';update_metadata('post',$id,'_weact_next_cms_revision_lifecycle',$state);
            if($wpdb->last_error!=='' || get_post_meta($id,'_weact_next_cms_revision_lifecycle',true)!==$state)throw new \RuntimeException('Revision lifecycle metadata failed');
        }
        return $id;
    }
    private static function verifyProjection(\WP_Post $post,string $canonical,array $target,bool $ordinary=false): void
    {
        global $wpdb;$uuid=get_post_meta($post->ID,'_weact_public_id',true);$wpdb->last_error='';
        $row=$wpdb->get_row($wpdb->prepare("SELECT public_id,title,body_html,publication_status,source_published_at,author_ref FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid),ARRAY_A);
        $date=$ordinary?(get_post_meta($post->ID,'_weact_cms_imported',true)?(get_post_meta($post->ID,'_weact_source_published_at',true)?:null):($target['dateGmt']==='0000-00-00 00:00:00'?null:$target['dateGmt'])):$target['dateGmt'];
        $dateMatches=$date===null?($row && $row['source_published_at']===null):($row && is_string($date) && CmsLifecycle::projectionDateMatches($row['source_published_at'],$date));
        if($wpdb->last_error!=='' || !$row || $row['public_id']!==$uuid || $row['title']!==$post->post_title || $row['body_html']!==$canonical
            || $row['publication_status']!==($target['status']==='publish'?'published':($target['status']==='trash'?'archived':'draft')) || !$dateMatches
            || $row['author_ref']!=='wp:'.$post->post_author)throw new \RuntimeException('Lifecycle projection changed');
    }
    private static function identity(\WP_Post $post): array
    {
        $meta=[];foreach(['_weact_public_id','_weact_board_tab','_weact_content_kind','_weact_source_url','_weact_cms_import_source_url',
            '_weact_source_published_at','_weact_cms_imported','_weact_next_cms_fixture_run','_weact_next_cms_created']as$key)$meta[$key]=get_post_meta($post->ID,$key,true);
        return [$post->ID,$post->post_type,$post->post_name??null,$post->post_password,$post->post_author,$post->post_excerpt,$meta];
    }
    public static function save(array $raw): array|\WP_Error
    {
        return self::write($raw,false);
    }
    public static function restore(array $raw): array|\WP_Error
    {
        return self::write($raw,true);
    }
    public static function trash(array $raw,string $action): array|\WP_Error
    {
        return self::write($raw,false,$action);
    }
    public static function visibility(array $raw): array|\WP_Error
    {
        return self::write($raw,false,null,true);
    }
    private static function write(array $raw,bool $restoring,?string $trashAction=null,bool $visibility=false): array|\WP_Error
    {
        $ordinary=self::ordinaryEnabled();
        if($ordinary && ($restoring || $trashAction!==null || $visibility))return self::error('WRITE_DISABLED',503);
        $pilot=!self::enabled() && !$ordinary;
        if($pilot && ($restoring || $trashAction!==null || $visibility || !class_exists(CmsDraftPilot::class) || !CmsDraftPilot::configured()))return self::error('WRITE_DISABLED',503);
        $trashing=$trashAction!==null;
        $input=$visibility?CmsVisibility::input($raw):($trashing?CmsTrash::input($raw):($restoring?CmsRevision::input($raw):CmsMutationInput::validate($raw)));if($input instanceof \WP_Error)return$input;
        if(!isset($input['mutationId']))return self::error('INVALID_REQUEST',400);
        if($ordinary){
            if($input['intent']!=='save')return self::error('FORBIDDEN',403);
            if(array_key_exists('featuredMedia',$input))return self::error('UNSUPPORTED_CONTENT',422);
        }
        $pilotAuthority=null;
        if($pilot){
            $pilotAuthority=CmsDraftPilot::authority();if($pilotAuthority instanceof \WP_Error)return $pilotAuthority;
            if(!is_array($pilotAuthority)||$input['resource']!=='stories.rescue'||$input['category']!=='rescue'||$input['intent']!=='save')return self::error('FORBIDDEN',403);
            if(array_key_exists('featuredMedia',$input))return self::error('UNSUPPORTED_CONTENT',422);
        }
        $id=(int)substr($input['id'],3);$actor=get_current_user_id();
        $post=CmsBridge::postFor($input['resource'],$id,$trashing?'delete':'edit');if($post instanceof \WP_Error)return$post;
        $scopeAuthority=self::scopeAuthority();if(!self::scopeMatches($post,$scopeAuthority))return self::error('FORBIDDEN',403);
        if(!$trashing && !$visibility && !self::editable($post))return self::error('FORBIDDEN',403);
        $trashAuthority=$trashing?CmsTrash::authorize($post,$trashAction):null;if($trashAuthority instanceof \WP_Error)return $trashAuthority;
        $restoreAuthority=$restoring?CmsRevision::authorize($post):null;if($restoreAuthority instanceof \WP_Error)return $restoreAuthority;
        $visibilityAction=$visibility?$input['intent']:(in_array($post->post_status,['private','future'],true)?($post->post_status==='private'?'editPrivate':'editScheduled'):null);
        $visibilityAuthority=$visibilityAction!==null?CmsVisibility::authorize($post,$visibilityAction):null;if($visibilityAuthority instanceof \WP_Error)return $visibilityAuthority;
        $action=($ordinary || $trashing || $visibility || $visibilityAction!==null)?null:(!$restoring && in_array($input['intent'],['publish','unpublish'],true)?$input['intent']:($post->post_status==='publish'?'editPublished':null));
        $authority=null;
        if($action!==null){
            if(!class_exists(CmsLifecycle::class))return self::error('UNSUPPORTED_CONTENT',422);
            $authority=CmsLifecycle::authorize($post,$action);if($authority instanceof \WP_Error)return$authority;
        }
        global $wpdb;$transaction=false;$hookRemoved=false;$driver=null;$reportMode=null;$connectionGuard=null;$revisionIds=[];$revisionTracker=null;$titleFilter=null;$trashFilter=null;$suffixFilter=null;$futureHookRemoved=false;$committed=false;$prepared=null;$oldPlan=null;$nextPlan=null;
        try {
            // wpdb normally reconnects/replays SQL after errno 2006, which would lose this lock.
            // mysqli strict exceptions stop that path before replay; guard every query against a replaced/closed handle.
            if(class_exists('wpdb') && $wpdb instanceof \wpdb){
                $handle=$wpdb->dbh;if(!$handle instanceof \mysqli)throw new \RuntimeException('Live connection required');
                $connectionId=mysqli_thread_id($handle);$driver=new \mysqli_driver();$reportMode=$driver->report_mode;
                mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
                $connectionGuard=static function($sql)use($wpdb,$handle,$connectionId){
                    if($wpdb->dbh!==$handle || mysqli_thread_id($handle)!==$connectionId)throw new \RuntimeException('Transaction connection changed');
                    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);return$sql;
                };
                add_filter('query',$connectionGuard,PHP_INT_MAX);
            }
            foreach([$wpdb->posts,$wpdb->postmeta,$wpdb->options,$wpdb->prefix.'weact_contents']as$table){
                if($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',$table))!=='InnoDB')throw new \RuntimeException('Transactional storage required');
            }
            if($wpdb->query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')===false)throw new \RuntimeException('Isolation failed');
            if($wpdb->query('START TRANSACTION')===false)throw new \RuntimeException('Transaction failed');$transaction=true;
            if((int)$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE ID=%d FOR UPDATE",$id))!==$id)throw new \RuntimeException('Missing lock');
            clean_post_cache($id);wp_cache_delete($id,'post_meta');
            if(function_exists('clean_user_cache')){clean_user_cache($actor);wp_cache_delete($actor,'user_meta');wp_set_current_user(0);}
            $post=CmsBridge::postFor($input['resource'],$id,$trashing?'delete':'edit');
            if($post instanceof \WP_Error)return self::rollback($post,$id);
            if((!$trashing && !$visibility && !self::editable($post)) || get_current_user_id()!==$actor || !self::scopeMatches($post,$scopeAuthority) || ($pilot&&!CmsDraftPilot::matches($pilotAuthority)))return self::rollback(self::error('FORBIDDEN',403),$id);
            if($action!==null){$currentAuthority=CmsLifecycle::authorize($post,$action);
                if($currentAuthority instanceof \WP_Error)return self::rollback($currentAuthority,$id);
                if($currentAuthority!==$authority)return self::rollback(self::error('FORBIDDEN',403),$id);
            }
            if($restoring){$currentRestoreAuthority=CmsRevision::authorize($post);
                if($currentRestoreAuthority instanceof \WP_Error)return self::rollback($currentRestoreAuthority,$id);
                if($currentRestoreAuthority!==$restoreAuthority)return self::rollback(self::error('FORBIDDEN',403),$id);
            }
            if($trashing){$currentTrashAuthority=CmsTrash::authorize($post,$trashAction);
                if($currentTrashAuthority instanceof \WP_Error)return self::rollback($currentTrashAuthority,$id);
                if($currentTrashAuthority!==$trashAuthority)return self::rollback(self::error('FORBIDDEN',403),$id);
            }
            if($visibilityAction!==null){$currentVisibilityAuthority=CmsVisibility::authorize($post,$visibilityAction);
                if($currentVisibilityAuthority instanceof \WP_Error)return self::rollback($currentVisibilityAuthority,$id);
                if($currentVisibilityAuthority!==$visibilityAuthority)return self::rollback(self::error('FORBIDDEN',403),$id);
            }
            if($post->post_status==='future'){$oldPlan=CmsVisibility::plan($post);if($oldPlan instanceof \WP_Error)return self::rollback($oldPlan,$id);}
            elseif(class_exists(CmsVisibility::class) && get_post_meta($id,CmsVisibility::PLAN,false)!==[])return self::rollback(self::error('UNSUPPORTED_CONTENT',422),$id);
            $nextPlan=$oldPlan;
            $before=clone$post;$current=CmsBridge::version($post);$identity=$ordinary || $authority!==null || $restoring || $trashing || $visibilityAction!==null?self::identity($post):null;
            $hash=hash('sha256',serialize($visibility?['action'=>'visibility','input'=>$input]:($trashing?['action'=>$trashAction,'input'=>$input]:$input)));$receipts=get_post_meta($id,'_weact_next_cms_mutation_receipts',true);if(!is_array($receipts))$receipts=[];
            if(isset($receipts[$input['mutationId']])){
                $receipt=$receipts[$input['mutationId']];
                if(($receipt['actor']??null)!==$actor || ($receipt['requestHash']??null)!==$hash || ($receipt['afterVersion']??null)!==$current)
                    return self::rollback(self::error('CONFLICT',409),$id);
                // A concurrent worker that observed the same future version did not publish again.
                if($visibility && $input['intent']==='runSchedule')return self::rollback(self::error('CONFLICT',409),$id);
                // A replay is a read, with no new post update, revision or receipt.
                $wpdb->query('ROLLBACK');$transaction=false;clean_post_cache($id);
                return CmsBridge::detail(['resource'=>$input['resource'],'id'=>$id]);
            }
            if(!hash_equals($current,$input['version']))return self::rollback(self::error('CONFLICT',409),$id);
            $restoreRecord=null;
            if($restoring){
                $revisionId=$input['revisionId'];
                if((int)$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE ID=%d FOR UPDATE",$revisionId))!==$revisionId)return self::rollback(self::error('NOT_FOUND',404),$id);
                clean_post_cache($revisionId);wp_cache_delete($revisionId,'post_meta');
                $restoreRecord=CmsRevision::record($post,$revisionId);if($restoreRecord instanceof \WP_Error)return self::rollback($restoreRecord,$id);
                if(!hash_equals($restoreRecord['version'],$input['revisionVersion']))return self::rollback(self::error('CONFLICT',409),$id);
                $input['title']=$restoreRecord['post']->post_title;$input['html']=$restoreRecord['post']->post_content;$input['intent']='save';
            }
            $target=$visibility?CmsVisibility::target($post,$input,$visibilityAuthority):($trashing?CmsTrash::target($post,$trashAction):(class_exists(CmsLifecycle::class)?CmsLifecycle::target($post,$input['intent']):['status'=>'draft','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt]));
            if($trashing || $visibility){$input['title']=$post->post_title;$input['html']=$post->post_content;}
            if($target instanceof \WP_Error)return self::rollback($target,$id);
            if(!self::supported($post->post_content,$post)
                || strip_tags($input['title'])!==$input['title'])return self::rollback(self::error('UNSUPPORTED_CONTENT',422),$id);
            $prepared=($trashing || $visibility)?['html'=>$post->post_content,'photos'=>[],'pendingIds'=>[],'featuredId'=>null]:($restoring && class_exists(CmsEditorBody::class)?CmsEditorBody::prepareRestore($input['html'],$post,$input['resource'],$restoreRecord['featuredId']):
                (class_exists(CmsEditorBody::class)?CmsEditorBody::prepare($input['html'],$post,$input['resource'],is_array($input['featuredMedia']??null)?$input['featuredMedia']:null):
                (self::basicSupported($input['html']) && (!$restoring || $restoreRecord['featuredId']===0)?['html'=>$input['html'],'photos'=>[],'pendingIds'=>[],'featuredId'=>$restoring?0:null]:self::error('UNSUPPORTED_CONTENT',422))));
            if($prepared instanceof \WP_Error)return self::rollback($prepared,$id);
            $canonical=$prepared['html'];
            if($ordinary && (($prepared['pendingIds']??[])!==[] || ($prepared['featuredId']??null)!==null))return self::rollback(self::error('UNSUPPORTED_CONTENT',422),$id);
            if($pilot && (!CmsDraftPilot::bodySupported($canonical)||($prepared['photos']??[])!==[]||($prepared['pendingIds']??[])!==[]||($prepared['featuredId']??null)!==null))return self::rollback(self::error('UNSUPPORTED_CONTENT',422),$id);
            $featuredBefore=(int)get_post_meta($id,'_thumbnail_id',true);
            $writesFeatured=$restoring || array_key_exists('featuredMedia',$input);
            $expectedFeatured=$writesFeatured?(int)($prepared['featuredId']??0):$featuredBefore;
            if(function_exists('add_filter') && class_exists(CmsEditorTitle::class)){
                $titles=[$post->post_title,$input['title']];$type=$post->post_type;
                $titleFilter=CmsEditorTitle::filter(static function($data,$raw,$update)use($id,$type,$titles){
                    return in_array(wp_unslash($raw['post_title']??''),$titles,true) &&
                        ((($data['post_type']??null)===$type && (int)($raw['ID']??0)===$id)
                        || (($data['post_type']??null)==='revision' && (int)($raw['post_parent']??0)===$id));
                });
                add_filter('wp_insert_post_data',$titleFilter,PHP_INT_MAX,4);
            }
            self::$writing=$id;
            if(!$trashing && !$visibility && class_exists(CmsEditorBody::class))CmsEditorBody::promote($prepared);
            if(get_post_meta($id,'_weact_next_cms_original_snapshot',true)==='')self::meta($id,'_weact_next_cms_original_snapshot',['version'=>2,'title'=>$post->post_title,'html'=>$post->post_content,'excerpt'=>$post->post_excerpt,'featuredId'=>$featuredBefore]);
            if(($ordinary || $authority!==null || $restoring || $trashing || $visibilityAction!==null) && get_post_meta($id,'_weact_next_cms_original_lifecycle',true)==='')self::meta($id,'_weact_next_cms_original_lifecycle',CmsLifecycle::state($before));
            $originalLifecycle=get_post_meta($id,'_weact_next_cms_original_lifecycle',true);
            $originalBody=get_post_meta($id,'_weact_next_cms_original_snapshot',true);
            if(function_exists('add_action')){
                $revisionTracker=static function($revisionId,$revision)use($id,&$revisionIds){if($revision instanceof \WP_Post && $revision->post_type==='revision' && (int)$revision->post_parent===$id)$revisionIds[]=(int)$revisionId;};
                add_action('wp_insert_post',$revisionTracker,PHP_INT_MAX,2);
            }
            self::snapshot($before);
            $trashState=$trashing?get_post_meta($id,CmsTrash::STATE,true):null;
            if($trashing){
                if($trashAction==='trash'){self::meta($id,CmsTrash::STATE,CmsLifecycle::state($before));$trashState=CmsLifecycle::state($before);}
                else{$wpdb->last_error='';delete_post_meta($id,CmsTrash::STATE);if($wpdb->last_error!=='' || get_post_meta($id,CmsTrash::STATE,true)!=='')throw new \RuntimeException('Trash metadata removal failed');$trashState='';}
            }
            if($visibility){
                if($input['intent']==='schedule'){$nextPlan=CmsVisibility::makePlan($before,$input,$visibilityAuthority);self::meta($id,CmsVisibility::PLAN,$nextPlan);}
                elseif(in_array($input['intent'],['cancelSchedule','runSchedule'],true)){
                    $wpdb->last_error='';delete_post_meta($id,CmsVisibility::PLAN,$oldPlan);
                    if($wpdb->last_error!=='' || get_post_meta($id,CmsVisibility::PLAN,false)!==[])throw new \RuntimeException('Schedule removal failed');$nextPlan=null;
                }
            }
            if($writesFeatured){
                if($expectedFeatured===0){
                    $wpdb->last_error='';delete_post_meta($id,'_thumbnail_id');
                    if($wpdb->last_error!=='' || get_post_meta($id,'_thumbnail_id',true)!=='')throw new \RuntimeException('Thumbnail clear failed');
                }elseif($expectedFeatured>0){self::meta($id,'_thumbnail_id',$expectedFeatured);}
                else throw new \RuntimeException('Thumbnail proof unavailable');
            }
            if(function_exists('remove_action')){remove_action('save_post',[Cms::class,'syncPost'],30);$hookRemoved=true;}
            if($trashing && function_exists('add_filter')){
                $trashFilter=CmsTrash::slugFilter($before,$target);add_filter('wp_insert_post_data',$trashFilter,PHP_INT_MAX,4);
                $suffixFilter=static fn($allow,$slug,$postId)=>$postId===$id?false:$allow;
                add_filter('add_trashed_suffix_to_trashed_posts',$suffixFilter,PHP_INT_MAX,3);
            }
            if($target['status']==='future' && function_exists('has_action') && has_action('future_'.$post->post_type,'_future_post_hook')===5){
                remove_action('future_'.$post->post_type,'_future_post_hook',5);$futureHookRemoved=true;
            }
            $wpdb->last_error='';
            $updated=wp_update_post(wp_slash(['ID'=>$id,'post_title'=>$input['title'],'post_content'=>$canonical,'post_status'=>$target['status'],
                'post_date'=>$target['date'],'post_date_gmt'=>$target['dateGmt'],'edit_date'=>true]),true,false);
            if(is_wp_error($updated) || $updated!==$id || $wpdb->last_error!=='')throw new \RuntimeException('Canonical update failed');
            if($trashing){
                $desired=get_post_meta($id,'_wp_desired_post_slug',true);
                if($desired!==''){
                    if($trashAction!=='trash' || $desired!==$before->post_name || get_post_meta($id,'_wp_desired_post_slug',false)!==[$desired])throw new \RuntimeException('Native slug proof changed');
                    $wpdb->last_error='';delete_post_meta($id,'_wp_desired_post_slug',$desired);
                    if($wpdb->last_error!=='' || get_post_meta($id,'_wp_desired_post_slug',true)!=='')throw new \RuntimeException('Native slug cleanup failed');
                }
            }
            clean_post_cache($id);$after=get_post($id);
            if(!$after instanceof \WP_Post || $after->post_title!==$input['title'] || $after->post_content!==$canonical || $after->post_status!==$target['status']
                || $after->post_date!==$target['date'] || $after->post_date_gmt!==$target['dateGmt']
                || ($identity!==null && self::identity($after)!==$identity))throw new \RuntimeException('Canonical bytes changed');
            $wpdb->last_error='';Cms::syncPost($id,$after,true,true);
            if($wpdb->last_error!=='')throw new \RuntimeException('Projection failed');
            $revision=self::snapshot($after);
            self::meta($id,'_weact_next_cms_version',(int)get_post_meta($id,'_weact_next_cms_version',true)+1);
            $version=CmsBridge::version($after);
            $receipts[$input['mutationId']]=['actor'=>$actor,'requestHash'=>$hash,'afterVersion'=>$version,'revisionId'=>$revision];
            if($trashing)$receipts[$input['mutationId']]['trashAction']=$trashAction;
            if($restoring)$receipts[$input['mutationId']]['restoreSource']=['id'=>$input['revisionId'],'version'=>$input['revisionVersion']];
            self::meta($id,'_weact_next_cms_mutation_receipts',array_slice($receipts,-20,null,true));
            // Durable work marker written in the same transaction. Search scheduling happens only after COMMIT.
            self::meta($id,'_weact_next_cms_effect_pending',$version);
            // Revalidate online identity/policy after hooks, revisions and projection writes.
            // READ COMMITTED observes revocations performed by a separate connection during this write.
            $session=CmsBridge::refreshSession();
            if($session instanceof \WP_Error)return self::rollback($session,$id);
            clean_post_cache($id);wp_cache_delete($id,'post_meta');
            $fresh=CmsBridge::postFor($input['resource'],$id,$trashing?'delete':'edit');
            if($fresh instanceof \WP_Error)return self::rollback($fresh,$id);
            if(get_current_user_id()!==$actor || (!$trashing && !$visibility && !self::editable($fresh)) || !self::scopeMatches($fresh,$scopeAuthority))return self::rollback(self::error('FORBIDDEN',403),$id);
            if($action!==null){$currentAuthority=CmsLifecycle::authorize($fresh,$action);
                if($currentAuthority instanceof \WP_Error)return self::rollback($currentAuthority,$id);
                if($currentAuthority!==$authority)return self::rollback(self::error('FORBIDDEN',403),$id);
            }
            if($visibilityAction!==null){$currentVisibilityAuthority=CmsVisibility::authorize($fresh,$visibilityAction);
                if($currentVisibilityAuthority instanceof \WP_Error)return self::rollback($currentVisibilityAuthority,$id);
                if($currentVisibilityAuthority!==$visibilityAuthority)return self::rollback(self::error('FORBIDDEN',403),$id);
            }
            if(class_exists(CmsVisibility::class) && (get_post_meta($id,CmsVisibility::PLAN,false)!==($nextPlan===null?[]:[$nextPlan])))throw new \RuntimeException('Schedule identity changed');
            if($trashing){$currentTrashAuthority=CmsTrash::authorize($fresh,$trashAction);
                if($currentTrashAuthority instanceof \WP_Error)return self::rollback($currentTrashAuthority,$id);
                if($currentTrashAuthority!==$trashAuthority)return self::rollback(self::error('FORBIDDEN',403),$id);
                if(get_post_meta($id,CmsTrash::STATE,true)!==$trashState || get_post_meta($id,CmsTrash::STATE,false)!==($trashAction==='trash'?[$trashState]:[]))throw new \RuntimeException('Trash identity changed');
                foreach(['_wp_desired_post_slug','_wp_trash_meta_status','_wp_trash_meta_time','_wp_trash_meta_comments_status']as$key)
                    if(get_post_meta($id,$key,false)!==[])throw new \RuntimeException('Native trash metadata changed');
            }
            if((int)get_post_meta($id,'_thumbnail_id',true)!==$expectedFeatured || $fresh->post_content!==$canonical || $fresh->post_title!==$input['title'] || CmsBridge::version($fresh)!==$version
                || $fresh->post_status!==$target['status'] || $fresh->post_date!==$target['date'] || $fresh->post_date_gmt!==$target['dateGmt']
                || (!$trashing && !$visibility && class_exists(CmsEditorBody::class) && !CmsEditorBody::verify($prepared,$fresh,$input['resource'])))throw new \RuntimeException('Final canonical proof changed');
            if($restoring){
                $freshRestoreAuthority=CmsRevision::authorize($fresh);if($freshRestoreAuthority instanceof \WP_Error)return self::rollback($freshRestoreAuthority,$id);
                if($freshRestoreAuthority!==$restoreAuthority)return self::rollback(self::error('FORBIDDEN',403),$id);
                clean_post_cache($input['revisionId']);wp_cache_delete($input['revisionId'],'post_meta');
                $freshRevision=CmsRevision::record($fresh,$input['revisionId']);if($freshRevision instanceof \WP_Error)return self::rollback($freshRevision,$id);
                if($freshRevision['version']!==$input['revisionVersion'])return self::rollback(self::error('CONFLICT',409),$id);
            }
            if($identity!==null){
                if(self::identity($fresh)!==$identity || get_post_meta($id,'_weact_next_cms_original_lifecycle',true)!==$originalLifecycle
                    || get_post_meta($id,'_weact_next_cms_original_snapshot',true)!==$originalBody)throw new \RuntimeException('Lifecycle identity or original changed');
                // Native syncPost projects stories only; fixed pages have no contents row.
                if(!$ordinary || $fresh->post_type==='weact_story')self::verifyProjection($fresh,$canonical,$target,$ordinary);
            }
            if($ordinary && !self::ordinaryEditable($fresh))return self::rollback(self::error('FORBIDDEN',403),$id);
            // Metadata/body validation hooks can change a scoped actor after postFor().
            if(get_current_user_id()!==$actor || !self::scopeMatches($fresh,$scopeAuthority) || ($pilot&&(!CmsDraftPilot::matches($pilotAuthority)||!CmsDraftPilot::allowsPost($fresh))))return self::rollback(self::error('FORBIDDEN',403),$id);
            if($wpdb->query('COMMIT')===false)throw new \RuntimeException('Commit failed');$transaction=false;$committed=true;
            clean_post_cache($id);wp_cache_delete($id,'post_meta');
            // The versioned worker is the only search handoff: a delayed old nonpublic enqueue
            // could otherwise remove a newer publication's already acknowledged index.
            // Keep the transactional marker until search readback succeeds.
            if(class_exists(CmsEffects::class))try{CmsEffects::enqueue($id);}catch(\Throwable $ignored){}
            if(class_exists(CmsVisibility::class))try{CmsVisibility::afterCommit($oldPlan,$nextPlan);}catch(\Throwable $e){ /* committed schedule metadata is the durable outbox */ }
            return CmsBridge::detail(['resource'=>$input['resource'],'id'=>$id]);
        } catch(\Throwable $e){
            if($transaction)try{$wpdb->query('ROLLBACK');}catch(\Throwable $ignored){}
            foreach($revisionIds as$revisionId){wp_cache_delete($revisionId,'posts');wp_cache_delete($revisionId,'post_meta');}
            try{clean_post_cache($id);}catch(\Throwable $ignored){}wp_cache_delete($id,'posts');wp_cache_delete($id,'post_meta');if(function_exists('wp_cache_set_posts_last_changed'))wp_cache_set_posts_last_changed();
            // Options may have been cached during a failed projection; never retain rolled-back cache state.
            wp_cache_delete('weact_cms_sync_error','options');wp_cache_delete('alloptions','options');wp_cache_delete('notoptions','options');
            return self::error('SOURCE_UNAVAILABLE',503);
        } finally {
            try{if(!$committed){
                foreach($revisionIds as$revisionId){wp_cache_delete($revisionId,'posts');wp_cache_delete($revisionId,'post_meta');}
                $mediaIds=is_array($prepared)?array_unique(array_merge($prepared['pendingIds']??[],array_column(array_column($prepared['photos']??[],'photo'),'id'))):[];
                foreach($mediaIds as$attachment){clean_post_cache($attachment);wp_cache_delete($attachment,'post_meta');}
                if($restoring && isset($input['revisionId'])){clean_post_cache($input['revisionId']);wp_cache_delete($input['revisionId'],'post_meta');}
                clean_post_cache($id);wp_cache_delete($id,'posts');wp_cache_delete($id,'post_meta');
                if(function_exists('wp_cache_set_posts_last_changed'))wp_cache_set_posts_last_changed();
                wp_cache_delete('weact_cms_sync_error','options');wp_cache_delete('alloptions','options');wp_cache_delete('notoptions','options');
            }}catch(\Throwable $ignored){}
            self::$writing=0;
            if($futureHookRemoved)add_action('future_'.$before->post_type,'_future_post_hook',5,2);
            if($revisionTracker!==null)remove_action('wp_insert_post',$revisionTracker,PHP_INT_MAX);
            if($titleFilter!==null)remove_filter('wp_insert_post_data',$titleFilter,PHP_INT_MAX);
            if($trashFilter!==null)remove_filter('wp_insert_post_data',$trashFilter,PHP_INT_MAX);
            if($suffixFilter!==null)remove_filter('add_trashed_suffix_to_trashed_posts',$suffixFilter,PHP_INT_MAX);
            if($connectionGuard!==null)remove_filter('query',$connectionGuard,PHP_INT_MAX);
            if($driver!==null)mysqli_report($reportMode);
            if($hookRemoved)add_action('save_post',[Cms::class,'syncPost'],30,3);
        }
    }
    private static function rollback(\WP_Error $error,int $id): \WP_Error
    {
        global $wpdb;$wpdb->query('ROLLBACK');clean_post_cache($id);wp_cache_delete($id,'post_meta');return$error;
    }
}
