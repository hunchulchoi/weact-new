<?php
declare(strict_types=1);

/** CP64: exact test accounts and their generated drafts only. No media/storage operations. */
final class NextCmsCreateFixture
{
    private const MARKER='_weact_next_cms_create_fixture';
    private const GRANT='_weact_next_cms_fixture_create_grant';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned creation fixture refused');}
    private static function emit(array $data): void {echo 'WEACT_NEXT_CMS_CREATE_JSON='.json_encode($data,JSON_THROW_ON_ERROR)."\n";}
    private static function persist(string $key,array $state): void {
        foreach([$key,'alloptions','notoptions']as$name)wp_cache_delete($name,'options');
        update_option($key,$state,false);self::check(get_option($key)===$state);
    }
    private static function policy(): array {return ['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>true,'edit'=>true]]];}
    private static function owners(array $state): void {
        foreach(['user','control']as$actor){if(!$state[$actor])continue;$user=get_userdata($state[$actor]);
            self::check($user instanceof WP_User && $user->user_login===$state['tag'].($actor==='control'?'_control':'')
                && $user->roles===['weact_client'] && get_user_meta($user->ID,self::MARKER,true)===$state['run']);}
    }
    private static function restore(array &$state,string $key): void {
        wp_set_current_user(0);
        foreach($state['overrides']as$meta=>$entry){self::check(in_array($meta,['session_tokens','_weact_client_permissions',self::GRANT,'_weact_client_disabled'],true));
            if($entry['exists'])update_user_meta($state['user'],$meta,wp_slash($entry['value']));else delete_user_meta($state['user'],$meta);}
        $state['overrides']=[];self::persist($key,$state);clean_user_cache($state['user']);wp_cache_delete($state['user'],'user_meta');
    }
    private static function override(array &$state,string $key,string $meta,$value): void {
        self::check($state['overrides']===[]);$state['overrides'][$meta]=['exists'=>metadata_exists('user',$state['user'],$meta),'value'=>get_user_meta($state['user'],$meta,true)];self::persist($key,$state);
        wp_set_current_user(0);if($value===null)delete_user_meta($state['user'],$meta);else update_user_meta($state['user'],$meta,wp_slash($value));
        clean_user_cache($state['user']);wp_cache_delete($state['user'],'user_meta');
    }
    private static function receipts(array $state): array {
        global $wpdb;$out=[];
        foreach(['user','control']as$actor){if(!$state[$actor])continue;$prefix='weact_nextcms_create_'.$state[$actor].'_';
            $rows=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->options} WHERE option_name LIKE %s ORDER BY option_id",$wpdb->esc_like($prefix).'%'),ARRAY_A);self::check($wpdb->last_error==='');
            foreach($rows as$row){self::check((bool)preg_match('/^'.preg_quote($prefix,'/').'[a-f0-9]{32}$/D',$row['option_name']));$out[]=$row;}}
        return$out;
    }
    private static function rawSnapshot(array $state): string {
        global $wpdb;$ids=array_values(array_filter([$state['user'],$state['control']]));self::check(count($ids)===2);
        $posts=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE post_author IN (%d,%d) ORDER BY ID",...$ids),ARRAY_A);
        $meta=$wpdb->get_results($wpdb->prepare("SELECT m.* FROM {$wpdb->postmeta} m INNER JOIN {$wpdb->posts} p ON p.ID=m.post_id WHERE p.post_author IN (%d,%d) ORDER BY m.meta_id",...$ids),ARRAY_A);
        $projection=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE author_ref IN (%s,%s) ORDER BY id",'wp:'.$ids[0],'wp:'.$ids[1]),ARRAY_A);self::check($wpdb->last_error==='');
        return hash('sha256',serialize([$posts,$meta,$projection,self::receipts($state)]));
    }
    private static function documents(array $state): array {
        global $wpdb;$rows=$wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->posts} WHERE post_author IN (%d,%d) ORDER BY ID",$state['user'],$state['control']),ARRAY_A);self::check($wpdb->last_error==='');$posts=[];$revisions=[];
        foreach($rows as$row){$id=(int)$row['ID'];if($row['post_type']==='revision'){$revisions[]=$row;continue;}
            $post=get_post($id);self::check($post instanceof WP_Post && $post->post_type==='weact_story' && $post->post_status==='draft'
                && (int)$post->post_author===$state['user'] && str_starts_with($post->post_title,$state['tag'].' ')
                && get_post_meta($id,'_weact_next_cms_fixture_run',true)===$state['run'] && get_post_meta($id,'_weact_board_tab',true)==='rescue');
            $publicId=get_post_meta($id,'_weact_public_id',true);self::check(is_string($publicId) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$publicId));
            $origin=get_post_meta($id,'_weact_next_cms_created',true);self::check(is_array($origin) && array_keys($origin)===['version','actor','run','resource','mutationId','requestHash']
                && $origin['version']===1 && $origin['actor']===$state['user'] && $origin['run']===$state['run'] && $origin['resource']==='stories.rescue'
                && is_string($origin['mutationId']) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$origin['mutationId'])
                && is_string($origin['requestHash']) && (bool)preg_match('/^[a-f0-9]{64}$/D',$origin['requestHash']));
            $receiptKey='weact_nextcms_create_'.$state['user'].'_'.str_replace('-','',$origin['mutationId']);
            self::check(get_option($receiptKey,null)===$origin+['id'=>$id,'publicId'=>$publicId]
                && get_post_meta($id,'_weact_cms_import_source_url',true)==='' && get_post_meta($id,'_weact_source_url',true)==='');
            $original=get_post_meta($id,'_weact_next_cms_original_snapshot',true);
            self::check(is_array($original) && $original['version']===2 && $original['html']==='<p></p>' && $original['excerpt']==='' && $original['featuredId']===0
                && is_string($original['title']) && str_starts_with($original['title'],$state['tag'].' ')
                && $origin['requestHash']===hash('sha256',serialize(['resource'=>'stories.rescue','title'=>$original['title'],'category'=>'rescue','mutationId'=>$origin['mutationId']])));
            $nativeRevisions=wp_get_post_revisions($id);$revisionBodies=array_map(static fn($revision)=>$revision->post_content,array_values($nativeRevisions));
            self::check(in_array('<p></p>',$revisionBodies,true) && in_array($post->post_content,$revisionBodies,true));
            foreach($nativeRevisions as$revision)self::check((string)get_post_meta($revision->ID,'_weact_next_cms_revision_featured',true)==='0');
            self::check((int)get_post_meta($id,'_weact_next_cms_version',true)>=1 && (int)get_post_meta($id,'_thumbnail_id',true)===0);
            $ids=$wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$publicId));self::check($wpdb->last_error==='' && count($ids)===1 && (int)$ids[0]===$id);
            $projection=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$publicId),ARRAY_A);
            self::check($wpdb->last_error==='' && $projection && $projection['author_ref']==='wp:'.$state['user'] && $projection['slug']==='cms-'.$publicId
                && $projection['title']===$post->post_title && $projection['body_html']===$post->post_content && $projection['publication_status']==='draft');
            $posts[$id]=['id'=>$id,'publicId'=>$publicId,'title'=>$post->post_title,'bodyHash'=>hash('sha256',$post->post_content),'html'=>$post->post_content,
                'counter'=>(int)get_post_meta($id,'_weact_next_cms_version',true),'version'=>\Weact\CmsBridge::version($post),'projection'=>$projection];}
        foreach($revisions as$row)self::check(isset($posts[(int)$row['post_parent']]));
        return['posts'=>$posts,'revisions'=>count($revisions)];
    }
    private static function inspect(array $state): void {
        $docs=self::documents($state);$receiptRows=self::receipts($state);
        self::emit(['run'=>$state['run'],'documents'=>array_values(array_map(static function($doc){unset($doc['projection']);return$doc;},$docs['posts'])),
            'postCount'=>count($docs['posts']),'revisionCount'=>$docs['revisions'],'receiptCount'=>count($receiptRows),'snapshotHash'=>self::rawSnapshot($state),'s3Writes'=>0]);
    }
    private static function lateRace(array &$state,string $key,string $mode): void {
        global $wpdb;self::check($state['overrides']===[]);$before=self::rawSnapshot($state);$created=[];$hits=0;$revoked=false;
        $input=json_decode((string)getenv('WEACT_NEXT_CMS_CREATE_INPUT'),true,16,JSON_THROW_ON_ERROR);
        self::check(is_array($input) && ($input['resource']??null)==='stories.rescue' && str_starts_with($input['title']??'',$state['tag'].' '));
        $expiry=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expiry);$_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expiry,'logged_in',$token);wp_set_current_user($state['user']);
        $track=static function($id,$post)use($state,&$created){if($post instanceof WP_Post && (int)$post->post_author===$state['user']){$created[]=(int)$id;get_post($id);}};add_action('wp_insert_post',$track,PHP_INT_MAX,2);
        $revoke=function($id,$post,$update)use(&$state,$key,$mode,&$hits,&$revoked,$wpdb):void{
            if($hits || $update || !$post instanceof WP_Post || $post->post_type!=='weact_story' || (int)$post->post_author!==$state['user'])return;
            self::check($post->post_status==='draft' && str_starts_with($post->post_title,$state['tag'].' '));$hits++;
            $meta=$mode==='late-token-race'?'session_tokens':'_weact_client_permissions';$old=get_user_meta($state['user'],$meta,true);
            $state['overrides'][$meta]=['exists'=>true,'value'=>$old];self::persist($key,$state);
            $rows=$wpdb->get_results($wpdb->prepare("SELECT umeta_id,meta_value FROM {$wpdb->usermeta} WHERE user_id=%d AND BINARY meta_key=%s",$state['user'],$meta),ARRAY_A);self::check($wpdb->last_error==='' && count($rows)===1 && maybe_unserialize($rows[0]['meta_value'])===$old);
            $other=new wpdb(DB_USER,DB_PASSWORD,DB_NAME,DB_HOST);$other->suppress_errors(true);$other->show_errors(false);
            try{$other->set_prefix($wpdb->prefix);$other->set_charset($other->dbh,$wpdb->charset,$wpdb->collate);
                $sql=$mode==='late-token-race'?$other->prepare("DELETE FROM {$other->usermeta} WHERE umeta_id=%d AND user_id=%d AND BINARY meta_key=%s AND BINARY meta_value=%s",$rows[0]['umeta_id'],$state['user'],$meta,$rows[0]['meta_value']):
                    $other->prepare("UPDATE {$other->usermeta} SET meta_value=%s WHERE umeta_id=%d AND user_id=%d AND BINARY meta_key=%s AND BINARY meta_value=%s",serialize(['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>false,'edit'=>true]]]),$rows[0]['umeta_id'],$state['user'],$meta,$rows[0]['meta_value']);
                self::check($other->query($sql)===1 && $other->last_error==='');$revoked=true;
            }finally{$other->close();}};
        add_action('wp_insert_post',$revoke,PHP_INT_MAX,3);
        try{$result=\Weact\CmsCreate::create($input);}
        finally{remove_action('wp_insert_post',$revoke,PHP_INT_MAX);remove_action('wp_insert_post',$track,PHP_INT_MAX);self::restore($state,$key);}
        self::check(is_wp_error($result));$evicted=true;foreach($created as$id)if(get_post($id)!==null)$evicted=false;
        self::emit(['run'=>$state['run'],'status'=>$result->get_error_data()['status']??null,'hits'=>$hits,'crossConnection'=>$revoked,'createdNativeRows'=>count($created),'rolledBackCachesEvicted'=>$evicted,'unchanged'=>self::rawSnapshot($state)===$before]);
    }
    private static function sync(array $state): void {
        global $wpdb;$now=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);if($now===$state['sync'])return;self::check(!$now || !maybe_unserialize($now['option_value']));
        if($now)self::check($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND option_name=%s AND BINARY option_value=%s AND BINARY autoload=%s",$now['option_id'],'weact_cms_sync_error',$now['option_value'],$now['autoload']))===1);
        if($state['sync'])self::check($wpdb->insert($wpdb->options,$state['sync'])===1);foreach(['alloptions','notoptions','weact_cms_sync_error']as$name)wp_cache_delete($name,'options');self::check($wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A)===$state['sync']);
    }
    public static function run(): void {
        global $wpdb;self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_CREATE_TEST_ALLOW')==='1' && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture');
        $run=getenv('WEACT_NEXT_CMS_CREATE_RUN');self::check(is_string($run) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run));$tag='nextcms_create_'.str_replace('-','',$run);$key='weact_'.$tag;$mode=getenv('WEACT_NEXT_CMS_CREATE_MODE');
        if($mode==='setup'){
            self::check(get_option($key,null)===null && !get_user_by('login',$tag) && !get_user_by('login',$tag.'_control'));$sync=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);self::check(!$sync || !maybe_unserialize($sync['option_value']));
            $state=['run'=>$run,'tag'=>$tag,'user'=>0,'control'=>0,'overrides'=>[],'sync'=>$sync];self::persist($key,$state);$cookies=[];
            foreach(['user','control']as$actor){$login=$tag.($actor==='control'?'_control':'');$id=wp_insert_user(['user_login'=>$login,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$login.'@example.invalid','display_name'=>'Next 초안 검증 운영자','role'=>'weact_client']);self::check(is_int($id) && $id>0);$state[$actor]=$id;
                update_user_meta($id,self::MARKER,$run);update_user_meta($id,'_weact_client_permissions',self::policy());self::persist($key,$state);$expiry=time()+1800;$token=WP_Session_Tokens::get_instance($id)->create($expiry);$cookies[$actor]=wp_generate_auth_cookie($id,$expiry,'logged_in',$token);}
            update_user_meta($state['user'],self::GRANT,['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'expiresAt'=>time()+1800]);self::owners($state);self::check(self::documents($state)['posts']===[]);
            self::emit(['run'=>$run,'user'=>$state['user'],'control'=>$state['control'],'titlePrefix'=>$tag.' ','cookieName'=>LOGGED_IN_COOKIE,'cookieValue'=>$cookies['user'],'controlCookieValue'=>$cookies['control'],'nativeEditCap'=>user_can($state['user'],'edit_weact_contents'),'nativeUploadCap'=>user_can($state['user'],'upload_files')]);return;
        }
        $state=get_option($key,null);if($state===null && $mode==='cleanup'){self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);return;}self::check(is_array($state) && $state['run']===$run && $state['tag']===$tag);self::owners($state);
        if($mode==='restore'){self::restore($state,$key);self::emit(['run'=>$run,'restored'=>true]);return;}
        if($mode==='inspect'){self::inspect($state);return;}
        if(in_array($mode,['late-policy-race','late-token-race'],true)){self::lateRace($state,$key,$mode);return;}
        if(in_array($mode,['deny-create','deny-edit','deny-view','expire-grant','forge-grant','revoke-token','disable'],true)){
            if(in_array($mode,['deny-create','deny-edit','deny-view'],true)){$policy=self::policy();$policy['resources']['stories.rescue'][substr($mode,5)]=false;self::override($state,$key,'_weact_client_permissions',$policy);}
            elseif($mode==='revoke-token')self::override($state,$key,'session_tokens',null);
            elseif($mode==='disable')self::override($state,$key,'_weact_client_disabled','1');
            else{$grant=get_user_meta($state['user'],self::GRANT,true);self::check(is_array($grant));if($mode==='expire-grant')$grant['expiresAt']=time()-1;else $grant['resources']=['stories.press'];self::override($state,$key,self::GRANT,$grant);}
            self::emit(['run'=>$run,'overridden'=>true]);return;
        }
        self::check($mode==='cleanup');self::restore($state,$key);$docs=self::documents($state);$receipts=self::receipts($state);wp_set_current_user(0);
        self::check(count($receipts)===count($docs['posts']));
        foreach($receipts as$row){$receipt=maybe_unserialize($row['option_value']);self::check(is_array($receipt) && isset($receipt['id']) && isset($docs['posts'][$receipt['id']])
            && $receipt['actor']===$state['user'] && $receipt['run']===$state['run'] && $receipt['publicId']===$docs['posts'][$receipt['id']]['publicId']
            && $row['option_name']==='weact_nextcms_create_'.$state['user'].'_'.str_replace('-','',$receipt['mutationId']));}
        foreach($docs['posts']as$doc){$projection=$doc['projection'];foreach(['animal_content','content_media','external_links','source_records']as$table)self::check(!$wpdb->get_var($wpdb->prepare("SELECT content_id FROM {$wpdb->prefix}weact_$table WHERE content_id=%d LIMIT 1",$projection['id'])) && $wpdb->last_error==='');
            self::check((bool)wp_delete_post($doc['id'],true) && !get_post($doc['id']));self::check($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$projection['id'],'public_id'=>$doc['publicId'],'author_ref'=>'wp:'.$state['user'],'slug'=>$projection['slug']])===1);}
        foreach($receipts as$row){self::check($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND BINARY option_name=%s AND BINARY option_value=%s",$row['option_id'],$row['option_name'],$row['option_value']))===1);wp_cache_delete($row['option_name'],'options');}
        require_once ABSPATH.'wp-admin/includes/user.php';foreach(['user','control']as$actor)if($state[$actor]){self::check(!$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_author=%d LIMIT 1",$state[$actor])) && !$wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s LIMIT 1",'wp:'.$state[$actor])) && $wpdb->last_error==='');self::check((bool)wp_delete_user($state[$actor]) && !get_userdata($state[$actor]));}
        self::check(self::receipts($state)===[]);self::sync($state);self::check(delete_option($key) && get_option($key,null)===null);self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);
    }
}
try{NextCmsCreateFixture::run();}catch(Throwable $e){throw new RuntimeException('Next CMS creation fixture refused; preserve owned state');}
