<?php
declare(strict_types=1);

/** CP60 fixtures. Every object removed below must belong to a new, actor-owned pending upload. */
final class NextCmsUploadFixture
{
    private const MARKER='_weact_next_cms_upload_fixture';
    private const PENDING='_weact_next_cms_pending_media';
    private const VARIANTS=['card_320','card_640','detail_960','detail_1600'];
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned upload fixture refused');}
    private static function emit(array $data): void {echo 'WEACT_NEXT_CMS_UPLOAD_JSON='.json_encode($data,JSON_THROW_ON_ERROR)."\n";}
    private static function persist(string $key,array $state): void {
        // A tested transaction may have rolled back an option while its WP cache kept the attempted value.
        foreach([$key,'alloptions','notoptions']as$cacheKey)wp_cache_delete($cacheKey,'options');
        update_option($key,$state,false);self::check(get_option($key)===$state);
    }
    private static function ownerFingerprint(array $state): array
    {
        global $wpdb;$id=$state['post'];clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);
        self::check($post instanceof WP_Post);$wpdb->last_error='';
        $row=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID=%d",$id),ARRAY_A);
        $revisions=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE post_type='revision' AND post_parent=%d ORDER BY ID",$id),ARRAY_A);
        $projection=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s ORDER BY id",$state['publicId']),ARRAY_A);
        self::check($wpdb->last_error==='');
        return ['version'=>\Weact\CmsBridge::version($post),'counter'=>(int)get_post_meta($id,'_weact_next_cms_version',true),
            'bodyHash'=>hash('sha256',$post->post_content),'snapshotHash'=>hash('sha256',serialize([$row,$revisions,$projection]))];
    }
    private static function owner(array $state,string $run,string $tag): void
    {
        global $wpdb;self::check(($state['run']??null)===$run && ($state['tag']??null)===$tag);
        if($state['user']){
            $user=get_userdata($state['user']);self::check($user instanceof WP_User && $user->user_login===$tag
                && $user->roles===['weact_client'] && get_user_meta($user->ID,self::MARKER,true)===$run);
        }
        if(!$state['post'])return;
        $post=get_post($state['post']);self::check($post instanceof WP_Post && $post->post_type==='weact_story'
            && $post->post_status==='draft' && (int)$post->post_author===$state['user'] && $post->post_title===$tag.' draft'
            && get_post_meta($post->ID,self::MARKER,true)===$run && get_post_meta($post->ID,'_weact_next_cms_fixture_run',true)===$run
            && get_post_meta($post->ID,'_weact_public_id',true)===$state['publicId']);
        $wpdb->last_error='';$ids=$wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$state['publicId']));
        self::check($wpdb->last_error==='' && count($ids)===1 && (int)$ids[0]===$post->ID);
    }
    private static function manifest(array $manifest): array
    {
        $uuid=$manifest['uuid']??null;
        self::check(is_string($uuid) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$uuid)
            && ($manifest['version']??null)===1);
        $original=$manifest['original']??null;$extension=['image/png'=>'png','image/jpeg'=>'jpg','image/webp'=>'webp'][$original['mime']??'']??null;
        self::check(is_array($original) && $extension!==null && ($original['key']??null)==="cms/originals/$uuid/v1/source.$extension"
            && is_string($original['sha256']??null) && (bool)preg_match('/^[a-f0-9]{64}$/D',$original['sha256'])
            && is_int($original['bytes']??null) && $original['bytes']>=12 && $original['bytes']<=\Weact\ImageProcessor::LIMIT);
        $paths=['originals'=>[$original['key']],'derivatives'=>[]];
        self::check(is_array($manifest['variants']??null) && count($manifest['variants'])===4);
        foreach(self::VARIANTS as$name){$variant=$manifest['variants'][$name]??null;
            self::check(is_array($variant) && ($variant['key']??null)==="cms/derivatives/$uuid/v1/".\Weact\ImageProcessor::VERSION."/$name.webp"
                && ($variant['mime']??null)==='image/webp' && is_string($variant['sha256']??null) && (bool)preg_match('/^[a-f0-9]{64}$/D',$variant['sha256'])
                && is_int($variant['bytes']??null) && $variant['bytes']>=12 && $variant['bytes']<=\Weact\ImageProcessor::LIMIT
                && is_int($variant['width']??null) && $variant['width']>=1 && $variant['width']<=1600
                && is_int($variant['height']??null) && $variant['height']>=1 && $variant['height']<=16384);
            $paths['derivatives'][]=$variant['key'];
        }return $paths;
    }
    private static function records(array &$state,string $key): array
    {
        if(!$state['user'] || !$state['post']){self::check($state['records']===[]);return [];}
        global $wpdb;$wpdb->last_error='';
        $ids=$wpdb->get_col($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_type='attachment' AND post_author=%d AND post_parent=%d ORDER BY ID",$state['user'],$state['post']));
        self::check($wpdb->last_error==='' && count($ids)<=10);$records=[];
        foreach($ids as$id){$id=(int)$id;clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);
            $pending=get_post_meta($id,self::PENDING,true);$manifest=get_post_meta($id,\Weact\CmsMedia::META,true);
            self::check($post instanceof WP_Post && $post->post_title==='Next CMS 사진' && $post->post_status==='inherit'
                && is_array($pending) && count($pending)===9 && ($pending['version']??null)===1 && ($pending['owner']??null)===$state['post']
                && ($pending['resource']??null)==='stories.rescue' && ($pending['actor']??null)===$state['user'] && ($pending['fixtureRun']??null)===$state['run']
                && is_int($pending['expiresAt']??null) && ($pending['state']??null)==='pending'
                && is_string($pending['mutationId']??null) && (bool)preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$pending['mutationId'])
                && is_string($pending['requestHash']??null) && (bool)preg_match('/^[a-f0-9]{64}$/D',$pending['requestHash']) && is_array($manifest));
            $paths=self::manifest($manifest);
            self::check($post->post_name==='next-cms-upload-'.$manifest['uuid']
                && get_post_meta($id,'_wp_attached_file',true)==='weact-cms-private/'.$manifest['uuid'].'/v1/detail_1600.webp');
            // Refuse reuse of any existing object's manifest/UUID, even if the actor owns a new attachment row.
            $needle='%'.$wpdb->esc_like('s:4:"uuid";s:36:"'.$manifest['uuid'].'";').'%';
            $duplicates=$wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value LIKE %s",\Weact\CmsMedia::META,$needle));
            self::check($wpdb->last_error==='' && count($duplicates)===1 && (int)$duplicates[0]===$id);
            $record=['manifest'=>$manifest,'pending'=>$pending,'paths'=>$paths];
            if(isset($state['records'][$id]))self::check($state['records'][$id]===$record);
            else{$state['records'][$id]=$record;self::persist($key,$state);}
            $records[$id]=$record;
        }
        self::check(count($state['records'])===count($records));return $records;
    }
    private static function inventory($store,array $record): array
    {
        $all=[];
        foreach($record['paths']as$kind=>$expected){
            $listing=$store->inventory($kind,'cms/'.$kind.'/'.$record['manifest']['uuid'].'/',10);
            self::check($listing['truncated']===false);$keys=array_column($listing['items'],'key');sort($keys);sort($expected);
            self::check($keys===$expected);$all[$kind]=$listing['items'];
        }return $all;
    }
    private static function restore(array &$state,string $key): void
    {
        wp_set_current_user(0);$overrides=$state['overrides'];
        foreach($overrides as$type=>$value){
            if($type==='policy')update_user_meta($state['user'],'_weact_client_permissions',wp_slash($value));
            elseif($type==='tokens')update_user_meta($state['user'],'session_tokens',wp_slash($value));
            elseif($type==='disabled'){if($value==='')delete_user_meta($state['user'],'_weact_client_disabled');else update_user_meta($state['user'],'_weact_client_disabled',$value);}
            elseif($type==='pending'){foreach($value as$id=>$pending){update_post_meta((int)$id,self::PENDING,wp_slash($pending));$state['records'][$id]['pending']=$pending;}}
            elseif($type==='fence'){foreach($value as$id=>$fence){if($fence==='')delete_post_meta((int)$id,'_weact_cms_media_fenced');else update_post_meta((int)$id,'_weact_cms_media_fenced',$fence);}}
            else self::check(false);
        }
        $state['overrides']=[];self::persist($key,$state);clean_user_cache($state['user']);wp_cache_delete($state['user'],'user_meta');
    }
    private static function sync(array $state): void
    {
        global $wpdb;$now=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);
        if($now===$state['sync'])return;self::check(!$now || !maybe_unserialize($now['option_value']));
        if($now)self::check($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND option_name=%s AND BINARY option_value=%s AND BINARY autoload=%s",$now['option_id'],'weact_cms_sync_error',$now['option_value'],$now['autoload']))===1);
        if($state['sync'])self::check($wpdb->insert($wpdb->options,$state['sync'])===1);
        foreach(['alloptions','notoptions','weact_cms_sync_error']as$key)wp_cache_delete($key,'options');
        self::check($wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A)===$state['sync']);
    }
    public static function run(): void
    {
        global $wpdb;
        self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_UPLOAD_TEST_ALLOW')==='1'
            && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_'
            && getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture');
        $run=getenv('WEACT_NEXT_CMS_UPLOAD_RUN');self::check(is_string($run) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run));
        $tag='nextcms_upload_'.str_replace('-','',$run);$key='weact_'.$tag;$mode=getenv('WEACT_NEXT_CMS_UPLOAD_MODE');
        if($mode==='create'){
            self::check(get_option($key,null)===null && !get_user_by('login',$tag));$sync=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);
            self::check(!$sync || !maybe_unserialize($sync['option_value']));
            $state=['run'=>$run,'tag'=>$tag,'user'=>0,'post'=>0,'publicId'=>'','records'=>[],'failures'=>[],'overrides'=>[],'fingerprint'=>[],'sync'=>$sync];self::persist($key,$state);
            $user=wp_insert_user(['user_login'=>$tag,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$tag.'@example.invalid','display_name'=>'Next 업로드 검증 운영자','role'=>'weact_client']);
            self::check(is_int($user) && $user>0);$state['user']=$user;update_user_meta($user,self::MARKER,$run);
            update_user_meta($user,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>true]]]);self::persist($key,$state);
            $post=wp_insert_post(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$user,'post_title'=>$tag.' draft','post_content'=>'<p>업로드 이후에도 보존할 원문입니다.</p>'],true);
            self::check(is_int($post) && $post>0);$state['post']=$post;
            update_post_meta($post,self::MARKER,$run);update_post_meta($post,'_weact_next_cms_fixture_run',$run);update_post_meta($post,'_weact_board_tab','rescue');
            $state['publicId']=get_post_meta($post,'_weact_public_id',true);self::check(is_string($state['publicId']) && (bool)preg_match('/^[a-f0-9-]{36}$/D',$state['publicId']));
            $state['fingerprint']=self::ownerFingerprint($state);self::persist($key,$state);self::owner($state,$run,$tag);
            $expires=time()+1800;$token=WP_Session_Tokens::get_instance($user)->create($expires);
            self::emit(['run'=>$run,'user'=>$user,'post'=>$post,'title'=>$tag.' draft','publicId'=>$state['publicId'],'version'=>$state['fingerprint']['version'],
                'nativeEditCap'=>user_can($user,'edit_weact_contents'),'nativeUploadCap'=>user_can($user,'upload_files'),
                'cookieName'=>LOGGED_IN_COOKIE,'cookieValue'=>wp_generate_auth_cookie($user,$expires,'logged_in',$token)]);return;
        }
        $state=get_option($key,null);
        if($state===null && $mode==='cleanup'){self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);return;}
        self::check(is_array($state));self::owner($state,$run,$tag);
        if($mode==='restore'){self::restore($state,$key);self::emit(['run'=>$run,'restored'=>true]);return;}
        if($mode==='cleanup')self::restore($state,$key);
        $records=self::records($state,$key);
        self::check(!$state['post'] || self::ownerFingerprint($state)===$state['fingerprint']);
        if($mode==='inspect'){
            $store=new \Weact\Storage();$inventories=[];foreach($records as$id=>$record)$inventories[$id]=self::inventory($store,$record);
            $receipts=get_post_meta($state['post'],'_weact_next_cms_upload_receipts',true);
            self::emit(['run'=>$run,'ownerUnchanged'=>true,'count'=>count($records),'attachments'=>array_map('intval',array_keys($records)),
                'inventoryHash'=>hash('sha256',serialize($inventories)),'objects'=>count($records)*5,'receipts'=>is_array($receipts)?count($receipts):0]);return;
        }
        if(in_array($mode,['expire','fence','revoke-edit','disable','revoke-token'],true)){
            self::check($state['overrides']===[]);
            if($mode==='revoke-edit'){$state['overrides']['policy']=get_user_meta($state['user'],'_weact_client_permissions',true);self::persist($key,$state);update_user_meta($state['user'],'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>false]]]);}
            elseif($mode==='disable'){$state['overrides']['disabled']=get_user_meta($state['user'],'_weact_client_disabled',true);self::persist($key,$state);update_user_meta($state['user'],'_weact_client_disabled','1');}
            elseif($mode==='revoke-token'){$state['overrides']['tokens']=get_user_meta($state['user'],'session_tokens',true);self::persist($key,$state);delete_user_meta($state['user'],'session_tokens');}
            else{self::check(count($records)>=1);foreach($records as$id=>$record){
                if($mode==='expire'){$state['overrides']['pending'][$id]=$record['pending'];self::persist($key,$state);$pending=$record['pending'];$pending['expiresAt']=1;update_post_meta($id,self::PENDING,wp_slash($pending));$state['records'][$id]['pending']=$pending;}
                else{$state['overrides']['fence'][$id]=get_post_meta($id,'_weact_cms_media_fenced',true);self::persist($key,$state);update_post_meta($id,'_weact_cms_media_fenced','1');}
            }}self::persist($key,$state);self::emit(['run'=>$run,'changed'=>true]);return;
        }
        if($mode==='original-private'){
            self::check(count($records)>=1);$record=reset($records);new \Weact\Storage();
            $base=rtrim(getenv('WEACT_S3_ENDPOINT'),'/');$bucket=getenv('WEACT_S3_BUCKET_ORIGINALS');$prefix=getenv('WEACT_S3_KEY_PREFIX');
            $path='/'.$bucket.'/'.implode('/',array_map('rawurlencode',explode('/',$prefix.$record['manifest']['original']['key'])));
            $response=wp_remote_get($base.$path,['timeout'=>15,'redirection'=>0,'limit_response_size'=>2048,'decompress'=>false]);
            self::check(!is_wp_error($response));$status=wp_remote_retrieve_response_code($response);
            self::emit(['run'=>$run,'private'=>in_array($status,[403,404],true),'status'=>$status]);return;
        }
        if($mode==='replay-counter'){
            self::check(count($records)===1 && class_exists(\Weact\CmsUpload::class));$record=reset($records);
            $raw=getenv('WEACT_NEXT_CMS_UPLOAD_PNG');self::check(is_string($raw) && strlen($raw)<4096);$bytes=base64_decode($raw,true);
            self::check(is_string($bytes) && hash('sha256',$bytes)===$record['manifest']['original']['sha256']);
            $expires=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expires);
            $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expires,'logged_in',$token);wp_set_current_user($state['user']);$puts=0;
            $proxy=new class(new \Weact\Storage(),static function()use(&$puts){$puts++;}){
                public function __construct(private \Weact\Storage $store,private $onPut){}
                public function put(string $kind,string $key,string $bytes,string $mime): void {($this->onPut)();$this->store->put($kind,$key,$bytes,$mime);}
                public function get(string $kind,string $key): string {return $this->store->get($kind,$key);}
                public function delete(string $kind,string $key): void {$this->store->delete($kind,$key);}
                public function inventory(string $kind,string $prefix='',int $limit=100,?string $continuation=null): array {return $this->store->inventory($kind,$prefix,$limit,$continuation);}
            };
            $result=(new \Weact\CmsUpload(static fn()=>$proxy))->create(['resource'=>'stories.rescue','id'=>(string)$state['post'],'version'=>$state['fingerprint']['version'],'mutationId'=>$record['pending']['mutationId']],$record['manifest']['original']['mime'],$bytes);
            if($result instanceof WP_REST_Response)$result=$result->get_data();
            self::emit(['run'=>$run,'status'=>is_wp_error($result)?($result->get_error_data()['status']??null):200,'puts'=>$puts,
                'sameAttachment'=>!is_wp_error($result) && ($result['asset']['id']??null)===(int)array_key_first($records)]);return;
        }
        if(in_array($mode,['upload-failure','revoke-during-upload'],true)){
            self::check($state['overrides']===[] && class_exists(\Weact\CmsUpload::class));
            $raw=getenv('WEACT_NEXT_CMS_UPLOAD_PNG');self::check(is_string($raw) && strlen($raw)<4096);$bytes=base64_decode($raw,true);self::check(is_string($bytes));
            $oldIds=array_keys($records);$oldReceipts=get_post_meta($state['post'],'_weact_next_cms_upload_receipts',true);
            $expiry=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expiry);
            $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expiry,'logged_in',$token);wp_set_current_user($state['user']);
            $store=new \Weact\Storage();$puts=0;$uuid=null;
            $before=function(string $kind,string $path)use(&$state,$key,$store,&$uuid):void{
                if($uuid!==null)return;
                self::check($kind==='originals' && (bool)preg_match('~^cms/originals/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})/v1/source\.png$~D',$path,$matches));
                $uuid=$matches[1];self::check(!isset($state['failures'][$uuid]));
                foreach($state['records']as$record)self::check($record['manifest']['uuid']!==$uuid);
                global $wpdb;$wpdb->last_error='';$needle='%'.$wpdb->esc_like('s:4:"uuid";s:36:"'.$uuid.'";').'%';
                self::check(!$wpdb->get_var($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value LIKE %s LIMIT 1",\Weact\CmsMedia::META,$needle)) && $wpdb->last_error==='');
                foreach(['originals','derivatives']as$bucket){$listing=$store->inventory($bucket,'cms/'.$bucket.'/'.$uuid.'/',10);self::check($listing['items']===[] && !$listing['truncated']);}
                $paths=['originals'=>[$path],'derivatives'=>[]];foreach(self::VARIANTS as$variant)$paths['derivatives'][]='cms/derivatives/'.$uuid.'/v1/'.\Weact\ImageProcessor::VERSION.'/'.$variant.'.webp';
                // Journal empty new namespaces before the first real PUT, never an existing manifest.
                $state['failures'][$uuid]=['paths'=>$paths];self::persist($key,$state);
            };
            $after=function()use(&$puts,&$state,$key,$mode):void{
                $puts++;
                if($mode==='upload-failure' && $puts===2)throw new RuntimeException('Owned storage failure');
                if($mode==='revoke-during-upload' && $puts===1){
                    $state['overrides']['policy']=get_user_meta($state['user'],'_weact_client_permissions',true);self::persist($key,$state);
                    // Commit only this actor's policy on an independent connection while the owner's row is locked.
                    global $wpdb;$wpdb->last_error='';
                    $rows=$wpdb->get_results($wpdb->prepare("SELECT umeta_id,meta_value FROM {$wpdb->usermeta} WHERE user_id=%d AND BINARY meta_key=%s",$state['user'],'_weact_client_permissions'),ARRAY_A);
                    self::check($wpdb->last_error==='' && count($rows)===1 && maybe_unserialize($rows[0]['meta_value'])===$state['overrides']['policy']);
                    $connection=new wpdb(DB_USER,DB_PASSWORD,DB_NAME,DB_HOST);$connection->suppress_errors(true);$connection->show_errors(false);
                    try{
                        $connection->set_prefix($wpdb->prefix);$connection->set_charset($connection->dbh,$wpdb->charset,$wpdb->collate);
                        $policy=['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>false]]];
                        self::check($connection->query($connection->prepare("UPDATE {$connection->usermeta} SET meta_value=%s WHERE umeta_id=%d AND user_id=%d AND BINARY meta_key=%s AND BINARY meta_value=%s",
                            maybe_serialize($policy),$rows[0]['umeta_id'],$state['user'],'_weact_client_permissions',$rows[0]['meta_value']))===1 && $connection->last_error==='');
                    }finally{$connection->close();}
                    clean_user_cache($state['user']);wp_cache_delete($state['user'],'user_meta');
                }
            };
            $proxy=new class($store,$before,$after){
                public function __construct(private \Weact\Storage $store,private $before,private $after){}
                public function put(string $kind,string $path,string $bytes,string $mime): void {($this->before)($kind,$path);$this->store->put($kind,$path,$bytes,$mime);($this->after)();}
                public function get(string $kind,string $path): string {return $this->store->get($kind,$path);}
                public function delete(string $kind,string $path): void {$this->store->delete($kind,$path);}
                public function inventory(string $kind,string $prefix='',int $limit=100,?string $continuation=null): array {return $this->store->inventory($kind,$prefix,$limit,$continuation);}
            };
            try{
                $result=(new \Weact\CmsUpload(static fn()=>$proxy))->create(['resource'=>'stories.rescue','id'=>(string)$state['post'],'version'=>$state['fingerprint']['version'],'mutationId'=>wp_generate_uuid4()],'image/png',$bytes);
            }finally{self::restore($state,$key);}
            self::check($uuid!==null && is_wp_error($result));$status=$result->get_error_data()['status']??null;
            foreach(['originals','derivatives']as$kind){$listing=$store->inventory($kind,'cms/'.$kind.'/'.$uuid.'/',10);self::check($listing['items']===[] && !$listing['truncated']);}
            $fresh=self::records($state,$key);self::check(array_keys($fresh)===$oldIds && self::ownerFingerprint($state)===$state['fingerprint']
                && get_post_meta($state['post'],'_weact_next_cms_upload_receipts',true)===$oldReceipts);
            self::emit(['run'=>$run,'status'=>$status,'puts'=>$puts,'objects'=>0,'crossConnection'=>$mode==='revoke-during-upload','ownerUnchanged'=>true,'attachmentsUnchanged'=>true]);return;
        }
        self::check($mode==='cleanup');$projection=null;
        if($state['post']){
            $rows=$wpdb->get_results($wpdb->prepare("SELECT id,public_id,author_ref,slug FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 2",$state['publicId']),ARRAY_A);
            self::check($wpdb->last_error==='' && count($rows)<=1);$projection=$rows[0]??null;
            if($projection){self::check($projection['author_ref']==='wp:'.$state['user'] && $projection['slug']==='cms-'.$state['publicId']);
                foreach(['animal_content','content_media','external_links','source_records']as$table)self::check(!$wpdb->get_var($wpdb->prepare("SELECT content_id FROM {$wpdb->prefix}weact_$table WHERE content_id=%d LIMIT 1",$projection['id'])) && $wpdb->last_error==='');
            }
        }
        if($state['user']){
            foreach($wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->posts} WHERE post_author=%d",$state['user']),ARRAY_A)as$row){
                $id=(int)$row['ID'];self::check($id===$state['post'] || isset($records[$id]) || ($row['post_type']==='revision' && (int)$row['post_parent']===$state['post']));
            }self::check($wpdb->last_error==='');
        }
        $store=new \Weact\Storage();foreach($records as$record)self::inventory($store,$record); // Validate every namespace before any destructive call.
        $failed=[];foreach($state['failures']as$uuid=>$record){
            self::check(is_string($uuid) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$uuid));
            $expected=['originals'=>['cms/originals/'.$uuid.'/v1/source.png'],'derivatives'=>[]];
            foreach(self::VARIANTS as$variant)$expected['derivatives'][]='cms/derivatives/'.$uuid.'/v1/'.\Weact\ImageProcessor::VERSION.'/'.$variant.'.webp';
            self::check($record===['paths'=>$expected]);
            foreach($record['paths']as$kind=>$allowed){
            $listing=$store->inventory($kind,'cms/'.$kind.'/'.$uuid.'/',10);self::check(!$listing['truncated']);
            $actual=array_column($listing['items'],'key');self::check(array_diff($actual,$allowed)===[]);$failed[$uuid][$kind]=$actual;
        }}
        wp_set_current_user(0);
        foreach($failed as$uuid=>$buckets)foreach($buckets as$kind=>$paths){foreach($paths as$path)$store->delete($kind,$path);
            $listing=$store->inventory($kind,'cms/'.$kind.'/'.$uuid.'/',10);self::check($listing['items']===[] && !$listing['truncated']);}
        foreach($records as$id=>$record){foreach($record['paths']as$kind=>$paths)foreach($paths as$path)$store->delete($kind,$path);
            foreach(['originals','derivatives']as$kind){$listing=$store->inventory($kind,'cms/'.$kind.'/'.$record['manifest']['uuid'].'/',10);self::check($listing['items']===[] && $listing['truncated']===false);}
            self::check((bool)wp_delete_attachment($id,true) && !get_post($id));
        }
        if($state['post'])self::check((bool)wp_delete_post($state['post'],true) && !get_post($state['post']));
        if($projection)self::check($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$projection['id'],'public_id'=>$state['publicId'],'author_ref'=>'wp:'.$state['user'],'slug'=>$projection['slug']])===1);
        if($state['user']){require_once ABSPATH.'wp-admin/includes/user.php';self::check((bool)wp_delete_user($state['user']) && !get_userdata($state['user']));}
        self::sync($state);
        if($state['user'])self::check(!$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_author=%d LIMIT 1",$state['user'])) && $wpdb->last_error==='');
        if($state['publicId']!=='')self::check(!$wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 1",$state['publicId'])) && $wpdb->last_error==='');
        self::check(delete_option($key) && get_option($key,null)===null);
        self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);
    }
}
try{NextCmsUploadFixture::run();}catch(Throwable $e){throw new RuntimeException('Next CMS upload fixture operation refused; preserve owned state');}
