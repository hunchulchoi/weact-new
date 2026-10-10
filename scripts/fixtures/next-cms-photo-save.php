<?php
declare(strict_types=1);

/** CP61 fixtures. Every object removed below must belong to a new, actor-owned pending upload. */
final class NextCmsPhotoSaveFixture
{
    private const MARKER='_weact_next_cms_photo_save_fixture';
    private const PENDING='_weact_next_cms_pending_media';
    private const VARIANTS=['card_320','card_640','detail_960','detail_1600'];
    private static string $thumbnailPhase='';
    public static function failurePhase(): string {return self::$thumbnailPhase;}
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned photo-save fixture refused');}
    private static function emit(array $data): void {echo 'WEACT_NEXT_CMS_PHOTO_SAVE_JSON='.json_encode($data,JSON_THROW_ON_ERROR)."\n";}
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
            && $post->post_status==='draft' && (int)$post->post_author===$state['user']
            && ($post->post_title===$tag.' draft' || (getenv('WEACT_NEXT_CMS_HTTP_TEST_ALLOW')==='1' && $post->post_title===$tag.' draft 검수 완료'))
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
            self::check($post instanceof WP_Post && (int)$post->post_author===$state['user'] && (int)$post->post_parent===$state['post']
                && $post->post_title==='Next CMS 사진' && $post->post_status==='inherit'
                && is_array($pending) && count($pending)===9 && ($pending['version']??null)===1 && ($pending['owner']??null)===$state['post']
                && ($pending['resource']??null)==='stories.rescue' && ($pending['actor']??null)===$state['user'] && ($pending['fixtureRun']??null)===$state['run']
                && is_int($pending['expiresAt']??null) && in_array($pending['state']??null,['pending','saved'],true)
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
            if(isset($state['records'][$id])){
                $old=$state['records'][$id];
                if($old['pending']['state']==='pending' && $pending['state']==='saved'){
                    $promoted=$old;$promoted['pending']['state']='saved';self::check($promoted===$record);
                    if(getenv('WEACT_NEXT_CMS_PHOTO_SAVE_MODE')!=='cleanup'){$bound=false;foreach(self::photos($state)as$photo)if($photo['id']===$id)$bound=true;self::check($bound);}
                    $state['records'][$id]=$record;self::persist($key,$state);
                }else self::check($old===$record);
            }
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
    private static function photos(array $state): array
    {
        $post=get_post($state['post']);self::check($post instanceof WP_Post);$out=[];
        foreach(parse_blocks($post->post_content)as$block){
            if(($block['blockName']??null)==='core/html' && ($block['attrs']['weactLinkCard']??null)===3){
                $photo=\Weact\CmsEditorLinkCard::thumbnail($block,$post);self::check(is_array($photo));
                $manifest=get_post_meta($photo['id'],\Weact\CmsMedia::META,true);self::check(is_array($manifest) && $photo['uuid']===$manifest['uuid']
                    && $photo['version']===$manifest['version'] && $photo['sha']===$manifest['variants']['detail_960']['sha256']);
                $out[]=['id'=>$photo['id'],'alt'=>$photo['alt'],'caption'=>$photo['caption']];continue;
            }
            if(($block['blockName']??null)!=='core/image')continue;
            $attrs=$block['attrs'];$id=$attrs['id']??0;$manifest=get_post_meta($id,\Weact\CmsMedia::META,true);
            $keys=array_keys($attrs);sort($keys);$expectedKeys=['id','weactNextCms','uuid','version','sha'];sort($expectedKeys);self::check($keys===$expectedKeys);
            self::check(is_int($id) && $id>0 && ($attrs['weactNextCms']??null)===1 && is_array($manifest)
                && ($attrs['uuid']??null)===$manifest['uuid'] && ($attrs['version']??null)===$manifest['version']
                && ($attrs['sha']??null)===$manifest['variants']['detail_960']['sha256'] && ($block['innerBlocks']??[])===[]);
            $document=new DOMDocument();$oldErrors=libxml_use_internal_errors(true);
            try{self::check($document->loadHTML('<?xml encoding="UTF-8">'.$block['innerHTML'],LIBXML_NONET));}
            finally{libxml_clear_errors();libxml_use_internal_errors($oldErrors);}
            $images=$document->getElementsByTagName('img');$captions=$document->getElementsByTagName('figcaption');
            self::check($images->length===1 && $captions->length===1);$alt=$images->item(0)->getAttribute('alt');$caption=$captions->item(0)->textContent;
            $url='https://weact-new.devfor.link/wp-json/weact/v1/cms-media/'.$state['post'].'/'.$id.'/'.$manifest['uuid'].'/v1/'.$attrs['sha'].'/detail_960.webp';
            $escape=static fn(string $text)=>htmlspecialchars($text,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8',true);
            $attributeEscape=static fn(string $text)=>str_replace('&#039;','&apos;',$escape($text));
            $expected='<figure class="wp-block-image"><img src="'.$attributeEscape($url).'" alt="'.$attributeEscape($alt).'" class="wp-image-'.$id.'" /><figcaption>'.$escape($caption).'</figcaption></figure>';
            self::check(trim($block['innerHTML'])===$expected && !str_contains($block['innerHTML'],'_wpnonce'));
            $out[]=['id'=>$id,'alt'=>$alt,'caption'=>$caption];
        }return $out;
    }
    private static function snapshot(array $state): string
    {
        $metadata=[];foreach(['_weact_next_cms_original_snapshot','_weact_next_cms_mutation_receipts','_weact_next_cms_upload_receipts']as$key)$metadata[$key]=get_post_meta($state['post'],$key,true);
        foreach($state['records']as$id=>$record){wp_cache_delete((int)$id,'post_meta');$metadata[$id]=[get_post_meta((int)$id,\Weact\CmsMedia::META,true),get_post_meta((int)$id,self::PENDING,true)];}
        return hash('sha256',serialize([self::ownerFingerprint($state),$metadata]));
    }
    private static function inspect(array $state,array $records): void
    {
        global $wpdb;$post=get_post($state['post']);$photos=self::photos($state);
        $expect=getenv('WEACT_NEXT_CMS_PHOTO_SAVE_EXPECT');
        if(is_string($expect) && $expect!==''){
            self::check(strlen($expect)<8192);$expected=json_decode($expect,true,32,JSON_THROW_ON_ERROR);
            self::check(is_array($expected) && array_keys($expected)===['counter','photos'] && is_int($expected['counter'])
                && $expected['counter']===(int)get_post_meta($post->ID,'_weact_next_cms_version',true) && $expected['photos']===$photos);
        }
        $inventory=[];$store=new \Weact\Storage();$states=[];
        foreach($records as$id=>$record){$inventory[$id]=self::inventory($store,$record);$states[(string)$id]=$record['pending']['state'];}
        $revisionHashes=array_map(static fn($revision)=>hash('sha256',$revision->post_content),array_values(wp_get_post_revisions($post->ID)));
        $row=$wpdb->get_row($wpdb->prepare("SELECT title,body_html,publication_status FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$state['publicId']),ARRAY_A);
        self::check($wpdb->last_error==='' && $row && $row['title']===$post->post_title && $row['body_html']===$post->post_content && $row['publication_status']==='draft');
        $original=get_post_meta($post->ID,'_weact_next_cms_original_snapshot',true);$counter=(int)get_post_meta($post->ID,'_weact_next_cms_version',true);
        if($counter>0)self::check(is_array($original) && hash('sha256',$original['html'])===$state['fingerprint']['bodyHash']
            && in_array($state['fingerprint']['bodyHash'],$revisionHashes,true) && in_array(hash('sha256',$post->post_content),$revisionHashes,true));
        self::emit(['run'=>$state['run'],'counter'=>$counter,'version'=>\Weact\CmsBridge::version($post),'bodyHash'=>hash('sha256',$post->post_content),
            'originalBodyHash'=>$state['fingerprint']['bodyHash'],'revisionHashes'=>$revisionHashes,'revisionCount'=>count($revisionHashes),'projectionMatches'=>true,
            'snapshotHash'=>self::snapshot($state),'photos'=>$photos,'pendingStates'=>$states,'attachments'=>array_map('intval',array_keys($records)),
            'inventoryHash'=>hash('sha256',serialize($inventory)),'objects'=>count($records)*5]);
    }
    private static function lateRace(array &$state,string $key,string $mode): void
    {
        global $wpdb;self::check($state['overrides']===[]);$before=self::snapshot($state);$hits=0;$created=[];$revoked=false;$canonicalMatch=false;
        $expiry=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expiry);
        $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expiry,'logged_in',$token);wp_set_current_user($state['user']);
        $input=json_decode((string)getenv('WEACT_NEXT_CMS_PHOTO_SAVE_INPUT'),true,32,JSON_THROW_ON_ERROR);
        self::check(is_array($input) && ($input['id']??null)==='wp:'.$state['post'] && ($input['resource']??null)==='stories.rescue'
            && ($input['title']??null)===$state['tag'].' draft' && ($input['intent']??null)==='draft');
        $plan=\Weact\CmsEditorBody::prepare($input['html'],get_post($state['post']),'stories.rescue');self::check(is_array($plan));
        $track=static function($id,$post)use($state,&$created){if($post instanceof WP_Post && $post->post_type==='revision' && (int)$post->post_parent===$state['post']){$created[]=(int)$id;get_post($id);}};
        add_action('wp_insert_post',$track,PHP_INT_MAX,2);
        $revoke=function($id,$post,$update)use(&$state,$key,$mode,&$hits,$wpdb,$plan,&$revoked,&$canonicalMatch):void{
            if($hits || $id!==$state['post'] || !$update || !$post instanceof WP_Post)return;
            $hits++;$canonicalMatch=$post->post_content===$plan['html'];$meta=$mode==='late-token-race'?'session_tokens':'_weact_client_permissions';
            $old=get_user_meta($state['user'],$meta,true);$state['overrides'][$mode==='late-token-race'?'tokens':'policy']=$old;self::persist($key,$state);
            $rows=$wpdb->get_results($wpdb->prepare("SELECT umeta_id,meta_value FROM {$wpdb->usermeta} WHERE user_id=%d AND BINARY meta_key=%s",$state['user'],$meta),ARRAY_A);
            self::check($wpdb->last_error==='' && count($rows)===1 && maybe_unserialize($rows[0]['meta_value'])===$old);
            $other=new wpdb(DB_USER,DB_PASSWORD,DB_NAME,DB_HOST);$other->suppress_errors(true);$other->show_errors(false);
            try{
                $other->set_prefix($wpdb->prefix);$other->set_charset($other->dbh,$wpdb->charset,$wpdb->collate);
                if($mode==='late-token-race')$sql=$other->prepare("DELETE FROM {$other->usermeta} WHERE umeta_id=%d AND user_id=%d AND BINARY meta_key=%s AND BINARY meta_value=%s",$rows[0]['umeta_id'],$state['user'],$meta,$rows[0]['meta_value']);
                else $sql=$other->prepare("UPDATE {$other->usermeta} SET meta_value=%s WHERE umeta_id=%d AND user_id=%d AND BINARY meta_key=%s AND BINARY meta_value=%s",serialize(['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>false]]]),$rows[0]['umeta_id'],$state['user'],$meta,$rows[0]['meta_value']);
                self::check($other->query($sql)===1 && $other->last_error==='');$revoked=true;
            }finally{$other->close();}
        };
        add_action('save_post',$revoke,PHP_INT_MAX,3);
        try{$result=\Weact\CmsMutation::save($input);}
        finally{remove_action('save_post',$revoke,PHP_INT_MAX);remove_action('wp_insert_post',$track,PHP_INT_MAX);self::restore($state,$key);}
        clean_post_cache($state['post']);wp_cache_delete($state['post'],'post_meta');$evicted=true;foreach($created as$id)if(get_post($id)!==null)$evicted=false;
        self::check(is_wp_error($result));
        self::emit(['run'=>$state['run'],'hits'=>$hits,'status'=>$result->get_error_data()['status']??null,'crossConnection'=>true,
            'revoked'=>$revoked,'canonicalMatch'=>$canonicalMatch,'unchanged'=>self::snapshot($state)===$before,'rolledBackRevisionsEvicted'=>$evicted,'createdRevisions'=>count($created)]);
    }
    /** Real native REST upload under fixture-only CLI scope; no live gate or external bytes. */
    private static function thumbnailUpload(array &$state,string $key,array $records): void
    {
        self::check(getenv('WEACT_NEXT_CMS_LINK_CARD_THUMBNAIL_TEST_ALLOW')==='1' && $records===[] && $state['overrides']===[]
            && self::ownerFingerprint($state)['counter']===$state['fingerprint']['counter']);
        $bytes=base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGMQSQmAIwbiOABBgwyBarmVzQAAAABJRU5ErkJggg==',true);
        self::check(is_string($bytes));$before=self::ownerFingerprint($state);$expiry=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expiry);
        $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expiry,'logged_in',$token);wp_set_current_user($state['user']);
        try{
            $request=new WP_REST_Request('POST','/weact/v1/next-cms/media-upload');
            $request->set_query_params(['resource'=>'stories.rescue','id'=>(string)$state['post'],'version'=>$before['version'],'mutationId'=>wp_generate_uuid4()]);
            $request->set_header('Content-Type','image/png');$request->set_header('X-WP-Nonce',wp_create_nonce('wp_rest'));$request->set_body($bytes);
            $response=rest_do_request($request);self::check($response instanceof WP_REST_Response && $response->get_status()===200);
            $data=$response->get_data();self::check(is_array($data) && ($data['resource']??null)==='stories.rescue' && ($data['id']??null)==='wp:'.$state['post'] && ($data['pending']??null)===true);
            $updated=self::records($state,$key);self::check(count($updated)===1 && self::ownerFingerprint($state)===$before);
            $record=reset($updated);self::check($record['pending']['state']==='pending' && $record['manifest']['original']['sha256']===hash('sha256',$bytes));
            self::inventory(new \Weact\Storage(),$record);
            self::emit(['run'=>$state['run'],'nativeRestUpload'=>true,'syntheticPng'=>true,'attachments'=>1,'objects'=>5,'canonicalOwnerUnchanged'=>true]);
        }finally{wp_set_current_user(0);WP_Session_Tokens::get_instance($state['user'])->destroy($token);unset($_COOKIE[LOGGED_IN_COOKIE]);}
    }
    /** Qualify only the trusted single upload already recorded by the guarded CP61 seed. */
    private static function thumbnailQualify(array &$state,string $key,array $records): void
    {
        self::$thumbnailPhase='GUARD';
        self::check(getenv('WEACT_NEXT_CMS_LINK_CARD_THUMBNAIL_TEST_ALLOW')==='1' && count($records)===1 && $state['overrides']===[]);
        global $wpdb;$id=$state['post'];$attachment=(int)array_key_first($records);$record=$records[$attachment];
        self::check($record['pending']['state']==='pending' && self::ownerFingerprint($state)['counter']===$state['fingerprint']['counter']);
        $expiry=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expiry);
        $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expiry,'logged_in',$token);wp_set_current_user($state['user']);
        self::check(get_user_meta($state['user'],'_weact_next_cms_fixture_restore_grant',false)===[]);
        update_user_meta($state['user'],'_weact_next_cms_fixture_restore_grant',['version'=>1,'run'=>$state['run'],'resources'=>['stories.rescue'],'expiresAt'=>time()+1800]);
        self::$thumbnailPhase='ASSET';
        $owner=get_post($id);$media=new \Weact\CmsMedia();$asset=$media->bridgeAsset($owner,'stories.rescue',$attachment);self::check(is_array($asset));
        $image=$asset['image'];$url='/api/cms/media?'.http_build_query($image,'','&',PHP_QUERY_RFC3986);
        $escape=static fn(string $value)=>\Weact\CmsEditorBody::escape($value);
        $alt="썸네일 \"' <text> &amp; 🐶";$description="현장 기록 &amp; 동행 ' e\u{0301}";$fetchedAt='2026-10-10T06:00:00.000Z';
        $figure='<figure data-weact-photo="1" data-attachment="'.$attachment.'" data-uuid="'.$image['uuid'].'" data-version="'.$image['version'].'" data-sha="'.$image['sha'].'"><img src="'.$escape($url).'" alt="'.$escape($alt).'"><figcaption></figcaption></figure>';
        $v1='<aside data-weact-link-card="1"><a href="https://www.youtube.com/watch?v=abcdefghijk"><strong>구조 소식</strong><span>www.youtube.com</span></a></aside>';
        $v2='<aside data-weact-link-card="2" data-fetched-at="'.$fetchedAt.'"><a href="https://weact.org/info"><strong>안내</strong><span>weact.org</span></a></aside>';
        $v3='<aside data-weact-link-card="3" data-fetched-at="'.$fetchedAt.'">'.$figure.'<a href="https://weact.org/rescue"><strong>구조 기록</strong><span>weact.org</span><p>'.$escape($description).'</p></a></aside>';
        $wire='<p>앞 본문</p>'.$v1.$v2.$v3.'<p>뒤 본문</p>';$before=self::ownerFingerprint($state);$store=new \Weact\Storage();$inventory=self::inventory($store,$record);
        $save=static function(string $html)use($state){clean_post_cache($state['post']);wp_cache_delete($state['post'],'post_meta');$p=get_post($state['post']);
            return \Weact\CmsMutation::save(['id'=>'wp:'.$p->ID,'resource'=>'stories.rescue','version'=>\Weact\CmsBridge::version($p),'title'=>$p->post_title,'html'=>$html,'category'=>'rescue','intent'=>'save','mutationId'=>wp_generate_uuid4()]);};
        $projection=static function(string $html)use($state,$wpdb){$row=$wpdb->get_row($wpdb->prepare("SELECT body_html,publication_status FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$state['publicId']),ARRAY_A);
            self::check($wpdb->last_error==='' && is_array($row) && $row['body_html']===$html && $row['publication_status']==='draft');};
        $scheduled=static fn($pre,$event)=>in_array($event->hook??'',['weact_next_cms_reconcile_effect','weact_search_index_post'],true) && ($event->args[0]??null)===$id?false:$pre;
        $httpRequests=0;$http=static function($pre)use(&$httpRequests){$httpRequests++;return new WP_Error('owned_thumbnail_no_network','Owned fixture denies remote lookup');};
        add_filter('pre_schedule_event',$scheduled,PHP_INT_MAX,2);add_filter('pre_http_request',$http,PHP_INT_MAX);
        try{
            self::$thumbnailPhase='SAVE_INITIAL';
            self::check(is_array($save($wire)));clean_post_cache($id);wp_cache_delete($id,'post_meta');$saved=get_post($id);$native=$saved->post_content;
            self::$thumbnailPhase='NATIVE_INITIAL';
            self::check(\Weact\CmsEditorBody::supportedNative($native,$saved) && wp_kses($native,'post')===$native
                && substr_count($native,'<!-- wp:html ' )===3 && substr_count($native,'"weactLinkCard":3,"thumbnail":')===1
                && substr_count($native,'<img ')===1 && !str_contains($native,'/api/cms/') && !str_contains($native,'data-weact-photo')
                && str_contains($native,\Weact\CmsEditorBody::attribute($alt)) && str_contains($native,$escape($description)));
            self::$thumbnailPhase='PROJECTION_INITIAL';
            $projection($native);self::check(self::photos($state)===[['id'=>$attachment,'alt'=>$alt,'caption'=>'']]);
            self::$thumbnailPhase='PROMOTION';
            $updated=self::records($state,$key);self::check($updated[$attachment]['pending']['state']==='saved');
            self::$thumbnailPhase='REVISION_RECORD';
            $revision=null;foreach(wp_get_post_revisions($id)as$rev)if($rev->post_content===$native){$candidate=\Weact\CmsRevision::record($saved,$rev->ID);if(is_array($candidate)){$revision=$candidate;break;}}self::check(is_array($revision));
            self::$thumbnailPhase='REVISION_DETAIL';
            $revisionDetail=\Weact\CmsRevision::detail(['resource'=>'stories.rescue','id'=>(string)$id,'revisionId'=>(string)$revision['post']->ID]);
            self::check(is_array($revisionDetail) && $revisionDetail['photoCount']===1 && $revisionDetail['html']===$native);
            self::$thumbnailPhase='INVALID_ROLLBACK';
            $snapshot=self::snapshot($state);
            foreach([str_replace($fetchedAt,'2026-02-30T06:00:00.000Z',$wire),str_replace('data-attachment="'.$attachment.'"','data-attachment="0"',$wire),
                str_replace('<figcaption></figcaption>','<figcaption>금지</figcaption>',$wire),str_replace($escape($description),str_repeat('가',501),$wire)]as$bad){
                $refused=$save($bad);self::check($refused instanceof WP_Error && ($refused->get_error_data()['status']??null)===422 && self::snapshot($state)===$snapshot);
            }
            $changed=str_replace([$escape($alt),$escape($description)],[$escape('변경된 썸네일'),$escape('수정된 현장 기록')],$wire);
            self::$thumbnailPhase='SAVE_MODIFIED';
            self::check(is_array($save($changed)));clean_post_cache($id);wp_cache_delete($id,'post_meta');$modified=get_post($id);
            self::$thumbnailPhase='VERIFY_MODIFIED';
            self::check($modified->post_content!==$native && self::photos($state)===[['id'=>$attachment,'alt'=>'변경된 썸네일','caption'=>'']]);$projection($modified->post_content);
            self::$thumbnailPhase='RESTORE';
            self::check(is_array(\Weact\CmsMutation::restore(['id'=>'wp:'.$id,'resource'=>'stories.rescue','version'=>\Weact\CmsBridge::version($modified),
                'revisionId'=>$revision['post']->ID,'revisionVersion'=>$revision['version'],'mutationId'=>wp_generate_uuid4()])));
            self::$thumbnailPhase='VERIFY_RESTORED';
            clean_post_cache($id);wp_cache_delete($id,'post_meta');$restored=get_post($id);self::check($restored->post_content===$native
                && self::photos($state)===[['id'=>$attachment,'alt'=>$alt,'caption'=>'']]);$projection($native);
            $originalRevision=get_post($revision['post']->ID);self::check($originalRevision instanceof WP_Post && $originalRevision->post_content===$native);
            self::$thumbnailPhase='SAVE_ORDINARY';
            $ordinary='<p><a href="https://weact.org/rescue">구조 기록</a></p>';self::check(is_array($save($ordinary)));clean_post_cache($id);$final=get_post($id);
            self::$thumbnailPhase='VERIFY_ORDINARY';
            self::check($final->post_content===$ordinary && self::photos($state)===[] && self::ownerFingerprint($state)['counter']===$before['counter']+4
                && $final->post_date===$owner->post_date && $final->post_date_gmt===$owner->post_date_gmt && $httpRequests===0);$projection($ordinary);
            self::$thumbnailPhase='INVENTORY';
            // Canonical card phases are finished; only the exact validated owned S3 listing follows.
            remove_filter('pre_http_request',$http,PHP_INT_MAX);
            self::check(self::inventory($store,$updated[$attachment])===$inventory && get_post_meta($attachment,self::PENDING,true)===$updated[$attachment]['pending']);
            self::$thumbnailPhase='COMPLETE';
            self::emit(['run'=>$state['run'],'thumbnailMode'=>true,'canonicalWrites'=>4,'counterDelta'=>4,'v1CardCount'=>1,'v2CardCount'=>1,'v3CardCount'=>1,
                'pendingPromoted'=>true,'revisionRoundtrip'=>true,'revisionThumbnailCount'=>1,'ordinaryLinkRoundtrip'=>true,'projectionMatch'=>true,'invalidRolledBack'=>true,
                'nativeKsesFixedPoint'=>true,'datesPreserved'=>true,'inventoryUnchanged'=>true,'externalRequests'=>$httpRequests,'s3Writes'=>0]);
        }finally{
            remove_filter('pre_http_request',$http,PHP_INT_MAX);remove_filter('pre_schedule_event',$scheduled,PHP_INT_MAX);
            foreach(_get_cron_array()?:[]as$hooks)foreach($hooks['weact_next_cms_reconcile_effect']??[]as$event)
                if(($event['args'][0]??null)===$id)wp_clear_scheduled_hook('weact_next_cms_reconcile_effect',$event['args']);
            delete_user_meta($state['user'],'_weact_next_cms_fixture_restore_grant');
            wp_set_current_user(0);WP_Session_Tokens::get_instance($state['user'])->destroy($token);unset($_COOKIE[LOGGED_IN_COOKIE]);
        }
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
        self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_PHOTO_SAVE_TEST_ALLOW')==='1'
            && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_'
            && getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture');
        $run=getenv('WEACT_NEXT_CMS_PHOTO_SAVE_RUN');self::check(is_string($run) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run));
        $tag='nextcms_photo_'.str_replace('-','',$run);$key='weact_'.$tag;$mode=getenv('WEACT_NEXT_CMS_PHOTO_SAVE_MODE');
        if(in_array($mode,['thumbnail-upload','thumbnail-qualify'],true))self::check(getenv('WEACT_NEXT_CMS_LINK_CARD_THUMBNAIL_TEST_ALLOW')==='1');
        if($mode==='create'){
            self::check(get_option($key,null)===null && !get_user_by('login',$tag));$sync=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);
            self::check(!$sync || !maybe_unserialize($sync['option_value']));
            $state=['run'=>$run,'tag'=>$tag,'user'=>0,'post'=>0,'publicId'=>'','records'=>[],'failures'=>[],'overrides'=>[],'fingerprint'=>[],'sync'=>$sync];self::persist($key,$state);
            $user=wp_insert_user(['user_login'=>$tag,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$tag.'@example.invalid','display_name'=>'Next 업로드 검증 운영자','role'=>'weact_client']);
            self::check(is_int($user) && $user>0);$state['user']=$user;update_user_meta($user,self::MARKER,$run);
            update_user_meta($user,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>true]]]);self::persist($key,$state);
            $creation=['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$user,'post_title'=>$tag.' draft','post_content'=>'<p>업로드 이후에도 보존할 원문입니다.</p>'];
            // Managed restore requires real dates. Legacy CP61 modes preserve their original seed.
            if(getenv('WEACT_NEXT_CMS_LINK_CARD_THUMBNAIL_TEST_ALLOW')==='1'){
                $creation['post_date']=current_time('mysql');$creation['post_date_gmt']=current_time('mysql',true);
            }
            $post=wp_insert_post($creation,true);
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
        self::check(!$state['post'] || self::ownerFingerprint($state)['counter']>=$state['fingerprint']['counter']);
        if($mode==='inspect'){self::inspect($state,$records);return;}
        if($mode==='thumbnail-upload'){self::thumbnailUpload($state,$key,$records);return;}
        if($mode==='thumbnail-qualify'){self::thumbnailQualify($state,$key,$records);return;}
        if(in_array($mode,['late-policy-race','late-token-race'],true)){self::lateRace($state,$key,$mode);return;}
        if($mode==='foreign'){
            $wpdb->last_error='';$ids=$wpdb->get_col($wpdb->prepare("SELECT p.ID FROM {$wpdb->posts} p INNER JOIN {$wpdb->postmeta} m ON m.post_id=p.ID AND m.meta_key=%s WHERE p.post_type='attachment' AND p.post_author<>%d ORDER BY p.ID LIMIT 100",\Weact\CmsMedia::META,$state['user']));
            self::check($wpdb->last_error==='');$identity=null;
            foreach($ids as$id){$manifest=get_post_meta((int)$id,\Weact\CmsMedia::META,true);if(!is_array($manifest) || !isset($manifest['uuid'],$manifest['version'],$manifest['variants']['detail_960']['sha256']))continue;
                $identity=['resource'=>'stories.rescue','id'=>'wp:'.$state['post'],'attachment'=>(int)$id,'uuid'=>$manifest['uuid'],'version'=>$manifest['version'],'sha'=>$manifest['variants']['detail_960']['sha256'],'variant'=>'detail_960'];break;}
            self::check(is_array($identity));self::emit(['run'=>$run,'identity'=>$identity]);return;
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
try{NextCmsPhotoSaveFixture::run();}catch(Throwable $e){$phase=NextCmsPhotoSaveFixture::failurePhase();throw new RuntimeException('Next CMS photo-save fixture operation refused; preserve owned state'.($phase!==''?'; Owned thumbnail phase: '.$phase:''));}
