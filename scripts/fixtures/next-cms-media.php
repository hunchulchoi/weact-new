<?php
declare(strict_types=1);

/** CP58/59: owned native fixtures, existing S3 derivatives are GET-only and retained. */
final class NextCmsMediaFixture
{
    private const MARKER='_weact_next_cms_media_fixture';
    private static function check(bool $value): void {if(!$value)throw new RuntimeException('Owned media fixture refused');}
    private static function emit(array $value): void {echo 'WEACT_NEXT_CMS_MEDIA_JSON='.json_encode($value,JSON_THROW_ON_ERROR)."\n";}
    private static function sourceHash(int $id): string
    {
        global $wpdb;
        $wpdb->last_error='';
        $post=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID=%d",$id),ARRAY_A);
        $meta=$wpdb->get_results($wpdb->prepare("SELECT meta_id,meta_key,meta_value FROM {$wpdb->postmeta} WHERE post_id=%d ORDER BY meta_id",$id),ARRAY_A);
        self::check($post!==null && $wpdb->last_error==='');
        return hash('sha256',serialize([$post,$meta]));
    }
    private static function preservationHash(array $state): string
    {
        global $wpdb;$wpdb->last_error='';
        $revisions=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE post_type='revision' AND post_parent=%d ORDER BY ID",$state['post']),ARRAY_A);
        $projection=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s ORDER BY id",$state['publicId']),ARRAY_A);
        self::check($wpdb->last_error==='');
        return hash('sha256',serialize([self::sourceHash($state['post']),$revisions,$projection]));
    }
    private static function saveState(string $key,array $state): void
    {
        update_option($key,$state,false);self::check(get_option($key)===$state);
    }
    private static function callbacks(bool $remove): array
    {
        global $wp_filter;$found=[];
        foreach(($wp_filter['add_attachment']->callbacks??[])as$priority=>$callbacks)foreach($callbacks as$entry){
            $callback=$entry['function'];
            if(is_array($callback) && ($callback[0]??null) instanceof \Weact\CmsMedia && ($callback[1]??null)==='offload'){
                $found[]=[$callback,(int)$priority,(int)$entry['accepted_args']];
                if($remove)self::check(remove_action('add_attachment',$callback,(int)$priority));
            }
        }
        return $found;
    }
    private static function query(array $state,int $attachment): array
    {
        $manifest=$state['manifest'];$variant='detail_960';
        return ['resource'=>'stories.rescue','id'=>(string)$state['post'], 'attachment'=>(string)$attachment,
            'uuid'=>$manifest['uuid'],'version'=>(string)$manifest['version'],
            'sha'=>$manifest['variants'][$variant]['sha256'],'variant'=>$variant];
    }
    private static function owned(array $state,string $run,string $tag): void
    {
        global $wpdb;
        self::check(($state['run']??null)===$run && ($state['tag']??null)===$tag);
        if($state['user']){
            $user=get_userdata($state['user']);
            self::check($user instanceof WP_User && $user->user_login===$tag && $user->roles===['weact_client']
                && get_user_meta($user->ID,self::MARKER,true)===$run);
        }
        if($state['post']){
            $post=get_post($state['post']);
            self::check($post instanceof WP_Post && $post->post_type==='weact_story' && (int)$post->post_author===$state['user']
                && $post->post_title===$tag.' draft' && $post->post_status==='draft'
                && get_post_meta($post->ID,self::MARKER,true)===$run
                && get_post_meta($post->ID,'_weact_next_cms_fixture_run',true)===$run
                && get_post_meta($post->ID,'_weact_public_id',true)===$state['publicId']);
            $identities=$wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$state['publicId']));
            self::check($wpdb->last_error==='' && count($identities)===1 && (int)$identities[0]===$post->ID);
        }
        foreach($state['attachments']as$kind=>$id){
            $post=get_post($id);
            self::check($post instanceof WP_Post && $post->post_type==='attachment' && (int)$post->post_author===$state['user']
                && (int)$post->post_parent===$state['post'] && $post->post_title===$tag.' '.$kind
                && get_post_meta($id,self::MARKER,true)===$run
                && get_post_meta($id,\Weact\CmsMedia::META,true)===$state['manifest']
                && get_post_meta($id,'_wp_attached_file',true)===$state['privateMarker']);
        }
        self::check(self::sourceHash($state['source'])===$state['sourceHash']);
    }
    private static function restoreSync(array $state): void
    {
        global $wpdb;
        $current=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);
        if($current===$state['sync'])return;
        self::check(!$current || !maybe_unserialize($current['option_value']));
        if($current)self::check($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND option_name=%s AND BINARY option_value=%s AND BINARY autoload=%s",
            $current['option_id'],'weact_cms_sync_error',$current['option_value'],$current['autoload']))===1);
        if($state['sync'])self::check($wpdb->insert($wpdb->options,$state['sync'])===1);
        foreach(['alloptions','notoptions','weact_cms_sync_error']as$key)wp_cache_delete($key,'options');
        self::check($wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A)===$state['sync']);
    }
    public static function run(): void
    {
        global $wpdb;
        self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_MEDIA_TEST_ALLOW')==='1'
            && wp_get_environment_type()==='staging' && getenv('WEACT_DATA_SCOPE')==='weact-new' && $wpdb->prefix==='weactnew_'
            && getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='disabled');
        $run=getenv('WEACT_NEXT_CMS_MEDIA_RUN');
        self::check(is_string($run) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run));
        $tag='nextcms_media_'.str_replace('-','',$run);$key='weact_'.$tag;$mode=getenv('WEACT_NEXT_CMS_MEDIA_MODE');
        if($mode==='create'){
            self::check(get_option($key,null)===null && !get_user_by('login',$tag));
            $sync=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);
            self::check(!$sync || !maybe_unserialize($sync['option_value']));
            $candidates=$wpdb->get_col($wpdb->prepare("SELECT p.ID FROM {$wpdb->posts} p JOIN {$wpdb->postmeta} m ON m.post_id=p.ID WHERE p.post_type='attachment' AND p.post_status<>'trash' AND m.meta_key=%s ORDER BY p.ID DESC LIMIT 40",\Weact\CmsMedia::META));
            $source=0;$manifest=null;$media=new \Weact\CmsMedia();
            foreach($candidates as$candidate){$candidate=(int)$candidate;$m=get_post_meta($candidate,\Weact\CmsMedia::META,true);
                if(get_post_meta($candidate,'_weact_cms_media_fenced',true)!=='' || !is_array($m) || !$media->metadata([],$candidate))continue;
                $source=$candidate;$manifest=$m;break;
            }
            self::check($source>0 && is_array($manifest));
            $v=$manifest['variants']['detail_960'];$store=new \Weact\Storage();$bytes=$store->get('derivatives',$v['key']);
            self::check(hash('sha256',$bytes)===$v['sha256'] && strlen($bytes)===$v['bytes'] && (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes)==='image/webp');
            $state=['run'=>$run,'tag'=>$tag,'user'=>0,'post'=>0,'publicId'=>'','attachments'=>[], 'source'=>$source,
                'sourceHash'=>self::sourceHash($source),'manifest'=>$manifest,'privateMarker'=>'weact-cms-private/'.$manifest['uuid'].'/v'.$manifest['version'].'/detail_1600.webp',
                'bodyHash'=>'','sync'=>$sync];self::saveState($key,$state);
            $user=wp_insert_user(['user_login'=>$tag,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$tag.'@example.invalid','display_name'=>'Next 미디어 검증 운영자','role'=>'weact_client']);
            self::check(is_int($user) && $user>0);$state['user']=$user;
            update_user_meta($user,self::MARKER,$run);
            update_user_meta($user,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>false]]]);
            self::saveState($key,$state);
            $post=wp_insert_post(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$user,'post_title'=>$tag.' draft','post_content'=>'<p>미디어 읽기 전용 검증</p>'],true);
            self::check(is_int($post) && $post>0);$state['post']=$post;
            update_post_meta($post,self::MARKER,$run);update_post_meta($post,'_weact_next_cms_fixture_run',$run);update_post_meta($post,'_weact_board_tab','rescue');
            $state['publicId']=get_post_meta($post,'_weact_public_id',true);self::check(is_string($state['publicId']) && (bool)preg_match('/^[a-f0-9-]{36}$/D',$state['publicId']));
            self::saveState($key,$state);
            $callbacks=self::callbacks(true);self::check(count($callbacks)>0);
            try{foreach(['bound','unbound']as$kind){
                $attachment=wp_insert_attachment(['post_status'=>'inherit','post_parent'=>$post,'post_author'=>$user,'post_title'=>$tag.' '.$kind,
                    'post_excerpt'=>'라이브러리 첨부 검증 캡션','post_mime_type'=>'image/webp'],'',$post,true);
                self::check(is_int($attachment) && $attachment>0);$state['attachments'][$kind]=$attachment;
                update_post_meta($attachment,self::MARKER,$run);update_post_meta($attachment,\Weact\CmsMedia::META,wp_slash($manifest));
                update_post_meta($attachment,'_wp_attached_file',$state['privateMarker']);update_post_meta($attachment,'_wp_attachment_image_alt','읽기 전용 검증 사진');
                wp_update_attachment_metadata($attachment,$media->metadata([],$attachment));self::saveState($key,$state);
            }}finally{foreach($callbacks as[$callback,$priority,$args])add_action('add_attachment',$callback,$priority,$args);}
            $attachment=$state['attachments']['bound'];$url='https://weact-new.devfor.link/wp-json/weact/v1/cms-media/0/'.$attachment.'/'.$manifest['uuid'].'/v'.$manifest['version'].'/'.$v['sha256'].'/detail_960.webp';
            $body='<!-- wp:image {"id":'.$attachment.'} --><figure class="wp-block-image"><img src="'.$url.'" alt="읽기 전용 검증 사진" class="wp-image-'.$attachment.'" width="'.$v['width'].'" height="'.$v['height'].'"/><figcaption>원문에 저장된 검증 캡션</figcaption></figure><!-- /wp:image -->';
            self::check(wp_update_post(wp_slash(['ID'=>$post,'post_content'=>$body]),true)===$post);
            $state['bodyHash']=hash('sha256',get_post($post)->post_content);self::saveState($key,$state);self::owned($state,$run,$tag);
            $expiry=time()+1800;$token=WP_Session_Tokens::get_instance($user)->create($expiry);
            self::emit(['run'=>$run,'user'=>$user,'post'=>$post,'publicId'=>$state['publicId'],'title'=>$tag.' draft','attachments'=>$state['attachments'],
                'source'=>$source,'sourceUnchanged'=>true,'bodyHash'=>$state['bodyHash'],'query'=>self::query($state,$attachment),
                'library'=>['alt'=>'읽기 전용 검증 사진','caption'=>'라이브러리 첨부 검증 캡션',
                    'width'=>$v['width'],'height'=>$v['height'],'thumbnailSha'=>$manifest['variants']['card_320']['sha256']],
                'nativeEditCap'=>user_can($user,'edit_weact_contents'),'cookieName'=>LOGGED_IN_COOKIE,'cookieValue'=>wp_generate_auth_cookie($user,$expiry,'logged_in',$token)]);return;
        }
        $state=get_option($key,null);
        if($mode==='cleanup' && $state===null){self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0]]);return;}
        self::check(is_array($state));self::owned($state,$run,$tag);
        if($mode==='inspect'){
            self::emit(['run'=>$run,'sourceUnchanged'=>true,'bodyUnchanged'=>hash('sha256',get_post($state['post'])->post_content)===$state['bodyHash'],
                'nativeEditCap'=>user_can($state['user'],'edit_weact_contents')]);return;
        }
        $library=is_string($mode) && str_starts_with($mode,'library-');$race=$library?substr($mode,8):$mode;
        if(in_array($race,['policy-race','token-race','fence-race','reference-race'],true)){
            $user=$state['user'];$post=$state['post'];$attachment=$state['attachments']['bound'];
            $oldTokens=get_user_meta($user,'session_tokens',true);$oldPolicy=get_user_meta($user,'_weact_client_permissions',true);$oldBody=get_post($post)->post_content;
            $oldFence=get_post_meta($attachment,'_weact_cms_media_fenced',true);
            $preserved=self::preservationHash($state);
            $expiry=time()+300;$token=WP_Session_Tokens::get_instance($user)->create($expiry);
            $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($user,$expiry,'logged_in',$token);wp_set_current_user($user);$reads=0;
            $afterRead=static function()use($race,$user,$post,$attachment,&$reads){
                $reads++;
                if($race==='policy-race')update_user_meta($user,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>false,'edit'=>false]]]);
                elseif($race==='token-race')delete_user_meta($user,'session_tokens');
                elseif($race==='fence-race')update_post_meta($attachment,'_weact_cms_media_fenced','1');
                else NextCmsMediaFixture::changeReference($post,'<p>이미지 참조를 제거한 소유 테스트 초안</p>');
            };
            $metadataHook=null;
            try{
                if($library){
                    $metadataHook=static function($value,$objectId,$metaKey,$single)use($attachment,$afterRead,&$reads){
                        if((int)$objectId===$attachment && $metaKey==='_wp_attachment_image_alt' && $reads===0)$afterRead();
                        return $value;
                    };
                    add_filter('get_post_metadata',$metadataHook,PHP_INT_MAX,4);
                    $result=(new \Weact\CmsMedia())->libraryForBridge(['resource'=>'stories.rescue','id'=>(string)$post,'page'=>'1','perPage'=>'20']);
                    $status=is_wp_error($result)?($result->get_error_data()['status']??null):200;
                    self::emit(['run'=>$run,'metadataReads'=>$reads,'status'=>$status,'rowsReturned'=>!is_wp_error($result)]);
                }else{
                    $proxy=new class(new \Weact\Storage(),$afterRead){
                        public function __construct(private \Weact\Storage $store,private $afterRead){}
                        public function get(string $kind,string $key): string {$bytes=$this->store->get($kind,$key);($this->afterRead)();return$bytes;}
                    };
                    $result=(new \Weact\CmsMedia(static fn()=>$proxy))->readForBridge(self::query($state,$attachment));
                    $status=is_wp_error($result)?($result->get_error_data()['status']??null):$result->get_status();
                    self::emit(['run'=>$run,'reads'=>$reads,'status'=>$status,'bytesReturned'=>!is_wp_error($result)]);
                }
            }finally{
                if($metadataHook!==null)remove_filter('get_post_metadata',$metadataHook,PHP_INT_MAX);
                wp_set_current_user(0);update_user_meta($user,'session_tokens',wp_slash($oldTokens));update_user_meta($user,'_weact_client_permissions',wp_slash($oldPolicy));
                if($oldFence==='')delete_post_meta($attachment,'_weact_cms_media_fenced');else update_post_meta($attachment,'_weact_cms_media_fenced',$oldFence);
                if(get_post($post)->post_content!==$oldBody)self::changeReference($post,$oldBody);
                clean_user_cache($user);wp_cache_delete($user,'user_meta');self::owned($state,$run,$tag);
                self::check(hash('sha256',get_post($post)->post_content)===$state['bodyHash'] && self::preservationHash($state)===$preserved);
            }return;
        }
        self::check($mode==='cleanup');
        // Every identity/reference fence is inspected before cleanup starts. No source object DELETE/PUT is used.
        $post=$state['post'];$user=$state['user'];$projection=null;
        if($post){
            $rows=$wpdb->get_results($wpdb->prepare("SELECT id,public_id,author_ref,slug FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 2",$state['publicId']),ARRAY_A);
            self::check(count($rows)<=1 && $wpdb->last_error==='');$projection=$rows[0]??null;
            if($projection){self::check($projection['author_ref']==='wp:'.$user && $projection['slug']==='cms-'.$state['publicId']);
                foreach(['animal_content','content_media','external_links','source_records']as$table){
                    self::check(!$wpdb->get_var($wpdb->prepare("SELECT content_id FROM {$wpdb->prefix}weact_$table WHERE content_id=%d LIMIT 1",$projection['id'])) && $wpdb->last_error==='');
                }
            }
        }
        if($user){foreach($wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->posts} WHERE post_author=%d",$user),ARRAY_A)as$row){
            $id=(int)$row['ID'];self::check($id===$post || in_array($id,$state['attachments'],true) || ($row['post_type']==='revision' && (int)$row['post_parent']===$post));
        }self::check($wpdb->last_error==='');}
        wp_set_current_user(0);
        foreach($state['attachments']as$id)self::check((bool)wp_delete_attachment($id,true) && !get_post($id));
        if($post)self::check((bool)wp_delete_post($post,true) && !get_post($post));
        if($projection)self::check($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$projection['id'],'public_id'=>$state['publicId'],'author_ref'=>'wp:'.$user,'slug'=>$projection['slug']])===1);
        if($user){require_once ABSPATH.'wp-admin/includes/user.php';self::check((bool)wp_delete_user($user) && !get_userdata($user));}
        self::restoreSync($state);self::check(self::sourceHash($state['source'])===$state['sourceHash']);
        self::check(!$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_author=%d LIMIT 1",$user)) && $wpdb->last_error==='');
        if($state['publicId']!=='')self::check(!$wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 1",$state['publicId'])) && $wpdb->last_error==='');
        self::check(delete_option($key) && get_option($key,null)===null);
        self::emit(['run'=>$run,'sourceUnchanged'=>true,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0]]);
    }
    public static function changeReference(int $post,string $body): void
    {
        global $wpdb;
        $run=getenv('WEACT_NEXT_CMS_MEDIA_RUN');$tag='nextcms_media_'.str_replace('-','',$run);
        $state=get_option('weact_'.$tag,null);self::check(is_array($state) && $state['post']===$post);
        self::owned($state,$run,$tag);
        $fixed='<p>이미지 참조를 제거한 소유 테스트 초안</p>';
        $old=get_post($post)->post_content;
        self::check(($body===$fixed && hash('sha256',$old)===$state['bodyHash']) || ($old===$fixed && hash('sha256',$body)===$state['bodyHash']));
        $wpdb->last_error='';
        self::check($wpdb->query($wpdb->prepare("UPDATE {$wpdb->posts} p SET post_content=%s WHERE ID=%d AND post_author=%d AND post_type='weact_story' AND post_status='draft' AND BINARY post_content=%s AND EXISTS (SELECT 1 FROM {$wpdb->postmeta} m WHERE m.post_id=p.ID AND m.meta_key=%s AND BINARY m.meta_value=%s) AND EXISTS (SELECT 1 FROM {$wpdb->postmeta} m WHERE m.post_id=p.ID AND m.meta_key='_weact_public_id' AND BINARY m.meta_value=%s)",
            $body,$post,$state['user'],$old,self::MARKER,$run,$state['publicId']))===1 && $wpdb->last_error==='');
        clean_post_cache($post);wp_cache_delete($post,'post_meta');self::check(get_post($post)->post_content===$body);
    }
}
try{NextCmsMediaFixture::run();}catch(Throwable $e){throw new RuntimeException('Next CMS media fixture operation refused; preserve owned state');}
