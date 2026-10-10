<?php
declare(strict_types=1);

/** CP69 qualification: one run-owned native story, no uploads or customer writes. */
final class NextCmsEffectsFixture
{
    private const USER_MARKER='_weact_next_cms_effects_fixture';
    private const EFFECT='_weact_next_cms_effect_pending';
    private const HOOK='weact_next_cms_reconcile_effect';
    private static function check(bool $ok): void {
        if(!$ok)throw new RuntimeException('Owned effects fixture refused',(int)(debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS,1)[0]['line']??0));
    }
    private static function emit(array $data): void {echo 'WEACT_NEXT_CMS_EFFECTS_JSON='.json_encode($data,JSON_THROW_ON_ERROR)."\n";}
    private static function persist(string $key,array $state): void {
        foreach([$key,'alloptions','notoptions']as$name)wp_cache_delete($name,'options');
        update_option($key,$state,false);self::check(get_option($key)===$state);
    }
    private static function actor(array $state): void {
        $u=get_userdata($state['user']);self::check($u instanceof WP_User && $u->user_login===$state['tag']
            && $u->roles===['weact_client'] && get_user_meta($u->ID,self::USER_MARKER,true)===$state['run']);
    }
    private static function auth(array $state): void {
        self::actor($state);$expires=time()+1800;$token=WP_Session_Tokens::get_instance($state['user'])->create($expires);
        $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expires,'logged_in',$token);wp_set_current_user($state['user']);
        self::check(!(\Weact\CmsBridge::refreshSession() instanceof WP_Error));
    }
    private static function fresh(int $id): WP_Post {
        clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);self::check($post instanceof WP_Post);return$post;
    }
    private static function documents(array $state): array {
        global $wpdb;$wpdb->last_error='';$rows=$wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->posts} WHERE post_author=%d ORDER BY ID",$state['user']),ARRAY_A);
        self::check($wpdb->last_error==='');$docs=[];$revisions=[];
        foreach($rows as$row){$id=(int)$row['ID'];if($row['post_type']==='revision'){$revisions[]=$row;continue;}
            $post=self::fresh($id);self::check($post->post_type==='weact_story' && in_array($post->post_status,['draft','publish','private'],true)
                && $post->post_password==='' && (int)$post->post_author===$state['user'] && str_starts_with($post->post_title,$state['tag'].' ')
                && get_post_meta($id,'_weact_next_cms_fixture_run',true)===$state['run'] && get_post_meta($id,'_weact_board_tab',true)==='rescue'
                && get_post_meta($id,'_weact_cms_import_source_url',true)==='' && get_post_meta($id,'_weact_source_url',true)==='');
            $uuid=get_post_meta($id,'_weact_public_id',true);self::check(is_string($uuid) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$uuid) && $post->post_name==='next-cms-'.$uuid);
            $origin=get_post_meta($id,'_weact_next_cms_created',true);self::check(is_array($origin) && array_keys($origin)===['version','actor','run','resource','mutationId','requestHash']
                && $origin['version']===1 && $origin['actor']===$state['user'] && $origin['run']===$state['run'] && $origin['resource']==='stories.rescue'
                && is_string($origin['mutationId']) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$origin['mutationId']));
            $original=get_post_meta($id,'_weact_next_cms_original_snapshot',true);self::check(is_array($original) && $original['version']===2 && $original['html']==='<p></p>'
                && $original['excerpt']==='' && $original['featuredId']===0 && $original['title']===$state['tag'].' 구조된 강아지가 가족을 만났습니다'
                && $origin['requestHash']===hash('sha256',serialize(['resource'=>'stories.rescue','title'=>$original['title'],'category'=>'rescue','mutationId'=>$origin['mutationId']])));
            $receiptKey='weact_nextcms_create_'.$state['user'].'_'.str_replace('-','',$origin['mutationId']);self::check(get_option($receiptKey,null)===$origin+['id'=>$id,'publicId'=>$uuid]);
            $unique=$wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE BINARY meta_key='_weact_public_id' AND BINARY meta_value=%s",$uuid));
            self::check($wpdb->last_error==='' && count($unique)===1 && (int)$unique[0]===$id && (int)get_post_meta($id,'_thumbnail_id',true)===0);
            $projection=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid),ARRAY_A);
            self::check($wpdb->last_error==='' && is_array($projection) && $projection['author_ref']==='wp:'.$state['user'] && $projection['slug']==='cms-'.$uuid
                && $projection['title']===$post->post_title && $projection['body_html']===$post->post_content
                && $projection['publication_status']===($post->post_status==='publish'?'published':'draft')
                && in_array($projection['source_published_at'],[$post->post_date_gmt,$post->post_date_gmt.'.000000'],true));
            foreach(wp_get_post_revisions($id)as$rev)self::check((int)$rev->post_author===$state['user'] && (int)$rev->post_parent===$id
                && (string)get_post_meta($rev->ID,'_weact_next_cms_revision_featured',true)==='0' && is_array(get_post_meta($rev->ID,'_weact_next_cms_revision_lifecycle',true)));
            $docs[$id]=['post'=>$post,'projection'=>$projection,'uuid'=>$uuid,'receiptKey'=>$receiptKey,'origin'=>$origin];
        }
        foreach($revisions as$row)self::check(isset($docs[(int)$row['post_parent']]));self::check(count($docs)<=1);return$docs;
    }
    /** Exclude only index coordination metadata; all canonical source/history/receipts remain hashed. */
    private static function canonical(array $state): string {
        global $wpdb;$wpdb->last_error='';$posts=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE post_author=%d ORDER BY ID",$state['user']),ARRAY_A);
        $meta=$wpdb->get_results($wpdb->prepare("SELECT m.* FROM {$wpdb->postmeta} m INNER JOIN {$wpdb->posts} p ON p.ID=m.post_id WHERE p.post_author=%d AND m.meta_key NOT IN (%s,%s,%s,%s) ORDER BY m.meta_id",
            $state['user'],self::EFFECT,'_weact_search_digest','_weact_search_pending','_relevanssi_noindex_reason'),ARRAY_A);
        $projection=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s ORDER BY id",'wp:'.$state['user']),ARRAY_A);
        $receipts=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->options} WHERE option_name LIKE %s ORDER BY option_id",$wpdb->esc_like('weact_nextcms_create_'.$state['user'].'_').'%'),ARRAY_A);
        self::check($wpdb->last_error==='');return hash('sha256',serialize([$posts,$meta,$projection,$receipts]));
    }
    private static function indexRows(int $id): int {
        global $wpdb;$wpdb->last_error='';$n=$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}relevanssi WHERE doc=%d OR item=%d",$id,$id));
        self::check($wpdb->last_error==='' && is_numeric($n));return(int)$n;
    }
    private static function events(int $id): array {
        $out=[];foreach(_get_cron_array()?:[]as$time=>$hooks)foreach($hooks[self::HOOK]??[]as$event){$args=$event['args']??[];
            if(($args[0]??null)!==$id)continue;self::check(count($args)===2 && is_string($args[1]) && preg_match('/^sha256:[a-f0-9]{64}$/D',$args[1]));
            $out[]=['timestamp'=>(int)$time,'version'=>$args[1]];}
        return$out;
    }
    private static function clearEvents(int $id): void {
        foreach(self::events($id)as$event)wp_clear_scheduled_hook(self::HOOK,[$id,$event['version']]);
        foreach(range(0,3)as$a)wp_clear_scheduled_hook('weact_search_index_post',[$id,$a]);
        self::check(self::events($id)===[]);
    }
    private static function scheduler(array $state,int &$hits): Closure {
        return static function($pre,$event,$wpError)use($state,&$hits){$args=$event->args??[];$id=$args[0]??0;
            if(!in_array($event->hook??'',[self::HOOK,'weact_search_index_post'],true) || !is_int($id) || $id<1)return$pre;
            $p=get_post($id);if(!$p instanceof WP_Post || (int)$p->post_author!==$state['user'] || get_post_meta($id,'_weact_next_cms_fixture_run',true)!==$state['run'])return$pre;
            if($event->hook===self::HOOK)$hits++;return false;};
    }
    private static function observe(array $state): array {
        $docs=self::documents($state);self::check(count($docs)===1);$doc=reset($docs);$p=$doc['post'];$id=$p->ID;
        $hash=self::canonical($state);if($state['canonical']!=='')self::check($hash===$state['canonical']);
        return ['run'=>$state['run'],'id'=>$id,'version'=>\Weact\CmsBridge::version($p),'status'=>$p->post_status,
            'counter'=>(int)get_post_meta($id,'_weact_next_cms_version',true),'revisionCount'=>count(wp_get_post_revisions($id)),
            'marker'=>get_post_meta($id,self::EFFECT,true),'digest'=>get_post_meta($id,'_weact_search_digest',true),
            'pending'=>get_post_meta($id,'_weact_search_pending',true),'indexRows'=>self::indexRows($id),'events'=>self::events($id),
            'canonicalHash'=>$hash,'public'=>\Weact\Cms::isPublicPost($p),'s3Writes'=>0];
    }
    private static function write(array &$state,string $key,string $intent,bool $emit=true): array {
        self::check(in_array($intent,['save','publish','unpublish','private','draft'],true));
        self::auth($state);$before=self::observe($state);$id=$before['id'];$p=self::fresh($id);$hits=0;$filter=self::scheduler($state,$hits);
        add_filter('pre_schedule_event',$filter,PHP_INT_MAX,3);
        // The analyzer failure is local to this one operation; no endpoint/config is changed.
        $blocked=0;$endpoint=rtrim((string)getenv('WEACT_SEARCH_ENDPOINT'),'/').'/_analyze';
        $fail=static function($pre,$args,$url)use($endpoint,&$blocked){if($url===$endpoint){$blocked++;return new WP_Error('owned_effects_analyzer_unavailable','Owned analyzer unavailable');}return$pre;};
        add_filter('pre_http_request',$fail,PHP_INT_MAX,3);
        try{
            if(in_array($intent,['private','draft'],true) && (($intent==='private') || $p->post_status==='private'))
                $result=\Weact\CmsVisibility::change(['id'=>'wp:'.$id,'resource'=>'stories.rescue','version'=>$before['version'],'intent'=>$intent,'mutationId'=>wp_generate_uuid4()]);
            else $result=\Weact\CmsMutation::save(['id'=>'wp:'.$id,'resource'=>'stories.rescue','version'=>$before['version'],'title'=>$p->post_title,
                'category'=>'rescue','html'=>'<p>'.$state['tag'].' 구조된 강아지가 가족을 만났습니다 '.($before['counter']+1).'</p>',
                'intent'=>$intent,'mutationId'=>wp_generate_uuid4()]);
        }finally{remove_filter('pre_schedule_event',$filter,PHP_INT_MAX);remove_filter('pre_http_request',$fail,PHP_INT_MAX);}
        self::check(is_array($result) && ($result['id']??null)==='wp:'.$id);$state['canonical']=self::canonical($state);self::persist($key,$state);
        $after=self::observe($state);self::check($after['counter']===$before['counter']+1 && $after['revisionCount']===$before['revisionCount']+2
            && $after['marker']===$after['version'] && $hits>=1 && !wp_next_scheduled(self::HOOK,[$id,$after['version']]));
        self::clearEvents($id);$out=$after+['committed'=>true,'schedulerFailures'=>$hits,'analyzerFailureInstalled'=>true,'analyzerFailures'=>$blocked];
        if($emit)self::emit($out);return$out;
    }
    private static function sync(array $state): void {
        global $wpdb;$now=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);if($now===$state['sync'])return;
        self::check(!$now || !maybe_unserialize($now['option_value']));if($now)self::check($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND BINARY option_name=%s AND BINARY option_value=%s AND BINARY autoload=%s",$now['option_id'],'weact_cms_sync_error',$now['option_value'],$now['autoload']))===1);
        if($state['sync'])self::check($wpdb->insert($wpdb->options,$state['sync'])===1);foreach(['alloptions','notoptions','weact_cms_sync_error']as$name)wp_cache_delete($name,'options');
        self::check($wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A)===$state['sync']);
    }
    private static function cleanup(array $state,string $key): void {
        global $wpdb;self::actor($state);$docs=self::documents($state);if($state['canonical']!=='')self::check(self::canonical($state)===$state['canonical']);wp_set_current_user(0);
        $receiptKeys=[];foreach($docs as$id=>$doc){$receiptKeys[]=$doc['receiptKey'];$projection=$doc['projection'];
            foreach(['animal_content','content_media','external_links','source_records']as$table)self::check(!$wpdb->get_var($wpdb->prepare("SELECT content_id FROM {$wpdb->prefix}weact_$table WHERE content_id=%d LIMIT 1",$projection['id'])) && $wpdb->last_error==='');
            self::check(get_option('weact_search_lock_'.$id,null)===null);self::clearEvents($id);relevanssi_remove_doc($id);self::check(self::indexRows($id)===0);
            self::check((bool)wp_delete_post($id,true) && !get_post($id));self::check($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$projection['id'],'public_id'=>$doc['uuid'],'author_ref'=>'wp:'.$state['user'],'slug'=>$projection['slug']])===1);
            $receipt=$doc['origin']+['id'=>$id,'publicId'=>$doc['uuid']];self::check(get_option($doc['receiptKey'],null)===$receipt && delete_option($doc['receiptKey']) && get_option($doc['receiptKey'],null)===null);
            self::check(self::events($id)===[] && self::indexRows($id)===0 && get_post_meta($id)===[]);
        }
        $remaining=$wpdb->get_col($wpdb->prepare("SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s",$wpdb->esc_like('weact_nextcms_create_'.$state['user'].'_').'%'));self::check($wpdb->last_error==='' && $remaining===[]);
        self::check(!$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_author=%d LIMIT 1",$state['user'])) && !$wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s LIMIT 1",'wp:'.$state['user'])) && $wpdb->last_error==='');
        require_once ABSPATH.'wp-admin/includes/user.php';self::check((bool)wp_delete_user($state['user']) && !get_userdata($state['user']));self::sync($state);self::check(delete_option($key) && get_option($key,null)===null);
        self::emit(['run'=>$state['run'],'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0],'indexRows'=>0,'cronEvents'=>0]);
    }
    public static function run(): void {
        global $wpdb;self::check(PHP_SAPI==='cli' && getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_EFFECTS_TEST_ALLOW')==='1'
            && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_'
            && getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && in_array(getenv('WEACT_NEXT_CMS_WRITE_SCOPE'),['fixture','disabled'],true)
            && class_exists(\Weact\CmsEffects::class) && function_exists('relevanssi_remove_doc'));
        $run=getenv('WEACT_NEXT_CMS_EFFECTS_RUN');self::check(is_string($run) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run));
        $tag='nextcms_effects_'.str_replace('-','',$run);$key='weact_'.$tag;$mode=getenv('WEACT_NEXT_CMS_EFFECTS_MODE');
        self::check(getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture' || $mode==='disabled');
        if($mode==='setup'){
            self::check(get_option($key,null)===null && !get_user_by('login',$tag));$sync=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);self::check(!$sync || !maybe_unserialize($sync['option_value']));
            $state=['run'=>$run,'tag'=>$tag,'user'=>0,'canonical'=>'','sync'=>$sync];self::persist($key,$state);
            $uid=wp_insert_user(['user_login'=>$tag,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$tag.'@example.invalid','display_name'=>'Next 효과 검증 운영자','role'=>'weact_client']);self::check(is_int($uid) && $uid>0);$state['user']=$uid;
            update_user_meta($uid,self::USER_MARKER,$run);self::persist($key,$state);
            update_user_meta($uid,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>true,'edit'=>true,'publish'=>true]]]);
            $g=['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'expiresAt'=>time()+3500];update_user_meta($uid,'_weact_next_cms_fixture_create_grant',$g);
            update_user_meta($uid,'_weact_next_cms_fixture_lifecycle_grant',['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'actions'=>['publish','unpublish','editPublished'],'expiresAt'=>time()+3500]);
            update_user_meta($uid,'_weact_next_cms_fixture_visibility_grant',['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'actions'=>['private','draft','editPrivate'],'expiresAt'=>time()+3500]);
            self::auth($state);$hits=0;$filter=self::scheduler($state,$hits);add_filter('pre_schedule_event',$filter,PHP_INT_MAX,3);
            try{$result=\Weact\CmsCreate::create(['resource'=>'stories.rescue','title'=>$tag.' 구조된 강아지가 가족을 만났습니다','category'=>'rescue','mutationId'=>wp_generate_uuid4()]);}
            finally{remove_filter('pre_schedule_event',$filter,PHP_INT_MAX);}
            self::check(is_array($result));$state['canonical']=self::canonical($state);self::persist($key,$state);$data=self::observe($state);
            self::check($data['counter']===1 && $data['revisionCount']===1 && $data['marker']===$data['version'] && $hits>=1);self::clearEvents($data['id']);
            self::emit($data+['schedulerFailures'=>$hits,'nativeCapsAbsent'=>!user_can($uid,'edit_weact_contents') && !user_can($uid,'upload_files')]);return;
        }
        $state=get_option($key,null);if($state===null && $mode==='cleanup'){self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0],'indexRows'=>0,'cronEvents'=>0]);return;}
        self::check(is_array($state) && $state['run']===$run && $state['tag']===$tag && $state['user']>0);self::actor($state);
        if($mode==='cleanup'){self::cleanup($state,$key);return;}
        if($mode==='write'){self::write($state,$key,(string)getenv('WEACT_NEXT_CMS_EFFECTS_ACTION'));return;}
        $before=self::observe($state);$id=$before['id'];$version=$before['version'];$oldHash=$before['canonicalHash'];wp_set_current_user(0);unset($_COOKIE[LOGGED_IN_COOKIE]);
        if($mode==='inspect'){self::emit($before);return;}
        if($mode==='repair'){
            self::clearEvents($id);\Weact\CmsEffects::reconcile();$at=wp_next_scheduled(self::HOOK,[$id,$version]);self::check(is_int($at) && $at>=time()-2 && $at<=time()+2);
            self::emit(self::observe($state)+['repaired'=>true]);return;
        }
        if($mode==='disabled'){
            $events=self::events($id);self::check(!\Weact\CmsMutation::enabled() && !\Weact\CmsEffects::enqueue($id) && !\Weact\CmsEffects::run($id,$version));\Weact\CmsEffects::reconcile();
            $after=self::observe($state);self::check($after===$before && self::events($id)===$events);self::emit($after+['disabledNoEffects'=>true]);return;
        }
        if($mode==='search'){
            $post=self::fresh($id);$link=\Weact\Cms::link($post);$result=\Weact\CmsSearch::service()->search($state['tag'].' 강아지가',1,'results');
            self::emit(self::observe($state)+['searchFound'=>in_array($link,array_column($result['items'],'url'),true),'searchItemCount'=>count($result['items'])]);return;
        }
        if($mode==='wrong-fixture'){
            $events=self::events($id);
            // Simulate an ineligible read without modifying identity metadata or customer records.
            $filter=static function($pre,$objectId,$name,$single)use($id){
                if((int)$objectId===$id && $name==='_weact_next_cms_fixture_run')return$single?'not-a-fixture':['not-a-fixture'];return$pre;};
            add_filter('get_post_metadata',$filter,PHP_INT_MAX,4);
            try{$ok=\Weact\CmsEffects::run($id,$version);$enqueued=\Weact\CmsEffects::enqueue($id);}
            finally{remove_filter('get_post_metadata',$filter,PHP_INT_MAX);}
            $after=self::observe($state);self::check(!$ok && !$enqueued && $after===$before && self::events($id)===$events);
            self::emit($after+['wrongFixtureNoEffects'=>true]);return;
        }
        if($mode==='ack-race'){
            self::check($before['public'] && $before['marker']===$version);self::clearEvents($id);$hits=0;
            $query=static function($sql)use(&$state,$key,$id,$version,&$hits){
                global $wpdb;
                if($hits || !str_starts_with($sql,"DELETE FROM {$wpdb->postmeta} WHERE post_id=".$id.' ')
                    || !str_contains($sql,"meta_key='".self::EFFECT."'") || !str_contains($sql,"BINARY meta_value='".$version."'"))return$sql;
                $hits++;self::write($state,$key,'save',false);wp_set_current_user(0);unset($_COOKIE[LOGGED_IN_COOKIE]);return$sql;};
            add_filter('query',$query,PHP_INT_MAX);
            try{$ok=\Weact\CmsEffects::run($id,$version);}
            finally{remove_filter('query',$query,PHP_INT_MAX);wp_set_current_user(0);unset($_COOKIE[LOGGED_IN_COOKIE]);}
            $after=self::observe($state);self::check($hits===1 && !$ok && $after['counter']===$before['counter']+1
                && $after['revisionCount']===$before['revisionCount']+2 && $after['version']!==$version && $after['marker']===$after['version']);
            self::emit($after+['ackRacePreservedNewest'=>true,'ackRaceHits'=>$hits,'oldCompleted'=>$ok]);return;
        }
        self::check(in_array($mode,['run','fail-run','lock-run','stale-run'],true));
        if($mode==='stale-run'){$input=json_decode((string)getenv('WEACT_NEXT_CMS_EFFECTS_INPUT'),true,4,JSON_THROW_ON_ERROR);$version=$input['version']??'';self::check(is_string($version) && preg_match('/^sha256:[a-f0-9]{64}$/D',$version) && $version!==$before['version']);}
        else self::clearEvents($id);$blocked=0;$filter=null;$lock=null;
        if($mode==='fail-run'){$endpoint=rtrim((string)getenv('WEACT_SEARCH_ENDPOINT'),'/').'/_analyze';$filter=static function($pre,$args,$url)use($endpoint,&$blocked){if($url===$endpoint){$blocked++;return new WP_Error('owned_effects_analyzer_unavailable','Owned analyzer unavailable');}return$pre;};add_filter('pre_http_request',$filter,PHP_INT_MAX,3);}
        if($mode==='lock-run'){$lock=['token'=>wp_generate_uuid4(),'expires'=>time()+120];self::check(add_option('weact_search_lock_'.$id,$lock,'',false));}
        try{$ok=\Weact\CmsEffects::run($id,$version);}
        finally{if($filter)remove_filter('pre_http_request',$filter,PHP_INT_MAX);if($lock){self::check(get_option('weact_search_lock_'.$id)===$lock);self::check(delete_option('weact_search_lock_'.$id));}}
        $after=self::observe($state);self::check($after['canonicalHash']===$oldHash);
        $retry=wp_next_scheduled(self::HOOK,[$id,$before['version']]);
        if(in_array($mode,['fail-run','lock-run'],true))self::check(!$ok && $after['marker']===$before['marker'] && is_int($retry) && $retry>=time()+25 && $retry<=time()+31);
        if($mode==='fail-run')self::check($blocked>=1 && $after['digest']===$before['digest'] && $after['indexRows']===$before['indexRows']);
        if($mode==='stale-run')self::check(!$ok && $after['marker']===$before['marker'] && $after['digest']===$before['digest'] && $after['indexRows']===$before['indexRows']);
        if($ok)self::check($after['marker']==='' && $after['pending']==='' && ($after['public']?$after['digest']===\Weact\CmsSearch::digest(self::fresh($id)):$after['digest']==='' && $after['indexRows']===0));
        self::emit($after+['completed'=>$ok,'analyzerFailures'=>$blocked,'anonymousWorker'=>get_current_user_id()===0,'retryDelay'=>is_int($retry)?$retry-time():null]);
    }
}
try{NextCmsEffectsFixture::run();}catch(Throwable $e){throw new RuntimeException('Next CMS effects fixture refused; preserve owned state',($e instanceof RuntimeException)?$e->getCode():0);}
