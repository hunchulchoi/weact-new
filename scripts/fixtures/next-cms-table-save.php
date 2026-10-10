<?php
declare(strict_types=1);

/** CP63 fixtures. Only two exact actor-owned drafts, their revisions/projections and one owned actor are removed; no storage is touched. */
final class NextCmsTableSaveFixture
{
    private const MARKER='_weact_next_cms_table_save_fixture';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned table-save fixture refused');}
    private static function emit(array $data): void {echo 'WEACT_NEXT_CMS_TABLE_SAVE_JSON='.json_encode($data,JSON_THROW_ON_ERROR)."\n";}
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
            'bodyHash'=>hash('sha256',$post->post_content),'featured'=>(int)get_post_meta($id,'_thumbnail_id',true),'snapshotHash'=>hash('sha256',serialize([$row,$revisions,$projection]))];
    }
    private static function owner(array $state,string $run,string $tag): void
    {
        global $wpdb;self::check(($state['run']??null)===$run && ($state['tag']??null)===$tag);
        if($state['user']){
            $user=get_userdata($state['user']);self::check($user instanceof WP_User && $user->user_login===$tag
                && $user->roles===['weact_client'] && get_user_meta($user->ID,self::MARKER,true)===$run);
        }
        if(!empty($state['legacy'])){
            $legacy=get_post($state['legacy']);self::check($legacy instanceof WP_Post && $legacy->post_type==='weact_story' && $legacy->post_status==='draft'
                && (int)$legacy->post_author===$state['user'] && $legacy->post_title===$tag.' legacy'
                && get_post_meta($legacy->ID,self::MARKER,true)===$run && get_post_meta($legacy->ID,'_weact_next_cms_fixture_run',true)===$run
                && get_post_meta($legacy->ID,'_weact_public_id',true)===$state['legacyPublicId']
                && hash('sha256',$legacy->post_content)===$state['legacyBodyHash']);
        }
        if(!$state['post'])return;
        $post=get_post($state['post']);self::check($post instanceof WP_Post && $post->post_type==='weact_story'
            && $post->post_status==='draft' && (int)$post->post_author===$state['user'] && $post->post_title===$tag.' draft'
            && get_post_meta($post->ID,self::MARKER,true)===$run && get_post_meta($post->ID,'_weact_next_cms_fixture_run',true)===$run
            && get_post_meta($post->ID,'_weact_public_id',true)===$state['publicId']);
        $wpdb->last_error='';$ids=$wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$state['publicId']));
        self::check($wpdb->last_error==='' && count($ids)===1 && (int)$ids[0]===$post->ID);
    }
    private static function legacySnapshot(array $state): string
    {
        global $wpdb;$id=$state['legacy'];clean_post_cache($id);wp_cache_delete($id,'post_meta');$wpdb->last_error='';
        $row=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID=%d",$id),ARRAY_A);
        $meta=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->postmeta} WHERE post_id=%d ORDER BY meta_id",$id),ARRAY_A);
        $revisions=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE post_type='revision' AND post_parent=%d ORDER BY ID",$id),ARRAY_A);
        $projection=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s ORDER BY id",$state['legacyPublicId']),ARRAY_A);
        self::check($wpdb->last_error==='');return hash('sha256',serialize([$row,$meta,$revisions,$projection]));
    }
    private static function restore(array &$state,string $key): void
    {
        wp_set_current_user(0);$overrides=$state['overrides'];
        foreach($overrides as$type=>$value){
            if($type==='policy')update_user_meta($state['user'],'_weact_client_permissions',wp_slash($value));
            elseif($type==='tokens')update_user_meta($state['user'],'session_tokens',wp_slash($value));
            elseif($type==='disabled'){if($value==='')delete_user_meta($state['user'],'_weact_client_disabled');else update_user_meta($state['user'],'_weact_client_disabled',$value);}
            else self::check(false);
        }
        $state['overrides']=[];self::persist($key,$state);clean_user_cache($state['user']);wp_cache_delete($state['user'],'user_meta');
    }
    private static function inline(DOMNode $node): string
    {
        if($node->nodeType===XML_TEXT_NODE)return htmlspecialchars($node->nodeValue,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8',true);
        self::check($node instanceof DOMElement && $node->attributes->length===0 && in_array($node->tagName,['strong','em','u','s','br'],true));
        if($node->tagName==='br'){self::check($node->childNodes->length===0);return '<br />';}
        $out='<'.$node->tagName.'>';foreach($node->childNodes as$child)$out.=self::inline($child);return $out.'</'.$node->tagName.'>';
    }
    private static function tables(array $state): array
    {
        $post=get_post($state['post']);self::check($post instanceof WP_Post);$out=[];
        foreach(parse_blocks($post->post_content)as$block){
            if(($block['blockName']??null)===null)continue;
            self::check(($block['blockName']??null)==='core/table' && ($block['attrs']??null)===['weactNextCms'=>1]
                && ($block['innerBlocks']??null)===[] && ($block['innerContent']??null)===[$block['innerHTML']]);
            $native=trim($block['innerHTML']);
            self::check(str_starts_with($native,'<figure class="wp-block-table"><table><tbody>') && str_ends_with($native,'</tbody></table></figure>') && !str_contains($native,'_wpnonce'));
            $doc=new DOMDocument();$previous=libxml_use_internal_errors(true);
            try{self::check($doc->loadHTML('<?xml encoding="UTF-8">'.$native,LIBXML_NONET));}
            finally{libxml_clear_errors();libxml_use_internal_errors($previous);}
            $tables=$doc->getElementsByTagName('table');self::check($tables->length===1);$body=$tables->item(0)->firstChild;
            self::check($body instanceof DOMElement && $body->tagName==='tbody' && $body->attributes->length===0 && $tables->item(0)->attributes->length===0 && $tables->item(0)->childNodes->length===1);$rows=[];
            foreach($body->childNodes as$row){self::check($row instanceof DOMElement && $row->tagName==='tr' && $row->attributes->length===0);$cells=[];
                foreach($row->childNodes as$cell){self::check($cell instanceof DOMElement && in_array($cell->tagName,['th','td'],true)
                    && $cell->attributes->length===2 && $cell->hasAttribute('colspan') && $cell->hasAttribute('rowspan')
                    && ctype_digit($cell->getAttribute('colspan')) && ctype_digit($cell->getAttribute('rowspan'))
                    && (int)$cell->getAttribute('colspan')>=1 && (int)$cell->getAttribute('colspan')<=20
                    && (int)$cell->getAttribute('rowspan')>=1 && (int)$cell->getAttribute('rowspan')<=20);
                    $inner='';self::check($cell->childNodes->length>0);foreach($cell->childNodes as$child){self::check($child instanceof DOMElement && $child->tagName==='p' && $child->attributes->length===0);$inner.='<p>';foreach($child->childNodes as$text)$inner.=self::inline($text);$inner.='</p>';}
                    $cells[]=['tag'=>$cell->tagName,'colspan'=>(int)$cell->getAttribute('colspan'),'rowspan'=>(int)$cell->getAttribute('rowspan'),'html'=>$inner,'text'=>$cell->textContent];
                }$rows[]=$cells;
            }
            self::check(count($rows)>=1 && count($rows)<=50);$occupied=[];$physical=0;$width=0;$canonical='<table><tbody>';
            foreach($rows as$y=>$cells){$x=0;$canonical.='<tr>';foreach($cells as$cell){
                while(isset($occupied[$y][$x]))$x++;self::check($x+$cell['colspan']<=20 && $y+$cell['rowspan']<=count($rows));
                for($dy=0;$dy<$cell['rowspan'];$dy++)for($dx=0;$dx<$cell['colspan'];$dx++){self::check(!isset($occupied[$y+$dy][$x+$dx]));$occupied[$y+$dy][$x+$dx]=true;}
                $x+=$cell['colspan'];$width=max($width,$x);$physical++;
                $canonical.='<'.$cell['tag'].' colspan="'.$cell['colspan'].'" rowspan="'.$cell['rowspan'].'">'.$cell['html'].'</'.$cell['tag'].'>';
            }$canonical.='</tr>';}
            self::check($physical<=1000 && $width>=1 && $width<=20);foreach($rows as$y=>$cells){self::check(count($occupied[$y]??[])===$width);for($x=0;$x<$width;$x++)self::check(isset($occupied[$y][$x]));}
            $canonical.='</tbody></table>';self::check($native==='<figure class="wp-block-table">'.$canonical.'</figure>');
            $out[]=['html'=>$canonical,'rows'=>$rows,'height'=>count($rows),'width'=>$width,'cells'=>$physical];
        }return $out;
    }
    private static function snapshot(array $state): string
    {
        $metadata=[];foreach(['_thumbnail_id','_weact_next_cms_original_snapshot','_weact_next_cms_mutation_receipts','_weact_next_cms_upload_receipts']as$key)$metadata[$key]=get_post_meta($state['post'],$key,true);
        global $wpdb;
        $revisionFeatured=$wpdb->get_results($wpdb->prepare("SELECT m.* FROM {$wpdb->postmeta} m INNER JOIN {$wpdb->posts} p ON p.ID=m.post_id WHERE p.post_type='revision' AND p.post_parent=%d AND m.meta_key='_weact_next_cms_revision_featured' ORDER BY m.meta_id",$state['post']),ARRAY_A);self::check($wpdb->last_error==='');
        return hash('sha256',serialize([self::ownerFingerprint($state),$metadata,$revisionFeatured]));
    }
    private static function inspect(array $state): void
    {
        global $wpdb;$post=get_post($state['post']);$tables=self::tables($state);$counter=(int)get_post_meta($post->ID,'_weact_next_cms_version',true);
        $expect=getenv('WEACT_NEXT_CMS_TABLE_SAVE_EXPECT');
        if(is_string($expect) && $expect!==''){
            self::check(strlen($expect)<65536);$expected=json_decode($expect,true,32,JSON_THROW_ON_ERROR);
            self::check(is_array($expected) && array_keys($expected)===['counter','tables'] && $expected['counter']===$counter && $expected['tables']===array_column($tables,'html'));
        }
        $revisions=wp_get_post_revisions($post->ID);$revisionHashes=array_map(static fn($revision)=>hash('sha256',$revision->post_content),array_values($revisions));
        $row=$wpdb->get_row($wpdb->prepare("SELECT title,body_html,publication_status FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$state['publicId']),ARRAY_A);
        self::check($wpdb->last_error==='' && $row && $row['title']===$post->post_title && $row['body_html']===$post->post_content && $row['publication_status']==='draft');
        $original=get_post_meta($post->ID,'_weact_next_cms_original_snapshot',true);
        if($counter>0)self::check(is_array($original) && ($original['version']??null)===2 && ($original['featuredId']??null)===0 && hash('sha256',$original['html'])===$state['fingerprint']['bodyHash']
            && in_array($state['fingerprint']['bodyHash'],$revisionHashes,true) && in_array(hash('sha256',$post->post_content),$revisionHashes,true));
        foreach($revisions as$revision){$featured=get_post_meta($revision->ID,'_weact_next_cms_revision_featured',true);if($featured!=='')self::check((string)$featured==='0');}
        self::check(self::legacySnapshot($state)===$state['legacySnapshot']);
        $attachments=$wpdb->get_col($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_author=%d AND post_type='attachment'",$state['user']));self::check($wpdb->last_error==='' && $attachments===[]);
        self::emit(['run'=>$state['run'],'counter'=>$counter,'version'=>\Weact\CmsBridge::version($post),'bodyHash'=>hash('sha256',$post->post_content),
            'originalBodyHash'=>$state['fingerprint']['bodyHash'],'revisionHashes'=>$revisionHashes,'revisionCount'=>count($revisionHashes),'projectionMatches'=>true,
            'snapshotHash'=>self::snapshot($state),'tables'=>$tables,'legacyUnchanged'=>true,'attachments'=>0,'s3Writes'=>0]);
    }
    private static function lateRace(array &$state,string $key,string $mode): void
    {
        global $wpdb;self::check($state['overrides']===[]);$before=self::snapshot($state);$featuredBefore=(int)get_post_meta($state['post'],'_thumbnail_id',true);$hits=0;$created=[];$revoked=false;$canonicalMatch=false;$thumbnailMatch=false;
        $expiry=time()+300;$token=WP_Session_Tokens::get_instance($state['user'])->create($expiry);
        $_COOKIE[LOGGED_IN_COOKIE]=wp_generate_auth_cookie($state['user'],$expiry,'logged_in',$token);wp_set_current_user($state['user']);
        $input=json_decode((string)getenv('WEACT_NEXT_CMS_TABLE_SAVE_INPUT'),true,32,JSON_THROW_ON_ERROR);
        self::check(is_array($input) && ($input['id']??null)==='wp:'.$state['post'] && ($input['resource']??null)==='stories.rescue'
            && ($input['title']??null)===$state['tag'].' draft' && ($input['intent']??null)==='draft');
        $plan=\Weact\CmsEditorBody::prepare($input['html'],get_post($state['post']),'stories.rescue',null);self::check(is_array($plan));
        $track=static function($id,$post)use($state,&$created){if($post instanceof WP_Post && $post->post_type==='revision' && (int)$post->post_parent===$state['post']){$created[]=(int)$id;get_post($id);}};
        add_action('wp_insert_post',$track,PHP_INT_MAX,2);
        $revoke=function($id,$post,$update)use(&$state,$key,$mode,&$hits,$wpdb,$plan,$input,&$revoked,&$canonicalMatch,&$thumbnailMatch):void{
            if($hits || $id!==$state['post'] || !$update || !$post instanceof WP_Post)return;
            $hits++;$canonicalMatch=$post->post_content===$plan['html'];
            $expectedFeatured=array_key_exists('featuredMedia',$input)?($input['featuredMedia']['attachment']??0):$state['fingerprint']['featured'];
            $thumbnailMatch=(int)get_post_meta($id,'_thumbnail_id',true)===$expectedFeatured;$meta=$mode==='late-token-race'?'session_tokens':'_weact_client_permissions';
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
        $thumbnailRestored=(int)get_post_meta($state['post'],'_thumbnail_id',true)===$featuredBefore;
        clean_post_cache($state['post']);wp_cache_delete($state['post'],'post_meta');$evicted=true;foreach($created as$id)if(get_post($id)!==null)$evicted=false;
        self::check(is_wp_error($result));
        self::emit(['run'=>$state['run'],'hits'=>$hits,'status'=>$result->get_error_data()['status']??null,'crossConnection'=>true,
            'thumbnailCacheRestored'=>$thumbnailRestored,'revoked'=>$revoked,'canonicalMatch'=>$canonicalMatch,'thumbnailMatch'=>$thumbnailMatch,'unchanged'=>self::snapshot($state)===$before,'rolledBackRevisionsEvicted'=>$evicted,'createdRevisions'=>count($created)]);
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
        self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_TABLE_SAVE_TEST_ALLOW')==='1'
            && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_'
            && getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture');
        $run=getenv('WEACT_NEXT_CMS_TABLE_SAVE_RUN');self::check(is_string($run) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run));
        $tag='nextcms_table_'.str_replace('-','',$run);$key='weact_'.$tag;$mode=getenv('WEACT_NEXT_CMS_TABLE_SAVE_MODE');
        if($mode==='create'){
            self::check(get_option($key,null)===null && !get_user_by('login',$tag));$sync=$wpdb->get_row("SELECT * FROM {$wpdb->options} WHERE option_name='weact_cms_sync_error'",ARRAY_A);
            self::check(!$sync || !maybe_unserialize($sync['option_value']));
            $state=['run'=>$run,'tag'=>$tag,'user'=>0,'post'=>0,'publicId'=>'','legacy'=>0,'legacyPublicId'=>'','legacyBodyHash'=>'','legacySnapshot'=>'','overrides'=>[],'fingerprint'=>[],'sync'=>$sync];self::persist($key,$state);
            $user=wp_insert_user(['user_login'=>$tag,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$tag.'@example.invalid','display_name'=>'Next 표 검증 운영자','role'=>'weact_client']);
            self::check(is_int($user) && $user>0);$state['user']=$user;update_user_meta($user,self::MARKER,$run);
            update_user_meta($user,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>true]]]);self::persist($key,$state);
            $post=wp_insert_post(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$user,'post_title'=>$tag.' draft','post_content'=>'<p>표 저장 이후에도 보존할 원문입니다.</p>'],true);
            self::check(is_int($post) && $post>0);$state['post']=$post;
            update_post_meta($post,self::MARKER,$run);update_post_meta($post,'_weact_next_cms_fixture_run',$run);update_post_meta($post,'_weact_board_tab','rescue');
            $state['publicId']=get_post_meta($post,'_weact_public_id',true);self::check(is_string($state['publicId']) && (bool)preg_match('/^[a-f0-9-]{36}$/D',$state['publicId']));
            $legacy=wp_insert_post(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$user,'post_title'=>$tag.' legacy',
                'post_content'=>'<!-- wp:table {"hasFixedLayout":true} --><figure class="wp-block-table"><table><thead><tr><th>이전 형식 표</th></tr></thead><tbody><tr><td>원문 보존</td></tr></tbody></table></figure><!-- /wp:table -->'],true);
            self::check(is_int($legacy) && $legacy>0);$state['legacy']=$legacy;
            update_post_meta($legacy,self::MARKER,$run);update_post_meta($legacy,'_weact_next_cms_fixture_run',$run);update_post_meta($legacy,'_weact_board_tab','rescue');
            $state['legacyPublicId']=get_post_meta($legacy,'_weact_public_id',true);self::check(is_string($state['legacyPublicId']) && (bool)preg_match('/^[a-f0-9-]{36}$/D',$state['legacyPublicId']));
            $state['legacyBodyHash']=hash('sha256',get_post($legacy)->post_content);$state['legacySnapshot']=self::legacySnapshot($state);
            self::persist($key,$state);
            $state['fingerprint']=self::ownerFingerprint($state);self::persist($key,$state);self::owner($state,$run,$tag);
            $expires=time()+1800;$token=WP_Session_Tokens::get_instance($user)->create($expires);
            self::emit(['run'=>$run,'user'=>$user,'post'=>$post,'title'=>$tag.' draft','publicId'=>$state['publicId'],'version'=>$state['fingerprint']['version'],
                'legacy'=>$state['legacy'],'legacyBodyHash'=>$state['legacyBodyHash'],'nativeEditCap'=>user_can($user,'edit_weact_contents'),'nativeUploadCap'=>user_can($user,'upload_files'),
                'cookieName'=>LOGGED_IN_COOKIE,'cookieValue'=>wp_generate_auth_cookie($user,$expires,'logged_in',$token)]);return;
        }
        $state=get_option($key,null);
        if($state===null && $mode==='cleanup'){self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);return;}
        self::check(is_array($state));self::owner($state,$run,$tag);
        if($mode==='restore'){self::restore($state,$key);self::emit(['run'=>$run,'restored'=>true]);return;}
        if($mode==='cleanup')self::restore($state,$key);
        self::check(!$state['post'] || self::ownerFingerprint($state)['counter']>=$state['fingerprint']['counter']);
        if($mode==='inspect'){self::inspect($state);return;}
        if(in_array($mode,['late-policy-race','late-token-race'],true)){self::lateRace($state,$key,$mode);return;}
        self::check($mode==='cleanup');$projections=[];
        foreach([$state['post']=>$state['publicId'],$state['legacy']=>$state['legacyPublicId']]as$ownedId=>$publicId){
            if(!$ownedId)continue;
            $rows=$wpdb->get_results($wpdb->prepare("SELECT id,public_id,author_ref,slug FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 2",$publicId),ARRAY_A);
            self::check($wpdb->last_error==='' && count($rows)<=1);$projection=$rows[0]??null;
            if($projection){self::check($projection['author_ref']==='wp:'.$state['user'] && $projection['slug']==='cms-'.$publicId);
                foreach(['animal_content','content_media','external_links','source_records']as$table)self::check(!$wpdb->get_var($wpdb->prepare("SELECT content_id FROM {$wpdb->prefix}weact_$table WHERE content_id=%d LIMIT 1",$projection['id'])) && $wpdb->last_error==='');
                $projections[]=$projection;
            }
        }
        if($state['user']){
            foreach($wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->posts} WHERE post_author=%d",$state['user']),ARRAY_A)as$row){
                $id=(int)$row['ID'];self::check(in_array($id,[$state['post'],$state['legacy']],true)
                    || ($row['post_type']==='revision' && in_array((int)$row['post_parent'],[$state['post'],$state['legacy']],true)));
            }self::check($wpdb->last_error==='');
        }
        wp_set_current_user(0);
        foreach([$state['post'],$state['legacy']]as$ownedId)if($ownedId)self::check((bool)wp_delete_post($ownedId,true) && !get_post($ownedId));
        foreach($projections as$projection)self::check($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$projection['id'],'public_id'=>$projection['public_id'],'author_ref'=>'wp:'.$state['user'],'slug'=>$projection['slug']])===1);
        if($state['user']){require_once ABSPATH.'wp-admin/includes/user.php';self::check((bool)wp_delete_user($state['user']) && !get_userdata($state['user']));}
        self::sync($state);
        if($state['user'])self::check(!$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_author=%d LIMIT 1",$state['user'])) && $wpdb->last_error==='');
        foreach([$state['publicId'],$state['legacyPublicId']]as$publicId)if($publicId!=='')self::check(!$wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 1",$publicId)) && $wpdb->last_error==='');
        self::check(delete_option($key) && get_option($key,null)===null);
        self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);
    }
}
try{NextCmsTableSaveFixture::run();}catch(Throwable $e){throw new RuntimeException('Next CMS table-save fixture operation refused; preserve owned state');}
