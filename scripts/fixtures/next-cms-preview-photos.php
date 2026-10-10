<?php
declare(strict_types=1);

/** CP112 borrowed derivatives are GET-only. Owned records only; cookies stay sealed. */
final class NextCmsPreviewPhotosFixture
{
    private static string $run='',$mode='',$phase='scope',$journal='';
    private static array $s3Urls=[];
    private const MARKER='_weact_next_cms_preview_photos_run';
    private const RESOURCE='stories.rescue';
    private const DENY=['weact_manage','weact_admin','edit_weact_contents','edit_others_weact_contents','edit_private_weact_contents',
        'edit_published_weact_contents','publish_weact_contents','read_private_weact_contents','delete_weact_contents','delete_others_weact_contents',
        'delete_private_weact_contents','delete_published_weact_contents','manage_options','edit_posts','edit_others_posts','edit_private_posts',
        'edit_published_posts','publish_posts','read_private_posts','delete_posts','delete_others_posts','delete_private_posts','delete_published_posts',
        'edit_pages','edit_others_pages','edit_private_pages','edit_published_pages','publish_pages','read_private_pages','delete_pages',
        'delete_others_pages','delete_private_pages','delete_published_pages','upload_files','edit_users','create_users','delete_users'];
    private const TABLES=['animals'=>'id','animal_state_events'=>'id','animal_media'=>'animal_id,asset_id','animal_content'=>'animal_id,content_id,relation',
        'external_links'=>'id','upload_sessions'=>'id','source_records'=>'id','media_assets'=>'id','media_variants'=>'id'];
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned preview photos refused');}
    private static function checked($v){global $wpdb;self::check($v!==false && ($wpdb->last_error??'')==='');return$v;}
    private static function count(string $q): int {global $wpdb;$v=self::checked($wpdb->get_var($q));self::check((is_string($v)||is_int($v)) && preg_match('/^(?:0|[1-9][0-9]*)$/D',(string)$v));return(int)$v;}
    private static function closed(): void {self::check(self::count('SELECT @@session.in_transaction')===0);}
    private static function login(int $i): string {return 'nextcms_preview_'.$i.'_'.str_replace('-','',self::$run);}
    private static function identity(int $i): string {$h=hash('sha256',self::$run.':cp112:'.$i);return substr($h,0,8).'-'.substr($h,8,4).'-4'.substr($h,13,3).'-8'.substr($h,17,3).'-'.substr($h,20,12);}
    private static function baseBody(int $i): string {return '<p>Owned synthetic photo preview '.($i+1).'</p>';}
    private static function body(int $i): string {
        $s=get_option(self::$journal,null);if(!is_array($s))return self::baseBody($i);
        $ids=[];foreach($s['media']??[]as$m)if($m['parentIndex']===$i && $m['id']>0)$ids[]=$m['id'];
        if(count($ids)!==2)return self::baseBody($i);$m=$s['manifest'];$v=$m['variants']['detail_960'];$post=$s['posts'][$i]['id'];
        $photo=static function(int $id)use($m,$v,$post):string{
            $attrs=['id'=>$id,'weactNextCms'=>1,'uuid'=>$m['uuid'],'version'=>$m['version'],'sha'=>$v['sha256']];
            $url='https://weact-new.devfor.link/wp-json/weact/v1/cms-media/'.$post.'/'.$id.'/'.$m['uuid'].'/v'.$m['version'].'/'.$v['sha256'].'/detail_960.webp';
            $figure='<figure class="wp-block-image"><img src="'.$url.'" alt="소유 사진 미리보기" class="wp-image-'.$id.'" /><figcaption>저장된 구조 현장 설명</figcaption></figure>';
            return serialize_block(['blockName'=>'core/image','attrs'=>$attrs,'innerBlocks'=>[],'innerHTML'=>"\n".$figure."\n",'innerContent'=>["\n".$figure."\n"]]);
        };
        return self::baseBody($i).$photo($ids[0]).'<!-- wp:gallery {"weactNextCms":1} -->'."\n".'<figure class="wp-block-gallery has-nested-images">'.$photo($ids[0]).$photo($ids[1]).'</figure>'."\n".'<!-- /wp:gallery -->';
    }
    private static function policy(): array {return['version'=>1,'resources'=>[self::RESOURCE=>['view'=>true,'create'=>false,'edit'=>false,'publish'=>false,'delete'=>false]]];}
    private static function environment(array $e): string {
        self::check(($e['stage']??null)===true && ($e['prefix']??null)==='weactnew_' && ($e['scope']??null)==='weact-new' && ($e['writeScope']??null)==='disabled'
            && ($e['bridge']??null)==='1' && ($e['worker']??null)==='0' && ($e['url']??null)==='https://weact-new.devfor.link/');
        if(($e['remote']??false)===true && ($e['internal']??false)===false && is_string($e['db']??null) && preg_match('/^stage\.devfor\.link(?::[0-9]{1,5})?$/D',$e['db'])
            && is_string($e['s3']??null) && parse_url($e['s3'],PHP_URL_HOST)==='stage.devfor.link')return'remote';
        if(($e['internal']??false)===true && ($e['remote']??false)===false && in_array($e['db']??null,['mariadb','mariadb:3306'],true) && ($e['s3']??null)==='http://minio:9000')return'internal';
        throw new RuntimeException('Owned preview photos refused');
    }
    private static function configure(string $mode,?string $requested=null): void {
        global $wpdb;$run=getenv('WEACT_NEXT_CMS_PREVIEW_PHOTOS_RUN');self::check(is_string($run) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)
            && ($requested===null || $requested===$run) && in_array($mode,['setup','verify','session','cleanup'],true)
            && getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_PREVIEW_PHOTOS_ALLOW')==='1');
        self::$run=$run;self::$mode=$mode;self::$journal='weact_next_preview_photos_'.str_replace('-','',$run);
        self::environment(['stage'=>wp_get_environment_type()==='staging','prefix'=>$wpdb->prefix,'scope'=>getenv('WEACT_DATA_SCOPE'),
            'writeScope'=>getenv('WEACT_NEXT_CMS_WRITE_SCOPE'),'bridge'=>getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED'),'worker'=>getenv('WEACT_WORKER_ENABLED'),'url'=>home_url('/'),
            'db'=>getenv('WORDPRESS_DB_HOST'),'s3'=>getenv('WEACT_S3_ENDPOINT'),'remote'=>getenv('WEACT_STAGE_REMOTE_DB_PILOT_ALLOW')==='1',
            'internal'=>getenv('WEACT_STAGE_INTERNAL_PILOT_ALLOW')==='1']);
        self::check(class_exists(Weact\CmsDemoScope::class) && class_exists(Weact\CmsBridge::class));
    }
    private static function clear(): void {foreach([self::$journal,'alloptions','notoptions']as$k)wp_cache_delete($k,'options');}
    private static function persist(array $s): void {self::clear();self::checked(update_option(self::$journal,$s,false));self::clear();self::check(get_option(self::$journal,null)===$s);}
    private static function fresh(int $id): void {clean_user_cache($id);wp_cache_delete($id,'user_meta');wp_set_current_user(0);}
    private static function seal(string $cookie): string {$nonce=random_bytes(12);$tag='';$v=openssl_encrypt($cookie,'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,$nonce,$tag,self::$run,16);self::check(is_string($v) && strlen($tag)===16);return base64_encode($nonce.$tag.$v);}
    private static function unseal(string $v): string {$raw=base64_decode($v,true);self::check(is_string($raw) && strlen($raw)>28);$cookie=openssl_decrypt(substr($raw,28),'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,substr($raw,0,12),substr($raw,12,16),self::$run);self::check(is_string($cookie));return$cookie;}
    private static function state(): ?array {
        self::clear();$s=get_option(self::$journal,null);if($s===null)return null;
        self::check(is_array($s) && array_keys($s)===['run','expiresAt','actors','posts','customer','customerContent','customerNative','source','sourceHash','manifest','media'] && $s['run']===self::$run && is_int($s['expiresAt'])
            && is_array($s['actors']) && array_is_list($s['actors']) && count($s['actors'])===2 && is_array($s['posts']) && array_is_list($s['posts']) && count($s['posts'])===4);
        foreach($s['actors']as$a)self::check(is_array($a) && array_keys($a)===['id','tokenHash','sealedCookie'] && is_int($a['id']) && $a['id']>=0
            && ($a['tokenHash']===null || is_string($a['tokenHash']) && preg_match('/^[a-f0-9]{64}$/D',$a['tokenHash'])) && ($a['sealedCookie']===null || is_string($a['sealedCookie'])));
        $actorIds=array_filter(array_column($s['actors'],'id'));self::check(count(array_unique($actorIds))===count($actorIds));$ids=[];foreach($s['posts']as$i=>$p){self::check(is_array($p) && array_keys($p)===['id','uuid','slug','title','actorIndex'] && is_int($p['id']) && $p['id']>=0
            && $p['uuid']===self::identity($i) && $p['actorIndex']===intdiv($i,2) && $p['slug']===self::login(intdiv($i,2)).'-'.($i+1) && $p['title']==='합성 사진 미리보기 '.($i+1));if($p['id'])$ids[]=$p['id'];}
        self::check(count(array_unique($ids))===count($ids) && is_array($s['customer']) && is_array($s['customerContent']) && is_array($s['customerNative']) && is_int($s['source']) && $s['source']>0 && is_string($s['sourceHash']) && preg_match('/^[a-f0-9]{64}$/D',$s['sourceHash']) && is_array($s['manifest']) && is_array($s['media']) && array_is_list($s['media']) && count($s['media'])===8);
        $source=get_post($s['source']);self::check($source instanceof WP_Post && $source->post_type==='attachment' && get_post_meta($s['source'],Weact\CmsMedia::META,true)===$s['manifest']);
        $mediaIds=[];foreach($s['media']as$i=>$m){self::check(is_array($m) && array_keys($m)===['id','parentIndex','kind'] && is_int($m['id']) && $m['id']>=0 && $m['parentIndex']===intdiv($i,2) && $m['kind']===$i%2 && $m['id']!==$s['source']);if($m['id'])$mediaIds[]=$m['id'];}
        self::check(count(array_unique($mediaIds))===count($mediaIds) && !array_intersect($ids,$mediaIds));return$s;
    }
    private static function scope(array $s,int $index): array {$actorIds=array_filter(array_column($s['actors'],'id'));self::check(count(array_unique($actorIds))===count($actorIds));$ids=[];foreach($s['posts']as$p)if($p['actorIndex']===$index){self::check($p['id']>0);$ids[(string)$p['id']]=$p['uuid'];}
        return['version'=>1,'actor'=>$s['actors'][$index]['id'],'run'=>self::$run,'expiresAt'=>$s['expiresAt'],'resources'=>[self::RESOURCE=>$ids]];}
    private static function user(array $s,int $i,bool $ready=false): ?WP_User {
        global $wpdb;$u=get_user_by('login',self::login($i));if(!$u){self::check($s['actors'][$i]['id']===0 || !get_userdata($s['actors'][$i]['id']));return null;}self::fresh((int)$u->ID);$u=get_userdata($u->ID);
        self::check($u instanceof WP_User && ($s['actors'][$i]['id']===0 || (int)$u->ID===$s['actors'][$i]['id']) && $u->user_login===self::login($i)
            && $u->user_email===self::login($i).'@example.invalid' && $u->display_name==='합성 사진 미리보기 계정 '.($i+1) && $u->roles===['weact_client'] && get_user_meta($u->ID,self::MARKER,false)===[self::$run]);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_assets WHERE uploaded_by_ref=%s",'wp:'.$u->ID))===0);
        $markers=self::checked($wpdb->get_col($wpdb->prepare("SELECT user_id FROM {$wpdb->usermeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run)));
        self::check(is_array($markers) && count($markers)<=2);foreach($markers as$id)self::check(in_array((int)$id,[$s['actors'][0]['id'],$s['actors'][1]['id'],(int)$u->ID],true));
        $all=get_user_meta($u->ID);foreach(array_keys($all)as$key)self::check(!str_starts_with($key,'_weact_next_cms_fixture_') && !in_array($key,['_weact_next_popup_fixture_grant','_weact_next_schedule_fixture_grant','_weact_next_animal_name_grant'],true));
        if($ready){self::check(get_user_meta($u->ID,'_weact_client_permissions',false)===[self::policy()] && get_user_meta($u->ID,Weact\CmsDemoScope::META,false)===[self::scope($s,$i)]);
            foreach(self::DENY as$cap)self::check(array_key_exists($cap,$u->caps) && $u->caps[$cap]===false && !user_can($u,$cap));
            foreach($u->allcaps as$cap=>$allowed)self::check(!$allowed || in_array($cap,['read','weact_client'],true));self::check(user_can($u,'read'));}
        return$u;
    }
    private static function posts(array &$s): array {
        global $wpdb;$out=[];foreach($s['posts']as$i=>&$p){$rows=self::checked($wpdb->get_col($wpdb->prepare("SELECT p.ID FROM {$wpdb->posts} p JOIN {$wpdb->postmeta} m ON m.post_id=p.ID WHERE BINARY m.meta_key=%s AND BINARY m.meta_value=%s AND p.post_name=%s ORDER BY p.ID",self::MARKER,self::$run,$p['slug'])));self::check(is_array($rows) && count($rows)<=1);
            if(!$rows){self::check($p['id']===0 || self::$mode==='cleanup' && !get_post($p['id']));if($p['id']>0)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_parent=%d",$p['id']))===0);continue;}$id=(int)$rows[0];$u=self::user($s,$p['actorIndex']);self::check($u instanceof WP_User && ($p['id']===0 || $p['id']===$id));clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);
            self::check($post instanceof WP_Post && (int)$post->post_author===(int)$u->ID && $post->post_type==='weact_story' && $post->post_status==='draft' && $post->post_password===''
                && $post->post_name===$p['slug'] && $post->post_title===$p['title'] && in_array($post->post_content,[self::body($i),self::baseBody($i)],true) && get_post_meta($id,self::MARKER,false)===[self::$run]
                && in_array(get_post_meta($id,'_weact_next_cms_fixture_run',false),[[],[self::$run]],true) && get_post_meta($id,'_weact_public_id',false)===[$p['uuid']] && get_post_meta($id,'_weact_board_tab',false)===['rescue']);
            self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE BINARY meta_key='_weact_public_id' AND BINARY meta_value=%s",$p['uuid']))===1);
            if(!$p['id']){$p['id']=$id;self::persist($s);}$out[$id]=$post;
        }unset($p);
        foreach([0,1]as$i){$u=self::user($s,$i);if(!$u)continue;$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->posts} WHERE post_author=%d",$u->ID),ARRAY_A));self::check(is_array($rows));
            foreach($rows as$r)self::check(isset($out[(int)$r['ID']]) || $r['post_type']==='revision' && isset($out[(int)$r['post_parent']]) || $r['post_type']==='attachment' && in_array((int)$r['ID'],array_column($s['media'],'id'),true));}
        foreach($out as$id=>$parent){$children=self::checked($wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_author,post_title,post_content FROM {$wpdb->posts} WHERE post_parent=%d",$id),ARRAY_A));self::check(is_array($children));
            foreach($children as$child)self::check((int)$child['post_author']===(int)$parent->post_author && ($child['post_type']==='attachment' && in_array((int)$child['ID'],array_column($s['media'],'id'),true) || $child['post_type']==='revision' && $child['post_title']===$parent->post_title && in_array($child['post_content'],[$parent->post_content,self::baseBody(array_search($id,array_column($s['posts'],'id'),true))],true)));}
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===count($out)+count(array_filter(array_column($s['media'],'id'),static fn($id)=>get_post($id)!==null)));return$out;
    }
    private static function hashRows(string $sql): array {global $wpdb;$h=hash_init('sha256');$offset=0;$count=0;do{$rows=self::checked($wpdb->get_results($sql." LIMIT 500 OFFSET $offset",ARRAY_A));self::check(is_array($rows));foreach($rows as$r){hash_update($h,json_encode($r,JSON_THROW_ON_ERROR)."\n");++$count;}$offset+=500;}while(count($rows)===500);return['count'=>$count,'sha256'=>hash_final($h)];}
    private static function customer(): array {global $wpdb;$out=[];foreach(self::TABLES as$t=>$order)$out[$t]=self::hashRows("SELECT * FROM {$wpdb->prefix}weact_{$t} ORDER BY $order");return$out;}
    private static function customerContent(): array {global $wpdb;$where=$wpdb->prepare(' WHERE public_id NOT IN (%s,%s,%s,%s)',self::identity(0),self::identity(1),self::identity(2),self::identity(3));return self::hashRows("SELECT * FROM {$wpdb->prefix}weact_contents$where ORDER BY id");}
    private static function conservation(array $s): array {self::check(self::customer()===$s['customer'] && self::customerContent()===$s['customerContent'] && self::customerNative($s)===$s['customerNative'] && self::sourceHash($s['source'])===$s['sourceHash']);return['customer'=>$s['customer'],'customerContent'=>$s['customerContent'],'customerNative'=>$s['customerNative'],'sourceUnchanged'=>true];}
    private static function sourceHash(int $id): string {global $wpdb;return hash('sha256',serialize([self::checked($wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID=%d",$id),ARRAY_A)),self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->postmeta} WHERE post_id=%d ORDER BY meta_id",$id),ARRAY_A))]));}
    private static function customerNative(array $s): array {global $wpdb;$ids=array_filter(array_column($s['actors'],'id'));$where=$ids?' WHERE post_author NOT IN ('.implode(',',array_map('intval',$ids)).')':'';
        return ['posts'=>self::hashRows("SELECT * FROM {$wpdb->posts}$where ORDER BY ID"),'meta'=>self::hashRows("SELECT * FROM {$wpdb->postmeta} WHERE post_id NOT IN (SELECT ID FROM {$wpdb->posts}".($ids?' WHERE post_author IN ('.implode(',',array_map('intval',$ids)).')':' WHERE 1=0').") ORDER BY meta_id")];}
    private static function validateObjects(array $manifest): void {$store=new Weact\Storage();foreach(['card_320','detail_640','detail_960','detail_1600']as$name){$v=$manifest['variants'][$name];self::check(is_int($v['bytes']) && $v['bytes']>=12 && $v['bytes']<=20971520 && is_int($v['width']) && is_int($v['height']) && $v['width']>=1 && $v['height']>=1 && $v['height']<=16384 && $v['width']*$v['height']<=40000000 && ($name!=='detail_960' || $v['width']<=960));
        $url=rtrim((string)getenv('WEACT_S3_ENDPOINT'),'/').'/'.getenv('WEACT_S3_BUCKET_DERIVATIVES').'/'.implode('/',array_map('rawurlencode',explode('/',getenv('WEACT_S3_KEY_PREFIX').$v['key'])));self::$s3Urls[$url]=true;$bytes=$store->get('derivatives',$v['key']);$info=getimagesizefromstring($bytes);self::check(strlen($bytes)===$v['bytes'] && hash('sha256',$bytes)===$v['sha256'] && $info && $info[0]===$v['width'] && $info[1]===$v['height'] && (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes)==='image/webp');}}
    private static function borrow(): array {global $wpdb;self::$phase='source-unavailable';$ids=self::checked($wpdb->get_col($wpdb->prepare("SELECT p.ID FROM {$wpdb->posts} p JOIN {$wpdb->postmeta} m ON m.post_id=p.ID WHERE p.post_type='attachment' AND p.post_status<>'trash' AND m.meta_key=%s ORDER BY p.ID DESC LIMIT 40",Weact\CmsMedia::META)));$media=new Weact\CmsMedia();foreach($ids as$id){$id=(int)$id;if(get_post_meta($id,'_weact_cms_media_fenced',true)!=='' || !$media->metadata([],$id))continue;$m=get_post_meta($id,Weact\CmsMedia::META,true);self::check(is_array($m));self::validateObjects($m);return[$id,$m];}throw new RuntimeException('No existing supported source');}
    private static function offloadCallbacks(bool $remove): array {global $wp_filter;$found=[];foreach(($wp_filter['add_attachment']->callbacks??[])as$priority=>$entries)foreach($entries as$entry){$callback=$entry['function'];if(is_array($callback) && ($callback[0]??null) instanceof Weact\CmsMedia && ($callback[1]??null)==='offload'){$found[]=[$callback,(int)$priority,(int)$entry['accepted_args']];if($remove)self::check(remove_action('add_attachment',$callback,(int)$priority));}}self::check(count($found)>0);return$found;}
    private static function network($pre,array $args,string $url) {return strtoupper($args['method']??'GET')==='GET' && isset(self::$s3Urls[$url])?$pre:new WP_Error('preview_no_network','Owned preview permits borrowed derivative GET only');}
    private static function media(array &$s): void {global $wpdb;foreach($s['media']as$index=>$row){$p=$s['posts'][$row['parentIndex']];if(!$p['id']){self::check($row['id']===0);continue;}$title=$p['slug'].'-photo-'.$row['kind'];$ids=self::checked($wpdb->get_col($wpdb->prepare("SELECT p.ID FROM {$wpdb->posts} p JOIN {$wpdb->postmeta} m ON m.post_id=p.ID WHERE p.post_type='attachment' AND p.post_parent=%d AND p.post_title=%s AND BINARY m.meta_key=%s AND BINARY m.meta_value=%s",$p['id'],$title,self::MARKER,self::$run)));self::check(count($ids)<=1);if(!$ids){self::check(!$row['id'] || self::$mode==='cleanup' && !get_post($row['id']));continue;}$id=(int)$ids[0];self::check(!$row['id'] || $row['id']===$id);$post=get_post($id);self::check($post instanceof WP_Post && (int)$post->post_author===$s['actors'][$p['actorIndex']]['id'] && $post->post_status==='inherit' && get_post_meta($id,self::MARKER,false)===[self::$run] && get_post_meta($id,Weact\CmsMedia::META,false)===[$s['manifest']] && get_post_meta($id,'_wp_attached_file',true)==='weact-cms-private/'.$s['manifest']['uuid'].'/v'.$s['manifest']['version'].'/detail_1600.webp');if(!$row['id']){$s['media'][$index]['id']=$id;self::persist($s);}}}
    private static function setup(): array {
        global $wpdb;self::$phase='setup-preflight';self::closed();self::check(self::state()===null);$role=get_role('weact_client');self::check($role!==null);$caps=$role->capabilities;ksort($caps);self::check($caps===['read'=>true,'weact_manage'=>true]);
        foreach([0,1]as$i)self::check(!get_user_by('login',self::login($i)));self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0);
        $s=['run'=>self::$run,'expiresAt'=>time()+3600,'actors'=>[['id'=>0,'tokenHash'=>null,'sealedCookie'=>null],['id'=>0,'tokenHash'=>null,'sealedCookie'=>null]],'posts'=>[],'customer'=>self::customer(),'customerContent'=>self::customerContent(),'customerNative'=>[],'source'=>0,'sourceHash'=>'','manifest'=>[],'media'=>[]];
        $s['customerNative']=self::customerNative($s);[$s['source'],$s['manifest']]=self::borrow();$s['sourceHash']=self::sourceHash($s['source']);
        for($i=0;$i<4;$i++)for($kind=0;$kind<2;$kind++)$s['media'][]=['id'=>0,'parentIndex'=>$i,'kind'=>$kind];
        for($i=0;$i<4;$i++){$s['posts'][]=['id'=>0,'uuid'=>self::identity($i),'slug'=>self::login(intdiv($i,2)).'-'.($i+1),'title'=>'합성 사진 미리보기 '.($i+1),'actorIndex'=>intdiv($i,2)];
            self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_name=%s",$s['posts'][$i]['slug']))===0 && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE BINARY meta_key='_weact_public_id' AND BINARY meta_value=%s",self::identity($i)))===0
                && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",self::identity($i)))===0);}
        self::check(add_option(self::$journal,$s,'',false));self::check(self::state()===$s);
        foreach([0,1]as$i){self::$phase='setup-account';$id=wp_insert_user(['user_login'=>self::login($i),'user_pass'=>wp_generate_password(48,true,true),'user_email'=>self::login($i).'@example.invalid',
                'display_name'=>'합성 사진 미리보기 계정 '.($i+1),'role'=>'weact_client','meta_input'=>[self::MARKER=>self::$run]]);self::check(is_int($id) && $id>0);$s['actors'][$i]['id']=$id;self::persist($s);
            $u=self::user($s,$i);self::check($u instanceof WP_User);foreach(self::DENY as$cap)$u->add_cap($cap,false);self::fresh($id);
        }
        self::$phase='setup-posts';foreach($s['posts']as$i=>$p){$id=wp_insert_post(['post_type'=>'weact_story','post_author'=>$s['actors'][$p['actorIndex']]['id'],'post_name'=>$p['slug'],'post_title'=>$p['title'],'post_status'=>'draft','post_content'=>self::body($i),
                'meta_input'=>[self::MARKER=>self::$run,'_weact_public_id'=>$p['uuid'],'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story']],true);self::check(is_int($id) && $id>0);$s['posts'][$i]['id']=$id;self::persist($s);}
        self::$phase='setup-media';$media=new Weact\CmsMedia();$callbacks=self::offloadCallbacks(true);
        try{foreach($s['media']as$index=>$row){$parent=$s['posts'][$row['parentIndex']];$private='weact-cms-private/'.$s['manifest']['uuid'].'/v'.$s['manifest']['version'].'/detail_1600.webp';
            $id=wp_insert_attachment(['post_status'=>'inherit','post_parent'=>$parent['id'],'post_author'=>$s['actors'][$parent['actorIndex']]['id'],'post_title'=>$parent['slug'].'-photo-'.$row['kind'],
                'post_excerpt'=>'라이브러리 설명','post_mime_type'=>'image/webp','meta_input'=>[self::MARKER=>self::$run,Weact\CmsMedia::META=>$s['manifest'],'_wp_attached_file'=>$private,'_wp_attachment_image_alt'=>'소유 사진 미리보기']],'',$parent['id'],true);
            self::check(is_int($id) && $id>0);$s['media'][$index]['id']=$id;self::persist($s);wp_update_attachment_metadata($id,$media->metadata([],$id));
        }}finally{foreach($callbacks as[$callback,$priority,$args])add_action('add_attachment',$callback,$priority,$args);}
        foreach($s['posts']as$i=>$p){wp_set_current_user($s['actors'][$p['actorIndex']]['id']);self::check(wp_update_post(wp_slash(['ID'=>$p['id'],'post_content'=>self::body($i)]),true)===$p['id']);self::check(add_post_meta($p['id'],'_weact_next_cms_fixture_run',self::$run,true)!==false);wp_set_current_user(0);}
        self::media($s);
        foreach([0,1]as$i){self::$phase='setup-session';$id=$s['actors'][$i]['id'];self::checked(update_user_meta($id,'_weact_client_permissions',self::policy()));self::checked(update_user_meta($id,Weact\CmsDemoScope::META,self::scope($s,$i)));
            $token=WP_Session_Tokens::get_instance($id)->create($s['expiresAt']);$s['actors'][$i]['tokenHash']=hash('sha256',$token);$s['actors'][$i]['sealedCookie']=self::seal(wp_generate_auth_cookie($id,$s['expiresAt'],'logged_in',$token));self::persist($s);self::check(self::user($s,$i,true) instanceof WP_User);}
        self::check(count(self::posts($s))===4);$metadata=['userMeta'=>self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE user_id IN (%d,%d)",$s['actors'][0]['id'],$s['actors'][1]['id'])),'postMeta'=>self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE post_id IN (%d,%d,%d,%d)",...array_column($s['posts'],'id'))),'projections'=>self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE public_id IN (%s,%s,%s,%s)",...array_column($s['posts'],'uuid')))];self::closed();return self::conservation($s)+['accounts'=>2,'posts'=>4,'attachments'=>8,'sessions'=>2,'s3Gets'=>4,'s3Writes'=>0,'fixtureMetadataRows'=>$metadata,'transactionClosed'=>true];
    }
    private static function authenticate(array $s,int $i): string {self::check($s['expiresAt']>time() && $s['expiresAt']<=time()+86400);$u=self::user($s,$i,true);self::check($u instanceof WP_User && is_string($s['actors'][$i]['sealedCookie']));
        $cookie=self::unseal($s['actors'][$i]['sealedCookie']);self::check(wp_validate_auth_cookie($cookie,'logged_in')===$u->ID);$parts=wp_parse_auth_cookie($cookie,'logged_in');self::check(($parts['expiration']??null)===(string)$s['expiresAt'] && is_string($parts['token']??null) && hash('sha256',$parts['token'])===$s['actors'][$i]['tokenHash']);$tokens=get_user_meta($u->ID,'session_tokens',false);self::check(count($tokens)===1 && is_array($tokens[0]) && array_keys($tokens[0])===[$s['actors'][$i]['tokenHash']] && ($tokens[0][$s['actors'][$i]['tokenHash']]['expiration']??null)===$s['expiresAt']);
        $_COOKIE[LOGGED_IN_COOKIE]=$cookie;self::fresh($u->ID);self::check(is_array(Weact\CmsBridge::session()));return$cookie;}
    private static function fingerprint(array $s): string {global $wpdb;$out=[];foreach($s['posts']as$p){$out[]=self::checked($wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID=%d",$p['id']),ARRAY_A));$out[]=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->postmeta} WHERE post_id=%d ORDER BY meta_id",$p['id']),ARRAY_A));}
        foreach($s['media']as$m)if($m['id']){$out[]=self::checked($wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID=%d",$m['id']),ARRAY_A));$out[]=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->postmeta} WHERE post_id=%d ORDER BY meta_id",$m['id']),ARRAY_A));}
        foreach($s['actors']as$a){self::fresh($a['id']);$out[]=get_user_meta($a['id']);}return hash('sha256',serialize($out));}
    private static function error($v,int $status): void {self::check($v instanceof WP_Error && ($v->get_error_data()['status']??null)===$status);}
    private static function verify(): array {
        self::$phase='verify-preflight';$s=self::state();self::check(is_array($s) && count(self::posts($s))===4);self::closed();self::media($s);self::validateObjects($s['manifest']);$before=self::fingerprint($s);
        foreach([0,1]as$i){self::$phase='verify-isolation';self::authenticate($s,$i);$work=Weact\CmsBridge::workspace();self::check(is_array($work) && $work['writesEnabled']===false && array_column($work['resources'],'id')===[self::RESOURCE]
                && $work['resources'][0]['operations']===['view'=>true,'create'=>false,'edit'=>false,'delete'=>false]);
            $page=Weact\CmsBridge::items(['resource'=>self::RESOURCE,'status'=>'all','page'=>1,'perPage'=>20]);$expected=[];foreach($s['posts']as$p)if($p['actorIndex']===$i)$expected[]='wp:'.$p['id'];
            self::check(is_array($page) && $page['total']===2 && count($page['items'])===2);$actual=array_column($page['items'],'id');sort($actual);sort($expected);self::check($actual===$expected);
            foreach($page['items']as$row)self::check($row['operations']===['view'=>true,'create'=>false,'edit'=>false,'delete'=>false] && $row['status']==='draft');
            foreach($s['posts']as$p){$v=Weact\CmsBridge::postFor(self::RESOURCE,$p['id']);if($p['actorIndex']===$i){self::check($v instanceof WP_Post);$detail=Weact\CmsBridge::detail(['resource'=>self::RESOURCE,'id'=>(string)$p['id'],'format'=>'canonical']);self::check(is_array($detail) && $detail['html']===self::body(array_search($p,$s['posts'],true)) && $detail['operations']['edit']===false);self::error(Weact\CmsBridge::postFor(self::RESOURCE,$p['id'],'edit'),403);}else self::error($v,404);}
            self::error(Weact\DomainAnimalBridge::session(),403);self::error(Weact\CmsBridge::managementSession('popups'),403);self::error(Weact\CmsBridge::managementSession('schedules'),403);
            $original=self::scope($s,$i);self::checked(update_user_meta($s['actors'][$i]['id'],Weact\CmsDemoScope::META,array_replace($original,['expiresAt'=>1])));self::fresh($s['actors'][$i]['id']);
            try{self::error(Weact\CmsBridge::session(),403);}
            finally{self::checked(update_user_meta($s['actors'][$i]['id'],Weact\CmsDemoScope::META,$original));self::fresh($s['actors'][$i]['id']);}
            self::authenticate($s,$i);
        }
        self::check(self::fingerprint($s)===$before);self::closed();return self::conservation($s)+['isolatedActors'=>2,'visiblePerActor'=>2,'otherActorDenied'=>true,'expiredScopeDenied'=>true,'domainDenied'=>true,'managementDenied'=>true,'writeOperationsDisabled'=>true,'fixtureUnchanged'=>true,'fixtureScopeMetadataWrites'=>4,'s3Gets'=>4,'s3Writes'=>0,'transactionClosed'=>true];
    }
    private static function sessions(): array {$s=self::state();self::check(is_array($s) && count(self::posts($s))===4);$out=[];foreach([0,1]as$i){self::authenticate($s,$i);$documents=[];foreach($s['posts']as$p)if($p['actorIndex']===$i){$d=Weact\CmsBridge::detail(['resource'=>self::RESOURCE,'id'=>(string)$p['id'],'format'=>'canonical']);self::check(is_array($d));$photos=[];foreach($s['media']as$m)if($s['posts'][$m['parentIndex']]['id']===$p['id']){$v=$s['manifest']['variants']['detail_960'];$photos[]=['attachment'=>$m['id'],'uuid'=>$s['manifest']['uuid'],'assetVersion'=>$s['manifest']['version'],'sha'=>$v['sha256'],'width'=>$v['width'],'height'=>$v['height'],'byteSize'=>$v['bytes'],'alt'=>'소유 사진 미리보기'];}$documents[]=['id'=>'wp:'.$p['id'],'resource'=>self::RESOURCE,'version'=>$d['version'],'title'=>$p['title'],'photos'=>$photos];}$out[]=['actor'=>$s['actors'][$i]['id'],'cookieName'=>LOGGED_IN_COOKIE,'expiresAt'=>$s['expiresAt'],'sealedCookie'=>$s['actors'][$i]['sealedCookie'],'documents'=>$documents];}return self::conservation($s)+['sessions'=>$out];}
    /** Trusted remote PHP caller captures the RETURN value in RAM; never echo/log it. */
    public static function openSession(string $run,int $actor,string $sealed): string {self::configure('session',$run);$s=self::state();self::check(is_array($s) && count(self::posts($s))===4);foreach([0,1]as$i)if($s['actors'][$i]['id']===$actor){self::check(hash_equals($s['actors'][$i]['sealedCookie'],$sealed));return self::authenticate($s,$i);}throw new RuntimeException('Owned preview photos refused');}
    private static function cleanup(): array {
        global $wpdb;self::$phase='cleanup-preflight';self::closed();$s=self::state();if($s===null){foreach([0,1]as$i)self::check(!get_user_by('login',self::login($i)));self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0);foreach([0,1,2,3]as$i)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",self::identity($i)))===0 && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE BINARY meta_key='_weact_public_id' AND BINARY meta_value=%s",self::identity($i)))===0);self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0);return['customer'=>self::customer(),'customerContent'=>self::customerContent(),'customerNative'=>self::customerNative(['actors'=>[]]),'sourceUnchanged'=>true,'residual'=>array_fill_keys(['users','posts','attachments','revisions','projections','sessions','journals'],0),'transactionClosed'=>true];}
        self::media($s);$posts=self::posts($s);$projections=[];foreach($s['posts']as$p){$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 2",$p['uuid']),ARRAY_A));self::check(is_array($rows) && count($rows)<=1);
            foreach($rows as$r){self::check($r['author_ref']==='wp:'.$s['actors'][$p['actorIndex']]['id'] && $r['slug']==='cms-'.$p['uuid'] && $r['title']===$p['title'] && in_array($r['body_html'],[self::body(array_search($p,$s['posts'],true)),self::baseBody(array_search($p,$s['posts'],true))],true) && $r['publication_status']==='draft');
                foreach(['animal_content','content_media','external_links','source_records']as$t)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_{$t} WHERE content_id=%d",$r['id']))===0);$projections[]=$r;}}
        self::conservation($s);self::$phase='cleanup-posts';wp_set_current_user(0);foreach($s['media']as$m)if($m['id'] && get_post($m['id']))self::check(wp_delete_attachment($m['id'],true) instanceof WP_Post && !get_post($m['id']));foreach($posts as$id=>$p){self::check(wp_delete_post($id,true) instanceof WP_Post && !get_post($id));self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE ID=%d OR post_parent=%d",$id,$id))===0);}
        foreach($projections as$r)self::check(self::checked($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$r['id'],'public_id'=>$r['public_id'],'author_ref'=>$r['author_ref'],'slug'=>$r['slug']]))===1);
        self::$phase='cleanup-accounts';foreach([0,1]as$i){$u=self::user($s,$i);if(!$u)continue;self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_author=%d",$u->ID))===0);WP_Session_Tokens::get_instance($u->ID)->destroy_all();self::fresh($u->ID);require_once ABSPATH.'wp-admin/includes/user.php';self::check(wp_delete_user($u->ID)===true);self::fresh($u->ID);self::check(!get_userdata($u->ID) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE user_id=%d",$u->ID))===0);}
        self::$phase='cleanup-residual';self::conservation($s);self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0 && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0);
        foreach($s['posts']as$p)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$p['uuid']))===0);self::clear();self::check(delete_option(self::$journal)===true);self::clear();self::check(self::state()===null);self::closed();return self::conservation($s)+['residual'=>array_fill_keys(['users','posts','attachments','revisions','projections','sessions','journals'],0),'transactionClosed'=>true];
    }
    public static function run(): void {
        global $wpdb;$suppressed=$wpdb->suppress_errors(true);$shown=$wpdb->hide_errors();ini_set('display_errors','0');$cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;$scheduled=null;$http=null;
        try{self::configure((string)getenv('WEACT_NEXT_CMS_PREVIEW_PHOTOS_MODE'));
            $scheduled=static function($pre,$event){$id=$event->args[0]??null;return is_int($id) && get_post_meta($id,self::MARKER,true)===self::$run && in_array($event->hook??'',['weact_next_cms_reconcile_effect','weact_search_index_post'],true)?false:$pre;};
            $http=static fn($pre,$args,$url)=>self::network($pre,$args,$url);add_filter('pre_schedule_event',$scheduled,PHP_INT_MAX,2);add_filter('pre_http_request',$http,PHP_INT_MAX,3);
            $v=match(self::$mode){'setup'=>self::setup(),'verify'=>self::verify(),'session'=>self::sessions(),'cleanup'=>self::cleanup()};$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'PASS','phase'=>self::$mode]+$v;
        }catch(Throwable $e){$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'FAIL','phase'=>self::$phase];}
        finally{if($scheduled!==null)remove_filter('pre_schedule_event',$scheduled,PHP_INT_MAX);if($http!==null)remove_filter('pre_http_request',$http,PHP_INT_MAX);if($cookie===null)unset($_COOKIE[LOGGED_IN_COOKIE]);else $_COOKIE[LOGGED_IN_COOKIE]=$cookie;wp_set_current_user(0);$wpdb->suppress_errors($suppressed);$wpdb->show_errors($shown);}
        echo 'WEACT_PREVIEW_PHOTOS_JSON='.json_encode($out,JSON_THROW_ON_ERROR)."\n";
    }
}
if(!defined('WEACT_PREVIEW_PHOTOS_LIBRARY_ONLY'))NextCmsPreviewPhotosFixture::run();
