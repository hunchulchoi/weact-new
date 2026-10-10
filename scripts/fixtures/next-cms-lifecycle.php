<?php
declare(strict_types=1);

/** CP65: exact test accounts, generated posts and one new uploaded image namespace only. */
final class NextCmsLifecycleFixture
{
    private const MARKER='_weact_next_cms_lifecycle_fixture';
    private const VARIANTS=['card_320','card_640','detail_960','detail_1600'];
    private const PENDING='_weact_next_cms_pending_media';
    private const LIFE='_weact_next_cms_fixture_lifecycle_grant';
    private const GRANT='_weact_next_cms_fixture_create_grant';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned lifecycle fixture refused');}
    private static function emit(array $data): void {echo 'WEACT_NEXT_CMS_LIFECYCLE_JSON='.json_encode($data,JSON_THROW_ON_ERROR)."\n";}
    private static function persist(string $key,array $state): void {
        foreach([$key,'alloptions','notoptions']as$name)wp_cache_delete($name,'options');
        update_option($key,$state,false);self::check(get_option($key)===$state);
    }
    private static function policy(): array {return ['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>true,'edit'=>true,'publish'=>true]]];}
    private static function owners(array $state): void {
        foreach(['user','control']as$actor){if(!$state[$actor])continue;$user=get_userdata($state[$actor]);
            self::check($user instanceof WP_User && $user->user_login===$state['tag'].($actor==='control'?'_control':'')
                && $user->roles===['weact_client'] && get_user_meta($user->ID,self::MARKER,true)===$state['run']);}
    }
    private static function restore(array &$state,string $key): void {
        wp_set_current_user(0);
        foreach($state['overrides']as$meta=>$entry){self::check(in_array($meta,['session_tokens','_weact_client_permissions',self::GRANT,self::LIFE,'_weact_client_disabled'],true));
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
    private static function inventory($store,array $record): array
    {
        $all=[];
        foreach($record['paths']as$kind=>$expected){
            $listing=$store->inventory($kind,'cms/'.$kind.'/'.$record['manifest']['uuid'].'/',10);
            self::check($listing['truncated']===false);$keys=array_column($listing['items'],'key');sort($keys);sort($expected);
            self::check($keys===$expected);$all[$kind]=$listing['items'];
        }return $all;
    }
    private static function media(array &$state,string $key,int $owner): array {
        global $wpdb;$ids=$wpdb->get_col($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_type='attachment' AND post_author=%d ORDER BY ID",$state['user']));self::check($wpdb->last_error==='' && count($ids)<=1);$records=[];
        foreach($ids as$id){$id=(int)$id;clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);$pending=get_post_meta($id,self::PENDING,true);$manifest=get_post_meta($id,\Weact\CmsMedia::META,true);
            self::check($post instanceof WP_Post && $post->post_title==='Next CMS 사진' && $post->post_status==='inherit' && (int)$post->post_parent===$owner
                && is_array($pending) && count($pending)===9 && $pending['version']===1 && $pending['owner']===$owner && $pending['resource']==='stories.rescue'
                && $pending['actor']===$state['user'] && $pending['fixtureRun']===$state['run'] && in_array($pending['state'],['pending','saved'],true)
                && is_int($pending['expiresAt']) && is_string($pending['mutationId']) && (bool)preg_match('/^[a-f0-9-]{36}$/D',$pending['mutationId'])
                && is_string($pending['requestHash']) && (bool)preg_match('/^[a-f0-9]{64}$/D',$pending['requestHash']) && is_array($manifest));
            $paths=self::manifest($manifest);self::check($post->post_name==='next-cms-upload-'.$manifest['uuid'] && get_post_meta($id,'_wp_attached_file',true)==='weact-cms-private/'.$manifest['uuid'].'/v1/detail_1600.webp');
            $needle='%'.$wpdb->esc_like('s:4:"uuid";s:36:"'.$manifest['uuid'].'";').'%';$duplicates=$wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value LIKE %s",\Weact\CmsMedia::META,$needle));self::check($wpdb->last_error==='' && count($duplicates)===1 && (int)$duplicates[0]===$id);
            $record=['manifest'=>$manifest,'pending'=>$pending,'paths'=>$paths];if(isset($state['records'][$id])){self::check($state['records'][$id]['manifest']===$manifest && $state['records'][$id]['paths']===$paths);$old=$state['records'][$id]['pending'];$old['state']=$pending['state'];self::check($old===$pending);}else self::check(count($state['records'])===0);
            $state['records'][$id]=$record;self::persist($key,$state);$records[$id]=$record;
        }self::check(count($records)===count($state['records']));return$records;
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
        $attachments=[];
        foreach($rows as$row){$id=(int)$row['ID'];if($row['post_type']==='revision'){$revisions[]=$row;continue;}if($row['post_type']==='attachment'){$attachment=get_post($id);self::check($attachment instanceof WP_Post && (int)$attachment->post_author===$state['user']);$attachments[]=$row;continue;}
            $post=get_post($id);self::check($post instanceof WP_Post && $post->post_type==='weact_story' && in_array($post->post_status,['draft','publish'],true)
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
            $lifecycleRows=[];
            foreach($nativeRevisions as$revision){self::check((string)get_post_meta($revision->ID,'_weact_next_cms_revision_featured',true)==='0');$life=get_post_meta($revision->ID,'_weact_next_cms_revision_lifecycle',true);
                self::check(is_array($life) && array_keys($life)===['version','status','date','dateGmt'] && $life['version']===1 && in_array($life['status'],['draft','publish'],true)
                    && is_string($life['date']) && (bool)preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/D',$life['date'])
                    && is_string($life['dateGmt']) && (bool)preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/D',$life['dateGmt']));$lifecycleRows[]=$life;}
            self::check(in_array(['version'=>1,'status'=>$post->post_status,'date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt],$lifecycleRows,true));
            if($state['initial'])self::check(in_array($state['initial'],$lifecycleRows,true));
            self::check((int)get_post_meta($id,'_weact_next_cms_version',true)>=1 && (int)get_post_meta($id,'_thumbnail_id',true)===0);
            $ids=$wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$publicId));self::check($wpdb->last_error==='' && count($ids)===1 && (int)$ids[0]===$id);
            $projection=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$publicId),ARRAY_A);
            self::check($wpdb->last_error==='' && $projection && $projection['author_ref']==='wp:'.$state['user'] && $projection['slug']==='cms-'.$publicId
                && $projection['title']===$post->post_title && $projection['body_html']===$post->post_content
                && $projection['publication_status']===($post->post_status==='publish'?'published':'draft')
                && in_array($projection['source_published_at'],[$post->post_date_gmt,$post->post_date_gmt.'.000000'],true));
            $posts[$id]=['id'=>$id,'publicId'=>$publicId,'title'=>$post->post_title,'bodyHash'=>hash('sha256',$post->post_content),'html'=>$post->post_content,
                'status'=>$post->post_status,'date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt,
                'counter'=>(int)get_post_meta($id,'_weact_next_cms_version',true),'version'=>\Weact\CmsBridge::version($post),'projection'=>$projection];}
        foreach($revisions as$row)self::check(isset($posts[(int)$row['post_parent']]));
        foreach($attachments as$row)self::check(isset($posts[(int)$row['post_parent']]));
        return['posts'=>$posts,'revisions'=>count($revisions)];
    }
    private static function inspect(array &$state,string $key): void {
        $docs=self::documents($state);$receiptRows=self::receipts($state);self::check(count($docs['posts'])<=1);$records=[];$objects=0;$inventoryHash=null;
        if($docs['posts']){$id=(int)array_key_first($docs['posts']);$post=get_post($id);if(!$state['initial']){$state['initial']=['version'=>1,'status'=>$post->post_status,'date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt];self::check($state['initial']['status']==='draft');self::persist($key,$state);}
            $original=get_post_meta($id,'_weact_next_cms_original_lifecycle',true);if($original!=='' || $docs['posts'][$id]['counter']>=3)self::check($original===$state['initial']);
            $records=self::media($state,$key,$id);$inventories=[];if($records){$store=new \Weact\Storage();foreach($records as$attachment=>$record)$inventories[$attachment]=self::inventory($store,$record);$objects=count($records)*5;$inventoryHash=hash('sha256',serialize($inventories));}}
        self::emit(['run'=>$state['run'],'documents'=>array_values(array_map(static function($doc){unset($doc['projection']);return$doc;},$docs['posts'])),
            'postCount'=>count($docs['posts']),'revisionCount'=>$docs['revisions'],'receiptCount'=>count($receiptRows),'snapshotHash'=>self::rawSnapshot($state),'originalLifecycle'=>$state['initial'],
            'attachments'=>count($records),'objects'=>$objects,'inventoryHash'=>$inventoryHash]);
    }
    private static function lateRace(array &$state,string $key,string $mode): void {
        global $wpdb;self::check($state['overrides']===[]);$docs=self::documents($state);self::check(count($docs['posts'])===1);$owner=(int)array_key_first($docs['posts']);$before=self::rawSnapshot($state);$created=[];$hits=0;$revoked=false;$canonicalMatch=false;
        $input=json_decode((string)getenv('WEACT_NEXT_CMS_LIFECYCLE_INPUT'),true,32,JSON_THROW_ON_ERROR);
        self::check(is_array($input) && ($input['resource']??null)==='stories.rescue' && ($input['id']??null)==='wp:'.$owner && in_array($input['intent']??null,['publish','unpublish'],true));
        $expiry=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expiry);$_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expiry,'logged_in',$token);wp_set_current_user($state['user']);
        $plan=\Weact\CmsEditorBody::prepare($input['html'],get_post($owner),'stories.rescue',null);self::check(is_array($plan));
        $track=static function($id,$post)use($owner,&$created){if($post instanceof WP_Post && $post->post_type==='revision' && (int)$post->post_parent===$owner){$created[]=(int)$id;get_post($id);}};add_action('wp_insert_post',$track,PHP_INT_MAX,2);
        $revoke=function($id,$post,$update)use(&$state,$key,$mode,&$hits,&$revoked,&$canonicalMatch,$wpdb,$owner,$plan,$input):void{
            if($hits || !$update || $id!==$owner || !$post instanceof WP_Post)return;$hits++;
            $canonicalMatch=$post->post_content===$plan['html'] && $post->post_status===($input['intent']==='publish'?'publish':'draft');
            $meta=$mode==='late-token-race'?'session_tokens':($mode==='late-grant-race'?self::LIFE:'_weact_client_permissions');$old=get_user_meta($state['user'],$meta,true);
            $state['overrides'][$meta]=['exists'=>true,'value'=>$old];self::persist($key,$state);
            $rows=$wpdb->get_results($wpdb->prepare("SELECT umeta_id,meta_value FROM {$wpdb->usermeta} WHERE user_id=%d AND BINARY meta_key=%s",$state['user'],$meta),ARRAY_A);self::check($wpdb->last_error==='' && count($rows)===1 && maybe_unserialize($rows[0]['meta_value'])===$old);
            $other=new wpdb(DB_USER,DB_PASSWORD,DB_NAME,DB_HOST);$other->suppress_errors(true);$other->show_errors(false);
            try{$other->set_prefix($wpdb->prefix);$other->set_charset($other->dbh,$wpdb->charset,$wpdb->collate);
                $sql=$mode==='late-policy-race'?$other->prepare("UPDATE {$other->usermeta} SET meta_value=%s WHERE umeta_id=%d AND user_id=%d AND BINARY meta_key=%s AND BINARY meta_value=%s",serialize(['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>true,'edit'=>true,'publish'=>false]]]),$rows[0]['umeta_id'],$state['user'],$meta,$rows[0]['meta_value']):
                    $other->prepare("DELETE FROM {$other->usermeta} WHERE umeta_id=%d AND user_id=%d AND BINARY meta_key=%s AND BINARY meta_value=%s",$rows[0]['umeta_id'],$state['user'],$meta,$rows[0]['meta_value']);
                self::check($other->query($sql)===1 && $other->last_error==='');$revoked=true;
            }finally{$other->close();}};
        add_action('save_post',$revoke,PHP_INT_MAX,3);
        try{$result=\Weact\CmsMutation::save($input);}
        finally{remove_action('save_post',$revoke,PHP_INT_MAX);remove_action('wp_insert_post',$track,PHP_INT_MAX);self::restore($state,$key);}
        self::check(is_wp_error($result));$evicted=true;foreach($created as$id)if(get_post($id)!==null)$evicted=false;
        self::emit(['run'=>$state['run'],'status'=>$result->get_error_data()['status']??null,'hits'=>$hits,'crossConnection'=>$revoked,'canonicalMatch'=>$canonicalMatch,
            'createdNativeRows'=>count($created),'rolledBackCachesEvicted'=>$evicted,'unchanged'=>self::rawSnapshot($state)===$before]);
    }
    private static function sync(array $state): void {
        global $wpdb;$now=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);if($now===$state['sync'])return;self::check(!$now || !maybe_unserialize($now['option_value']));
        if($now)self::check($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND option_name=%s AND BINARY option_value=%s AND BINARY autoload=%s",$now['option_id'],'weact_cms_sync_error',$now['option_value'],$now['autoload']))===1);
        if($state['sync'])self::check($wpdb->insert($wpdb->options,$state['sync'])===1);foreach(['alloptions','notoptions','weact_cms_sync_error']as$name)wp_cache_delete($name,'options');self::check($wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A)===$state['sync']);
    }
    private static function diagnosePublish(array $state): void {
        global $wpdb;$docs=self::documents($state);self::check(count($docs['posts'])===1);$owner=(int)array_key_first($docs['posts']);$before=self::rawSnapshot($state);
        $input=json_decode((string)getenv('WEACT_NEXT_CMS_LIFECYCLE_INPUT'),true,32,JSON_THROW_ON_ERROR);
        self::check(is_array($input) && ($input['resource']??null)==='stories.rescue' && ($input['id']??null)==='wp:'.$owner && ($input['intent']??null)==='publish');
        $expiry=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expiry);$_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expiry,'logged_in',$token);wp_set_current_user($state['user']);
        $plan=\Weact\CmsEditorBody::prepare($input['html'],get_post($owner),'stories.rescue',null);self::check(is_array($plan));$uuid=$docs['posts'][$owner]['publicId'];$old=get_post($owner);
        $traceSql=$wpdb->prepare("SELECT public_id,title,body_html,publication_status,source_published_at,author_ref FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid);
        $busy=false;$checks=[];$native=[];
        $trace=function($sql)use($wpdb,$traceSql,$owner,$uuid,$input,$plan,&$busy,&$checks){
            if($busy || $sql!==$traceSql)return$sql;$busy=true;
            try{$row=$wpdb->get_row($traceSql,ARRAY_A);$post=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID=%d",$owner),ARRAY_A);
                $checks[]=['rowPresent'=>is_array($row),'nativePresent'=>is_array($post),'uuid'=>($row['public_id']??null)===$uuid,
                    'title'=>($row['title']??null)===$input['title'],'bodyExact'=>($row['body_html']??null)===$plan['html'],
                    'bodyKses'=>isset($post['post_content']) && ($row['body_html']??null)===wp_kses_post($post['post_content']),
                    'statusPublished'=>($row['publication_status']??null)==='published','sourceGMT'=>($row['source_published_at']??null)===($post['post_date_gmt']??null),
                    'sourceZeroMicroseconds'=>isset($post['post_date_gmt']) && ($row['source_published_at']??null)===$post['post_date_gmt'].'.000000',
                    'author'=>($row['author_ref']??null)==='wp:'.($post['post_author']??''),'nativeCanonical'=>($post['post_content']??null)===$plan['html']];
            }finally{$busy=false;}return$sql;
        };
        $track=function($id,$post)use($owner,$old,$uuid,$plan,&$native){if($id!==$owner || !$post instanceof WP_Post)return;
            $native[]=['published'=>$post->post_status==='publish','bodyExact'=>$post->post_content===$plan['html'],
                'validDates'=>$post->post_date_gmt<=gmdate('Y-m-d H:i:s'),'sameIdentity'=>$post->post_name===$old->post_name && $post->post_type===$old->post_type && $post->post_author===$old->post_author,
                'uuid'=>get_post_meta($id,'_weact_public_id',true)===$uuid];};
        add_filter('query',$trace,PHP_INT_MAX);add_action('wp_insert_post',$track,PHP_INT_MAX,2);
        try{$result=\Weact\CmsMutation::save($input);}finally{remove_filter('query',$trace,PHP_INT_MAX);remove_action('wp_insert_post',$track,PHP_INT_MAX);wp_set_current_user(0);}
        self::emit(['run'=>$state['run'],'status'=>is_wp_error($result)?($result->get_error_data()['status']??null):200,'projectionChecks'=>$checks,'nativeChecks'=>$native,'unchanged'=>self::rawSnapshot($state)===$before]);
    }
    public static function run(): void {
        global $wpdb;self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_LIFECYCLE_TEST_ALLOW')==='1' && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture');
        $run=getenv('WEACT_NEXT_CMS_LIFECYCLE_RUN');self::check(is_string($run) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run));$tag='nextcms_lifecycle_'.str_replace('-','',$run);$key='weact_'.$tag;$mode=getenv('WEACT_NEXT_CMS_LIFECYCLE_MODE');
        if($mode==='setup'){
            self::check(get_option($key,null)===null && !get_user_by('login',$tag) && !get_user_by('login',$tag.'_control'));$sync=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);self::check(!$sync || !maybe_unserialize($sync['option_value']));
            $state=['run'=>$run,'tag'=>$tag,'user'=>0,'control'=>0,'overrides'=>[],'initial'=>[],'records'=>[],'sync'=>$sync];self::persist($key,$state);$cookies=[];
            foreach(['user','control']as$actor){$login=$tag.($actor==='control'?'_control':'');$id=wp_insert_user(['user_login'=>$login,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$login.'@example.invalid','display_name'=>'Next 초안 검증 운영자','role'=>'weact_client']);self::check(is_int($id) && $id>0);$state[$actor]=$id;
                update_user_meta($id,self::MARKER,$run);update_user_meta($id,'_weact_client_permissions',self::policy());self::persist($key,$state);$expiry=time()+1800;$token=WP_Session_Tokens::get_instance($id)->create($expiry);$cookies[$actor]=wp_generate_auth_cookie($id,$expiry,'logged_in',$token);}
            update_user_meta($state['user'],self::GRANT,['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'expiresAt'=>time()+1800]);update_user_meta($state['user'],self::LIFE,['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'actions'=>['publish','unpublish','editPublished'],'expiresAt'=>time()+1800]);self::owners($state);self::check(self::documents($state)['posts']===[]);
            self::emit(['run'=>$run,'user'=>$state['user'],'control'=>$state['control'],'titlePrefix'=>$tag.' ','cookieName'=>LOGGED_IN_COOKIE,'cookieValue'=>$cookies['user'],'controlCookieValue'=>$cookies['control'],'nativeEditCap'=>user_can($state['user'],'edit_weact_contents'),'nativeUploadCap'=>user_can($state['user'],'upload_files')]);return;
        }
        $state=get_option($key,null);if($state===null && $mode==='cleanup'){self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);return;}self::check(is_array($state) && $state['run']===$run && $state['tag']===$tag);self::owners($state);
        if($mode==='restore'){self::restore($state,$key);self::emit(['run'=>$run,'restored'=>true]);return;}
        if($mode==='inspect'){self::inspect($state,$key);return;}
        if($mode==='diagnose-publish'){self::diagnosePublish($state);return;}
        if(in_array($mode,['public-check','index-own'],true)){
            $docs=self::documents($state);self::check(count($docs['posts'])===1);$id=(int)array_key_first($docs['posts']);$post=get_post($id);$indexed=null;
            if($mode==='index-own'){$indexed=\Weact\CmsSearch::service()->index($id,true);self::check($indexed && $post->post_status==='publish');}
            $listed=false;foreach(\Weact\Cms::publicStories(100,0,'rescue')as$public)if($public->ID===$id)$listed=true;
            self::emit(['run'=>$run,'listed'=>$listed,'public'=>\Weact\Cms::isPublicPost($post),'indexed'=>$indexed]);return;
        }
        if(in_array($mode,['late-policy-race','late-token-race','late-grant-race'],true)){self::lateRace($state,$key,$mode);return;}
        if(in_array($mode,['deny-publish','deny-edit','deny-view','expire-lifecycle','remove-lifecycle','deny-action','deny-editPublished','revoke-token','disable'],true)){
            if(in_array($mode,['deny-publish','deny-edit','deny-view'],true)){$policy=self::policy();$policy['resources']['stories.rescue'][substr($mode,5)]=false;self::override($state,$key,'_weact_client_permissions',$policy);}
            elseif($mode==='revoke-token')self::override($state,$key,'session_tokens',null);
            elseif($mode==='disable')self::override($state,$key,'_weact_client_disabled','1');
            elseif($mode==='remove-lifecycle')self::override($state,$key,self::LIFE,null);
            else{$grant=get_user_meta($state['user'],self::LIFE,true);self::check(is_array($grant));if($mode==='expire-lifecycle')$grant['expiresAt']=time()-1;else $grant['actions']=array_values(array_diff($grant['actions'],[$mode==='deny-editPublished'?'editPublished':getenv('WEACT_NEXT_CMS_LIFECYCLE_ACTION')]));self::override($state,$key,self::LIFE,$grant);}
            self::emit(['run'=>$run,'overridden'=>true]);return;
        }
        self::check($mode==='cleanup');self::restore($state,$key);$docs=self::documents($state);self::check(count($docs['posts'])<=1);$records=$docs['posts']?self::media($state,$key,(int)array_key_first($docs['posts'])):[];$receipts=self::receipts($state);wp_set_current_user(0);
        self::check(count($receipts)===count($docs['posts']));
        foreach($receipts as$row){$receipt=maybe_unserialize($row['option_value']);self::check(is_array($receipt) && isset($receipt['id']) && isset($docs['posts'][$receipt['id']])
            && $receipt['actor']===$state['user'] && $receipt['run']===$state['run'] && $receipt['publicId']===$docs['posts'][$receipt['id']]['publicId']
            && $row['option_name']==='weact_nextcms_create_'.$state['user'].'_'.str_replace('-','',$receipt['mutationId']));}
        foreach($docs['posts']as$doc){$projection=$doc['projection'];foreach(['animal_content','content_media','external_links','source_records']as$table)self::check(!$wpdb->get_var($wpdb->prepare("SELECT content_id FROM {$wpdb->prefix}weact_$table WHERE content_id=%d LIMIT 1",$projection['id'])) && $wpdb->last_error==='');self::check(get_option('weact_search_lock_'.$doc['id'],false)===false);}
        if($records){$store=new \Weact\Storage();foreach($records as$record)self::inventory($store,$record);
            foreach($records as$id=>$record){foreach($record['paths']as$kind=>$paths){foreach($paths as$path)$store->delete($kind,$path);$listing=$store->inventory($kind,'cms/'.$kind.'/'.$record['manifest']['uuid'].'/',10);self::check($listing['items']===[] && $listing['truncated']===false);}self::check((bool)wp_delete_attachment($id,true) && !get_post($id));}}
        foreach($docs['posts']as$doc){$id=$doc['id'];foreach(range(0,3)as$attempt)wp_clear_scheduled_hook('weact_search_index_post',[$id,$attempt]);wp_clear_scheduled_hook('publish_future_post',[$id]);
            global $relevanssi_variables;self::check(function_exists('relevanssi_remove_doc') && ($relevanssi_variables['relevanssi_table']??null)===$wpdb->prefix.'relevanssi');
            $wpdb->last_error='';relevanssi_remove_doc($id);self::check($wpdb->last_error==='' && (int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}relevanssi WHERE doc=%d",$id))===0 && $wpdb->last_error==='');
            self::check((bool)wp_delete_post($id,true) && !get_post($id));$projection=$doc['projection'];self::check($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$projection['id'],'public_id'=>$doc['publicId'],'author_ref'=>'wp:'.$state['user'],'slug'=>$projection['slug']])===1);
            foreach(range(0,3)as$attempt)self::check(!wp_next_scheduled('weact_search_index_post',[$id,$attempt]));self::check(!wp_next_scheduled('publish_future_post',[$id]));}
        foreach($receipts as$row){self::check($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND BINARY option_name=%s AND BINARY option_value=%s",$row['option_id'],$row['option_name'],$row['option_value']))===1);wp_cache_delete($row['option_name'],'options');}
        require_once ABSPATH.'wp-admin/includes/user.php';foreach(['user','control']as$actor)if($state[$actor]){self::check(!$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_author=%d LIMIT 1",$state[$actor])) && !$wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s LIMIT 1",'wp:'.$state[$actor])) && $wpdb->last_error==='');self::check((bool)wp_delete_user($state[$actor]) && !get_userdata($state[$actor]));}
        self::check(self::receipts($state)===[]);self::sync($state);self::check(delete_option($key) && get_option($key,null)===null);self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);
    }
}
try{NextCmsLifecycleFixture::run();}catch(Throwable $e){throw new RuntimeException('Next CMS lifecycle fixture refused; preserve owned state');}
