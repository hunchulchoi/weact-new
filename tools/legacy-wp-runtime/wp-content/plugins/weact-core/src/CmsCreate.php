<?php
declare(strict_types=1);
namespace Weact;

/** Allocate a real draft owner once, using only a server-issued fixture grant. */
final class CmsCreate
{
    private const GRANT='_weact_next_cms_fixture_create_grant';
    public static function receiptName(int $actor,string $uuid): string
    {
        return 'weact_nextcms_create_'.$actor.'_'.str_replace('-','',$uuid);
    }
    private static function grant(string $resource): array|\WP_Error
    {
        if(!CmsMutation::enabled()){
            if(!class_exists(CmsDraftPilot::class)||!CmsDraftPilot::configured())return CmsMutation::error('WRITE_DISABLED',503);
            $pilot=CmsDraftPilot::authority();if($pilot instanceof \WP_Error)return $pilot;
            if(!is_array($pilot)||$resource!=='stories.rescue')return CmsMutation::error('FORBIDDEN',403);
        }
        $permission=CmsBridge::creationPermission($resource);if($permission instanceof \WP_Error)return$permission;
        $actor=get_current_user_id();$rows=get_user_meta($actor,self::GRANT,false);
        if(!is_array($rows) || !array_is_list($rows) || count($rows)!==1)return CmsMutation::error('FORBIDDEN',403);
        $grant=$rows[0];
        if($actor<1 || !isset(CmsCreateInput::RESOURCES[$resource]) || !is_array($grant) || count($grant)!==4
            || array_diff(array_keys($grant),['version','run','resources','expiresAt']) || ($grant['version']??null)!==1
            || !is_string($grant['run']??null) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$grant['run'])
            || !is_int($grant['expiresAt']??null) || $grant['expiresAt']<=time() || $grant['expiresAt']>time()+3600
            || !is_array($grant['resources']??null) || !array_is_list($grant['resources']) || !$grant['resources'] || count($grant['resources'])>5)
            return CmsMutation::error('FORBIDDEN',403);
        $seen=[];foreach($grant['resources']as$id){if(!is_string($id) || !isset(CmsCreateInput::RESOURCES[$id]) || isset($seen[$id]))return CmsMutation::error('FORBIDDEN',403);$seen[$id]=true;}
        return isset($seen[$resource])?$grant:CmsMutation::error('FORBIDDEN',403);
    }
    public static function canCreate(string $resource): bool
    {
        return self::grant($resource) instanceof \WP_Error ? false:true;
    }
    private static function meta(int $id,string $key,$value): void
    {
        global $wpdb;$wpdb->last_error='';update_post_meta($id,$key,wp_slash($value));
        if($wpdb->last_error!=='' || get_post_meta($id,$key,true)!==$value)throw new \RuntimeException('Creation metadata changed');
    }
    private static function revision(\WP_Post $post): int
    {
        global $wpdb;$wpdb->last_error='';$force=static fn()=>false;
        if(function_exists('add_filter'))add_filter('wp_save_post_revision_check_for_changes',$force,PHP_INT_MAX);
        try{$id=wp_save_post_revision($post->ID);}finally{if(function_exists('remove_filter'))remove_filter('wp_save_post_revision_check_for_changes',$force,PHP_INT_MAX);}
        $revision=is_int($id) && $id>0?get_post($id):null;
        if($wpdb->last_error!=='' || !$revision instanceof \WP_Post || $revision->post_type!=='revision'
            || (int)$revision->post_parent!==$post->ID || $revision->post_title!==$post->post_title
            || $revision->post_content!==$post->post_content || $revision->post_excerpt!=='')throw new \RuntimeException('Creation revision changed');
        $wpdb->last_error='';update_metadata('post',$id,'_weact_next_cms_revision_featured',0);
        if($wpdb->last_error!=='' || (string)get_post_meta($id,'_weact_next_cms_revision_featured',true)!=='0')throw new \RuntimeException('Creation revision metadata failed');
        if(class_exists(CmsLifecycle::class)){
            $state=CmsLifecycle::state($post);$wpdb->last_error='';update_metadata('post',$id,'_weact_next_cms_revision_lifecycle',$state);
            if($wpdb->last_error!=='' || get_post_meta($id,'_weact_next_cms_revision_lifecycle',true)!==$state)throw new \RuntimeException('Creation lifecycle metadata failed');
        }
        return$id;
    }
    private static function owner(int $id,array $origin,string $publicId): ?\WP_Post
    {
        $post=get_post($id);
        if(!$post instanceof \WP_Post || $post->post_type!=='weact_story' || $post->post_status!=='draft'
            || (int)$post->post_author!==$origin['actor'] || $post->post_password!==''
            || get_post_meta($id,'_weact_next_cms_fixture_run',true)!==$origin['run']
            || get_post_meta($id,'_weact_next_cms_created',true)!==$origin
            || get_post_meta($id,'_weact_public_id',true)!==$publicId
            || get_post_meta($id,'_weact_board_tab',true)!==CmsCreateInput::RESOURCES[$origin['resource']])return null;
        return$post;
    }
    public static function create(array $raw): array|\WP_Error
    {
        if(!CmsMutation::enabled() && !(class_exists(CmsDraftPilot::class)&&CmsDraftPilot::configured()))return CmsMutation::error('WRITE_DISABLED',503);
        $input=CmsCreateInput::validate($raw);if($input instanceof \WP_Error)return$input;
        $grant=self::grant($input['resource']);if($grant instanceof \WP_Error)return$grant;
        $pilotAuthority=!CmsMutation::enabled()?CmsDraftPilot::authority():null;
        if($pilotAuthority instanceof \WP_Error)return $pilotAuthority;
        $actor=get_current_user_id();$run=$grant['run'];$key=self::receiptName($actor,$input['mutationId']);
        $origin=['version'=>1,'actor'=>$actor,'run'=>$run,'resource'=>$input['resource'],'mutationId'=>$input['mutationId'],'requestHash'=>hash('sha256',serialize($input))];
        global $wpdb;$transaction=false;$committed=false;$hookRemoved=false;$driver=null;$reportMode=null;$guard=null;$id=0;$revision=0;$tracker=null;$metaTracker=null;$titleFilter=null;$tracked=[];
        try{
            if(class_exists('wpdb') && $wpdb instanceof \wpdb){
                $handle=$wpdb->dbh;if(!$handle instanceof \mysqli)throw new \RuntimeException('Live connection required');
                $connectionId=mysqli_thread_id($handle);$driver=new \mysqli_driver();$reportMode=$driver->report_mode;mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);
                $guard=static function($sql)use($wpdb,$handle,$connectionId){if($wpdb->dbh!==$handle || mysqli_thread_id($handle)!==$connectionId)throw new \RuntimeException('Creation connection changed');mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);return$sql;};
                add_filter('query',$guard,PHP_INT_MAX);
            }
            foreach([$wpdb->users,$wpdb->usermeta,$wpdb->posts,$wpdb->postmeta,$wpdb->options,$wpdb->prefix.'weact_contents']as$table)
                if($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',$table))!=='InnoDB')throw new \RuntimeException('Transactional storage required');
            if($wpdb->query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')===false || $wpdb->query('START TRANSACTION')===false)throw new \RuntimeException('Creation transaction failed');$transaction=true;
            if((int)$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->users} WHERE ID=%d FOR UPDATE",$actor))!==$actor)throw new \RuntimeException('Actor lock missing');
            wp_cache_delete($key,'options');wp_cache_delete('notoptions','options');
            $session=CmsBridge::refreshSession();if($session instanceof \WP_Error)return$session;
            $current=self::grant($input['resource']);if($current instanceof \WP_Error)return$current;
            if(get_current_user_id()!==$actor || $current!==$grant || (is_array($pilotAuthority)&&!CmsDraftPilot::matches($pilotAuthority,true)))return CmsMutation::error('FORBIDDEN',403);
            $receipt=get_option($key,null);
            if($receipt!==null){
                if(!is_array($receipt) || array_keys($receipt)!==array_merge(array_keys($origin),['id','publicId'])
                    || array_intersect_key($receipt,$origin)!==$origin || !is_int($receipt['id']) || $receipt['id']<1
                    || !is_string($receipt['publicId']) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$receipt['publicId']))return CmsMutation::error('CONFLICT',409);
                $id=$receipt['id'];clean_post_cache($id);wp_cache_delete($id,'post_meta');
                if(!self::owner($id,$origin,$receipt['publicId']))return CmsMutation::error('CONFLICT',409);
                if($wpdb->query('ROLLBACK')===false)throw new \RuntimeException('Replay rollback failed');$transaction=false;
                return CmsBridge::detail(['resource'=>$input['resource'],'id'=>$id]);
            }
            $publicId=wp_generate_uuid4();
            if(!is_string($publicId) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$publicId))throw new \RuntimeException('Creation UUID invalid');
            $snapshot=['version'=>2,'title'=>$input['title'],'html'=>'<p></p>','excerpt'=>'','featuredId'=>0];
            if(function_exists('add_filter') && class_exists(CmsEditorTitle::class)){
                $titleFilter=CmsEditorTitle::filter(static function($data,$raw,$update)use(&$id,$actor,$origin,$input){
                    return !$update && wp_unslash($raw['post_title']??'')===$input['title'] &&
                        ((($data['post_type']??null)==='weact_story' && (int)($raw['post_author']??0)===$actor && ($raw['meta_input']['_weact_next_cms_created']??null)===$origin)
                        || (($data['post_type']??null)==='revision' && $id>0 && (int)($raw['post_parent']??0)===$id));
                });
                add_filter('wp_insert_post_data',$titleFilter,PHP_INT_MAX,4);
            }
            if(function_exists('add_action')){
                $tracker=static function($postId,$post)use(&$id,&$tracked,$actor,$run){if($post instanceof \WP_Post && (($post->post_type==='revision' && $id>0 && (int)$post->post_parent===$id)
                    || ($post->post_type==='weact_story' && (int)$post->post_author===$actor && get_post_meta($postId,'_weact_next_cms_fixture_run',true)===$run)))$tracked[]=(int)$postId;};
                add_action('wp_insert_post',$tracker,PHP_INT_MAX,2);
                // Track the owner before its first metadata insert, including exceptions during later metadata hooks.
                $metaTracker=static function($check,$postId,$name,$value)use(&$tracked,$actor,$run){if($name==='_weact_next_cms_fixture_run' && $value===$run){$p=get_post($postId);if($p instanceof \WP_Post && $p->post_type==='weact_story' && (int)$p->post_author===$actor)$tracked[]=(int)$postId;}return$check;};
                add_filter('add_post_metadata',$metaTracker,PHP_INT_MAX,4);
            }
            if(function_exists('remove_action')){remove_action('save_post',[Cms::class,'syncPost'],30);$hookRemoved=true;}
            $wpdb->last_error='';
            $inserted=wp_insert_post(wp_slash(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$actor,'post_title'=>$input['title'],
                'post_content'=>'<p></p>','post_excerpt'=>'','post_password'=>'','post_name'=>'next-cms-'.$publicId,
                'post_date'=>current_time('mysql'),'post_date_gmt'=>current_time('mysql',true),
                'meta_input'=>['_weact_next_cms_fixture_run'=>$run,'_weact_next_cms_created'=>$origin,'_weact_public_id'=>$publicId,
                    '_weact_board_tab'=>$input['category'],'_weact_next_cms_version'=>1,'_weact_next_cms_original_snapshot'=>$snapshot]]),true,false);
            if(!is_int($inserted) || $inserted<1 || $wpdb->last_error!=='')throw new \RuntimeException('Native creation failed');$id=$inserted;$tracked[]=$id;
            clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=self::owner($id,$origin,$publicId);
            if(!$post || $post->post_title!==$input['title'] || $post->post_content!=='<p></p>' || $post->post_excerpt!==''
                || (string)get_post_meta($id,'_weact_next_cms_version',true)!=='1' || get_post_meta($id,'_weact_next_cms_original_snapshot',true)!==$snapshot
                || get_post_meta($id,'_thumbnail_id',true)!=='')throw new \RuntimeException('Native creation bytes changed');
            $wpdb->last_error='';Cms::syncPost($id,$post,false,true);if($wpdb->last_error!=='')throw new \RuntimeException('Creation projection failed');
            $row=$wpdb->get_row($wpdb->prepare("SELECT public_id,title,body_html,publication_status,author_ref,version FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$publicId),ARRAY_A);
            if($wpdb->last_error!=='' || !$row || $row['public_id']!==$publicId || $row['title']!==$input['title'] || $row['body_html']!=='<p></p>'
                || $row['publication_status']!=='draft' || $row['author_ref']!=='wp:'.$actor || (int)$row['version']!==1)throw new \RuntimeException('Creation projection changed');
            $revision=self::revision($post);$tracked[]=$revision;
            $receipt=$origin+['id'=>$id,'publicId'=>$publicId];$wpdb->last_error='';
            if(!add_option($key,$receipt,'',false) || $wpdb->last_error!=='' || get_option($key)!==$receipt)throw new \RuntimeException('Creation receipt failed');
            if(method_exists(CmsBridge::class,'version'))self::meta($id,'_weact_next_cms_effect_pending',CmsBridge::version($post));
            $session=CmsBridge::refreshSession();if($session instanceof \WP_Error)return$session;
            $current=self::grant($input['resource']);if($current instanceof \WP_Error)return$current;
            if(get_current_user_id()!==$actor || $current!==$grant || (is_array($pilotAuthority)&&!CmsDraftPilot::matches($pilotAuthority,true)))return CmsMutation::error('FORBIDDEN',403);
            clean_post_cache($id);wp_cache_delete($id,'post_meta');$fresh=self::owner($id,$origin,$publicId);
            if(!$fresh || $fresh->post_title!==$input['title'] || $fresh->post_content!=='<p></p>' || $fresh->post_excerpt!==''
                || get_post_meta($id,'_weact_next_cms_original_snapshot',true)!==$snapshot || (string)get_post_meta($id,'_weact_next_cms_version',true)!=='1'
                || get_post_meta($id,'_thumbnail_id',true)!=='' || get_option($key)!==$receipt)throw new \RuntimeException('Final creation proof changed');
            $wpdb->last_error='';$finalRow=$wpdb->get_row($wpdb->prepare("SELECT public_id,title,body_html,publication_status,author_ref,version FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$publicId),ARRAY_A);
            clean_post_cache($revision);wp_cache_delete($revision,'post_meta');$finalRevision=get_post($revision);
            if($wpdb->last_error!=='' || $finalRow!==$row || !$finalRevision instanceof \WP_Post || $finalRevision->post_type!=='revision'
                || (int)$finalRevision->post_parent!==$id || $finalRevision->post_title!==$input['title'] || $finalRevision->post_content!=='<p></p>'
                || $finalRevision->post_excerpt!=='' || (string)get_post_meta($revision,'_weact_next_cms_revision_featured',true)!=='0')throw new \RuntimeException('Final creation history changed');
            if(class_exists(CmsDemoScope::class) && !CmsDemoScope::recordCreated($fresh,$input['resource'],$run))throw new \RuntimeException('Creation scope changed');
            $session=CmsBridge::refreshSession();if($session instanceof \WP_Error)return$session;
            $current=self::grant($input['resource']);if($current instanceof \WP_Error)return$current;
            if(get_current_user_id()!==$actor || $current!==$grant || (is_array($pilotAuthority)&&!CmsDraftPilot::matches($pilotAuthority,true)))return CmsMutation::error('FORBIDDEN',403);
            // Verify this actor can reopen the draft before committing its owner and scope.
            $document=CmsBridge::detail(['resource'=>$input['resource'],'id'=>$id]);
            if($document instanceof \WP_Error)return$document;
            if(!is_array($document))throw new \RuntimeException('Creation detail unavailable');
            if(is_array($pilotAuthority)&&(!CmsDraftPilot::matches($pilotAuthority,true)||!CmsDraftPilot::allowsPost($fresh)))return CmsMutation::error('FORBIDDEN',403);
            if($wpdb->query('COMMIT')===false)throw new \RuntimeException('Creation commit failed');$transaction=false;$committed=true;
            clean_post_cache($id);wp_cache_delete($id,'post_meta');
            // A versioned worker handles search after COMMIT; enqueue does not acknowledge completion.
            if(class_exists(CmsEffects::class))try{CmsEffects::enqueue($id);}catch(\Throwable $ignored){}
            return $document;
        }catch(\Throwable $e){return CmsMutation::error('SOURCE_UNAVAILABLE',503);}
        finally{
            if($transaction)try{$wpdb->query('ROLLBACK');}catch(\Throwable $ignored){}
            if(!$committed){
                if(function_exists('clean_user_cache'))try{clean_user_cache($actor);}catch(\Throwable $ignored){}
                wp_cache_delete($actor,'user_meta');
                foreach(array_unique(array_merge($tracked,array_filter([$id,$revision])))as$objectId){try{clean_post_cache($objectId);}catch(\Throwable $ignored){}wp_cache_delete($objectId,'posts');wp_cache_delete($objectId,'post_meta');}
                if(function_exists('wp_cache_set_posts_last_changed'))wp_cache_set_posts_last_changed();
                foreach([$key,'weact_cms_sync_error','alloptions','notoptions']as$option)wp_cache_delete($option,'options');
            }
            if($tracker!==null)remove_action('wp_insert_post',$tracker,PHP_INT_MAX);
            if($metaTracker!==null)remove_filter('add_post_metadata',$metaTracker,PHP_INT_MAX);
            if($titleFilter!==null)remove_filter('wp_insert_post_data',$titleFilter,PHP_INT_MAX);
            if($guard!==null)remove_filter('query',$guard,PHP_INT_MAX);
            if($driver!==null)mysqli_report($reportMode);
            if($hookRemoved)add_action('save_post',[Cms::class,'syncPost'],30,3);
        }
    }
}
