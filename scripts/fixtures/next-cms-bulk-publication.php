<?php
declare(strict_types=1);

/** CP97 owned native CLI CAS fixture; never a claim of HTTP or whole-batch atomicity. */
final class NextCmsBulkPublicationFixture
{
    private static string $run='';
    private static string $mode='';
    private static string $phase='scope';
    private static string $login='';
    private static string $journal='';
    private const MARKER='_weact_next_cms_bulk_fixture_run';
    private const RESOURCE='stories.rescue';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned bulk fixture refused');}
    private static function checked($v){global $wpdb;self::check($v!==false && ($wpdb->last_error??'')==='');return$v;}
    private static function count(string $sql): int {global $wpdb;$v=self::checked($wpdb->get_var($sql));self::check((is_string($v)||is_int($v)) && preg_match('/^(?:0|[1-9][0-9]*)$/D',(string)$v)===1);return(int)$v;}
    private static function closed(): void {self::check(self::count('SELECT @@session.in_transaction')===0);}
    private static function caches(): void {foreach([self::$journal,'alloptions','notoptions']as$key)wp_cache_delete($key,'options');}
    private static function persist(array $state): void {self::checked(update_option(self::$journal,$state,false));self::caches();self::check(get_option(self::$journal,null)===$state);}
    private static function fresh(int $actor): void {clean_user_cache($actor);wp_cache_delete($actor,'user_meta');wp_set_current_user(0);}
    private static function seal(string $cookie): string {
        $nonce=random_bytes(12);$tag='';$value=openssl_encrypt($cookie,'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,$nonce,$tag,self::$run,16);
        self::check(is_string($value) && strlen($tag)===16);return base64_encode($nonce.$tag.$value);
    }
    private static function unseal(string $value): string {
        $raw=base64_decode($value,true);self::check(is_string($raw) && strlen($raw)>28);
        $cookie=openssl_decrypt(substr($raw,28),'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,substr($raw,0,12),substr($raw,12,16),self::$run);
        self::check(is_string($cookie));return$cookie;
    }
    private static function hashRows(string $sql): array {
        global $wpdb;$hash=hash_init('sha256');$offset=0;$count=0;
        do{$rows=self::checked($wpdb->get_results($sql." LIMIT 500 OFFSET {$offset}",ARRAY_A));self::check(is_array($rows));
            foreach($rows as$row){self::check(is_array($row));hash_update($hash,json_encode($row,JSON_THROW_ON_ERROR)."\n");++$count;}$offset+=500;
        }while(count($rows)===500);return['count'=>$count,'sha256'=>hash_final($hash)];
    }
    private static function customer(): array {
        global $wpdb;$out=[];
        foreach(['animals'=>'id','animal_state_events'=>'id','animal_media'=>'animal_id,asset_id','animal_content'=>'animal_id,content_id,relation','external_links'=>'id',
            'upload_sessions'=>'id','source_records'=>'id','media_assets'=>'id','media_variants'=>'id']as$table=>$order)$out[$table]=self::hashRows("SELECT * FROM {$wpdb->prefix}weact_{$table} ORDER BY {$order}");return$out;
    }
    private static function customerContent(array $posts=[]): array {
        global $wpdb;$uuids=array_column($posts,'uuid');$where='';
        if($uuids)$where=$wpdb->prepare(' WHERE public_id NOT IN ('.implode(',',array_fill(0,count($uuids),'%s')).')',...$uuids);
        return self::hashRows("SELECT * FROM {$wpdb->prefix}weact_contents{$where} ORDER BY id");
    }
    private static function policy(): array {return['version'=>1,'resources'=>[self::RESOURCE=>['view'=>true,'create'=>false,'edit'=>true,'delete'=>false,'publish'=>true]]];}
    private static function grants(array $state): array {
        $base=['version'=>1,'run'=>self::$run,'resources'=>[self::RESOURCE]];
        return['_weact_next_cms_fixture_lifecycle_grant'=>$base+['actions'=>['publish','unpublish','editPublished'],'expiresAt'=>$state['expiresAt']],
            '_weact_next_cms_fixture_visibility_grant'=>$base+['actions'=>['private','editPrivate'],'expiresAt'=>$state['expiresAt']]];
    }
    private static function state(): ?array {
        self::caches();$s=get_option(self::$journal,null);if($s===null)return null;
        self::check(is_array($s) && array_keys($s)===['run','actor','expiresAt','tokenHashes','cookieSealed','customer','customerContent','posts'] && $s['run']===self::$run && is_int($s['actor']) && $s['actor']>=0
            && is_int($s['expiresAt']) && is_array($s['tokenHashes']) && count($s['tokenHashes'])<=3 && count(array_unique($s['tokenHashes']))===count($s['tokenHashes']) && ($s['cookieSealed']===null||is_string($s['cookieSealed']))
            && is_array($s['customer']) && is_array($s['customerContent']) && is_array($s['posts']) && array_is_list($s['posts']) && count($s['posts'])===4);
        foreach($s['tokenHashes']as$h)self::check(is_string($h) && preg_match('/^[a-f0-9]{64}$/D',$h)===1);
        $uuids=[];$ids=[];foreach($s['posts']as$i=>$p){self::check(is_array($p) && array_keys($p)===['id','uuid','slug','title','initial'] && is_int($p['id']) && $p['id']>=0
            && is_string($p['uuid']) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$p['uuid'])===1
            && $p['slug']===self::$login.'-'.($i+1) && $p['title']===self::$login.' '.($i+1) && $p['initial']===($i<2?'draft':'publish'));
            $uuids[]=$p['uuid'];if($p['id'])$ids[]=$p['id'];}
        self::check(count(array_unique($uuids))===4 && count(array_unique($ids))===count($ids));return$s;
    }
    private static function user(array $s): ?WP_User {
        global $wpdb;$u=get_user_by('login',self::$login);if(!$u){self::check($s['actor']===0||(self::$mode==='cleanup' && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_author=%d",$s['actor']))===0 && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s",'wp:'.$s['actor']))===0));return null;}self::fresh((int)$u->ID);$u=get_userdata($u->ID);
        self::check($u instanceof WP_User && ($s['actor']===0||(int)$u->ID===$s['actor']) && $u->user_login===self::$login && $u->roles===['weact_client'] && $u->user_email===self::$login.'@example.invalid'
            && get_user_meta($u->ID,self::MARKER,false)===[self::$run]);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===1
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_assets WHERE uploaded_by_ref=%s",'wp:'.$u->ID))===0);return$u;
    }
    /** Recover only an exact marked planned identity if setup was interrupted before journal ID persistence. */
    private static function posts(array &$s,?WP_User $u): array {
        global $wpdb;$owned=[];
        foreach($s['posts']as$i=>&$p){$rows=self::checked($wpdb->get_col($wpdb->prepare("SELECT p.ID FROM {$wpdb->posts} p JOIN {$wpdb->postmeta} m ON m.post_id=p.ID WHERE BINARY m.meta_key=%s AND BINARY m.meta_value=%s AND p.post_name=%s ORDER BY p.ID",self::MARKER,self::$run,$p['slug'])));self::check(is_array($rows) && count($rows)<=1);
            if(!$rows){self::check($p['id']===0||(self::$mode==='cleanup' && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE ID=%d OR post_parent=%d",$p['id'],$p['id']))===0));continue;}$id=(int)$rows[0];self::check($u instanceof WP_User && ($p['id']===0||$p['id']===$id));clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);
            self::check($post instanceof WP_Post && (int)$post->post_author===(int)$u->ID && $post->post_type==='weact_story' && in_array($post->post_status,['draft','publish','private'],true)
                && $post->post_name===$p['slug'] && $post->post_title===$p['title'] && $post->post_password==='' && $post->post_content===self::body($i)
                && get_post_meta($id,self::MARKER,false)===[self::$run] && get_post_meta($id,'_weact_next_cms_fixture_run',false)===[self::$run]
                && get_post_meta($id,'_weact_public_id',false)===[$p['uuid']] && get_post_meta($id,'_weact_board_tab',true)==='rescue');
            self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$p['uuid']))===1);
            if(!$p['id']){$p['id']=$id;self::persist($s);}$owned[$id]=$post;
        }unset($p);
        if($u instanceof WP_User){$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT ID,post_type,post_parent FROM {$wpdb->posts} WHERE post_author=%d",$u->ID),ARRAY_A));self::check(is_array($rows));
            foreach($rows as$r)self::check(isset($owned[(int)$r['ID']])||($r['post_type']==='revision' && isset($owned[(int)$r['post_parent']])));}
        $marked=self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run));self::check($marked===count($owned));return$owned;
    }
    private static function body(int $i): string {return'<p>Owned synthetic bulk fixture '.($i+1).'</p>';}
    private static function authenticate(array $s): void {self::check(is_string($s['cookieSealed']) && $s['expiresAt']>time());$cookie=self::unseal($s['cookieSealed']);self::check(wp_validate_auth_cookie($cookie,'logged_in')===$s['actor']);$_COOKIE[LOGGED_IN_COOKIE]=$cookie;self::fresh($s['actor']);self::check(is_array(Weact\CmsBridge::session()));}
    private static function targets(array $s): array {$out=[];foreach($s['posts']as$p){self::check($p['id']>0);clean_post_cache($p['id']);wp_cache_delete($p['id'],'post_meta');$post=get_post($p['id']);self::check($post instanceof WP_Post);$out[]=['id'=>'wp:'.$p['id'],'version'=>Weact\CmsBridge::version($post),'title'=>$p['title'],'status'=>$post->post_status];}return$out;}
    private static function setup(): array {
        global $wpdb;self::$phase='setup-preflight';self::closed();self::check(self::state()===null && !get_user_by('login',self::$login) && get_role('weact_client')!==null
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0);
        $s=['run'=>self::$run,'actor'=>0,'expiresAt'=>time()+1800,'tokenHashes'=>[],'cookieSealed'=>null,'customer'=>self::customer(),'customerContent'=>self::customerContent(),'posts'=>[]];
        for($i=0;$i<4;$i++)$s['posts'][]=['id'=>0,'uuid'=>wp_generate_uuid4(),'slug'=>self::$login.'-'.($i+1),'title'=>self::$login.' '.($i+1),'initial'=>$i<2?'draft':'publish'];
        foreach($s['posts']as$p)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$p['uuid']))===0 && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$p['uuid']))===0);
        self::check(add_option(self::$journal,$s,'',false));self::check(self::state()===$s);
        self::$phase='setup-account';$actor=wp_insert_user(['user_login'=>self::$login,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>self::$login.'@example.invalid','display_name'=>'합성 일괄 검증','role'=>'weact_client','meta_input'=>[self::MARKER=>self::$run]]);self::check(is_int($actor) && $actor>0);$s['actor']=$actor;self::persist($s);self::check(self::user($s) instanceof WP_User);
        self::checked(update_user_meta($actor,'_weact_client_permissions',self::policy()));foreach(self::grants($s)as$key=>$value)self::checked(update_user_meta($actor,$key,$value));
        self::$phase='setup-posts';foreach($s['posts']as$i=>$p){$id=wp_insert_post(['post_type'=>'weact_story','post_author'=>$actor,'post_name'=>$p['slug'],'post_status'=>$p['initial'],'post_title'=>$p['title'],'post_content'=>self::body($i),'post_date'=>current_time('mysql'),'post_date_gmt'=>current_time('mysql',true),
            'meta_input'=>[self::MARKER=>self::$run,'_weact_next_cms_fixture_run'=>self::$run,'_weact_public_id'=>$p['uuid'],'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story']],true);self::check(is_int($id) && $id>0);$s['posts'][$i]['id']=$id;self::persist($s);}
        self::$phase='setup-sessions';for($i=0;$i<3;$i++){$token=WP_Session_Tokens::get_instance($actor)->create($s['expiresAt']);$s['tokenHashes'][]=hash('sha256',$token);if($i===0)$s['cookieSealed']=self::seal(wp_generate_auth_cookie($actor,$s['expiresAt'],'logged_in',$token));self::persist($s);}
        self::posts($s,self::user($s));self::fresh($actor);$tokens=get_user_meta($actor,'session_tokens',true);self::check(is_array($tokens) && count($tokens)===3 && array_diff(array_keys($tokens),$s['tokenHashes'])===[]);self::check(self::customer()===$s['customer'] && self::customerContent($s['posts'])===$s['customerContent']);self::closed();return['customer'=>$s['customer'],'customerContent'=>$s['customerContent'],'fixtureCount'=>1,'posts'=>4,'drafts'=>2,'published'=>2,'sessions'=>3];
    }
    private static function fingerprint(array $s): string {
        global $wpdb;$all=[];foreach($s['posts']as$p){$id=$p['id'];$all[]=self::checked($wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID=%d",$id),ARRAY_A));$all[]=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->postmeta} WHERE post_id=%d ORDER BY meta_id",$id),ARRAY_A));$all[]=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE post_type='revision' AND post_parent=%d ORDER BY ID",$id),ARRAY_A));$all[]=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s ORDER BY id",$p['uuid']),ARRAY_A));}return hash('sha256',json_encode($all,JSON_THROW_ON_ERROR));
    }
    private static function error($v,int $status): void {self::check($v instanceof WP_Error && ($v->get_error_data()['status']??null)===$status);}
    private static function inspect(): array {$s=self::state();self::check(is_array($s));self::posts($s,self::user($s));return['targets'=>self::targets($s),'customer'=>self::customer(),'customerContent'=>self::customerContent($s['posts']),'transactionClosed'=>self::count('SELECT @@session.in_transaction')===0];}
    private static function verify(): array {
        self::$phase='verify-preflight';self::closed();$s=self::state();self::check(is_array($s));$u=self::user($s);self::check($u instanceof WP_User);self::check(count(self::posts($s,$u))===4);
        foreach(self::grants($s)as$key=>$value)self::check(get_user_meta($u->ID,$key,false)===[$value]);self::check(get_user_meta($u->ID,'_weact_client_permissions',true)===self::policy());self::authenticate($s);
        $replayDml=0;$conflicts=0;
        foreach($s['posts']as$i=>$p){self::$phase='verify-cas';$post=get_post($p['id']);self::check($post instanceof WP_Post && $post->post_status===$p['initial']);$version=Weact\CmsBridge::version($post);$counter=(int)get_post_meta($p['id'],'_weact_next_cms_version',true);$intent=$i<2?'publish':'private';
            $input=['id'=>'wp:'.$p['id'],'resource'=>self::RESOURCE,'version'=>$version,'intent'=>$intent,'mutationId'=>wp_generate_uuid4()];if($intent==='publish')$input+=['title'=>$p['title'],'html'=>self::body($i),'category'=>'rescue'];
            $save=static fn($value)=>$intent==='publish'?Weact\CmsMutation::save($value):Weact\CmsMutation::visibility($value);$saved=$save($input);self::check(is_array($saved) && $saved['id']===$input['id'] && $saved['status']===$intent && $saved['publicId']===$p['uuid'] && $saved['version']!==$version && (int)get_post_meta($p['id'],'_weact_next_cms_version',true)===$counter+1);$receipts=get_post_meta($p['id'],'_weact_next_cms_mutation_receipts',true);self::check(is_array($receipts) && count($receipts)===1 && isset($receipts[$input['mutationId']]) && $receipts[$input['mutationId']]['actor']===$s['actor'] && $receipts[$input['mutationId']]['afterVersion']===$saved['version']);self::closed();$snapshot=self::fingerprint($s);
            self::$phase='verify-replay';$locked=false;$dml=0;$filter=static function($sql)use($p,&$locked,&$dml){global $wpdb;if($sql===$wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE ID=%d FOR UPDATE",$p['id']))$locked=true;if($locked && preg_match('/^(?:INSERT|UPDATE|DELETE|COMMIT)\b/i',$sql))++$dml;return$sql;};
            add_filter('query',$filter,PHP_INT_MAX);try{$replayed=$save($input);}finally{remove_filter('query',$filter,PHP_INT_MAX);}self::check(is_array($replayed) && $replayed['id']===$saved['id'] && $replayed['version']===$saved['version'] && $replayed['status']===$intent && $locked && $dml===0 && self::fingerprint($s)===$snapshot);$replayDml+=$dml;self::closed();
            self::$phase='verify-conflict';self::error($save(array_replace($input,['mutationId'=>wp_generate_uuid4()])),409);self::check(self::fingerprint($s)===$snapshot);++$conflicts;self::closed();
        }
        self::$phase='verify-disabled';$snapshot=self::fingerprint($s);self::checked(update_user_meta($u->ID,'_weact_client_disabled','1'));self::fresh($u->ID);
        try{self::error(Weact\CmsBridge::detail(['resource'=>self::RESOURCE,'id'=>$s['posts'][0]['id']]),401);}finally{self::check(delete_user_meta($u->ID,'_weact_client_disabled'));self::fresh($u->ID);}
        self::check(self::fingerprint($s)===$snapshot && self::customer()===$s['customer'] && self::customerContent($s['posts'])===$s['customerContent']);self::closed();
        return['customer'=>$s['customer'],'customerContent'=>$s['customerContent'],'fixtureBulkWrites'=>4,'replayDml'=>$replayDml,'conflicts'=>$conflicts,'published'=>2,'private'=>2,'disabledDenied'=>true,'transactionClosed'=>true];
    }
    private static function cleanup(): array {
        global $wpdb;self::$phase='cleanup-preflight';self::closed();$s=self::state();
        if($s===null){self::check(!get_user_by('login',self::$login) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0 && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0);return['customer'=>self::customer(),'customerContent'=>self::customerContent(),'residual'=>['users'=>0,'posts'=>0,'revisions'=>0,'projections'=>0,'sessions'=>0,'journals'=>0],'transactionClosed'=>true];}
        $u=self::user($s);$posts=self::posts($s,$u);$projections=[];
        if($u instanceof WP_User){foreach(self::grants($s)as$key=>$grant){$v=get_user_meta($u->ID,$key,false);self::check($v===[]||$v===[$grant]);}$policy=get_user_meta($u->ID,'_weact_client_permissions',true);self::check($policy===''||$policy===self::policy());}
        foreach($s['posts']as$p){$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT id,public_id,author_ref,slug FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 2",$p['uuid']),ARRAY_A));self::check(is_array($rows) && count($rows)<=1);if(!$rows)continue;$row=$rows[0];self::check($u instanceof WP_User && $row['author_ref']==='wp:'.$u->ID && $row['slug']==='cms-'.$p['uuid']);
            foreach(['animal_content','content_media','external_links','source_records']as$table)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_{$table} WHERE content_id=%d",$row['id']))===0);$projections[]=$row;}
        self::check(self::customer()===$s['customer'] && self::customerContent($s['posts'])===$s['customerContent']);
        self::$phase='cleanup-posts';wp_set_current_user(0);foreach($posts as$id=>$post){self::check(wp_delete_post($id,true) instanceof WP_Post && !get_post($id));self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE ID=%d OR post_parent=%d",$id,$id))===0);}
        foreach($projections as$row)self::check(self::checked($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$row['id'],'public_id'=>$row['public_id'],'author_ref'=>$row['author_ref'],'slug'=>$row['slug']]))===1);
        self::$phase='cleanup-account';if($u instanceof WP_User){WP_Session_Tokens::get_instance($u->ID)->destroy_all();self::fresh($u->ID);require_once ABSPATH.'wp-admin/includes/user.php';self::check(wp_delete_user($u->ID)===true);self::fresh($u->ID);self::check(!get_userdata($u->ID) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE user_id=%d",$u->ID))===0 && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_author=%d",$u->ID))===0);}
        self::$phase='cleanup-journal';self::check(delete_option(self::$journal));self::caches();self::closed();self::check(self::state()===null && !get_user_by('login',self::$login) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0 && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0);foreach($s['posts']as$p)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$p['uuid']))===0);
        $customer=self::customer();$contents=self::customerContent();self::check($customer===$s['customer'] && $contents===$s['customerContent']);return['customer'=>$customer,'customerContent'=>$contents,'residual'=>['users'=>0,'posts'=>0,'revisions'=>0,'projections'=>0,'sessions'=>0,'journals'=>0],'transactionClosed'=>true];
    }
    public static function run(): void {
        global $wpdb;$suppressed=$wpdb->suppress_errors(true);$shown=$wpdb->hide_errors();ini_set('display_errors','0');$originalScope=getenv('WEACT_NEXT_CMS_WRITE_SCOPE');$originalBridge=getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED');$originalCookie=$_COOKIE[LOGGED_IN_COOKIE]??null;$scheduled=null;$http=null;
        try{$run=getenv('WEACT_NEXT_CMS_BULK_RUN');$mode=getenv('WEACT_NEXT_CMS_BULK_MODE');self::check(is_string($run) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)===1 && in_array($mode,['setup','inspect','verify','cleanup'],true));self::$run=$run;self::$mode=$mode;self::$login='nextcms_bulk_'.str_replace('-','',$run);self::$journal='weact_next_bulk_fixture_'.str_replace('-','',$run);
            $host=getenv('WORDPRESS_DB_HOST');$endpoint=getenv('WEACT_S3_ENDPOINT');self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_BULK_TEST_ALLOW')==='1' && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $originalScope==='disabled' && getenv('WEACT_WORKER_ENABLED')==='0' && is_string($host) && preg_match('/^stage\.devfor\.link(?::[0-9]{1,5})?$/D',$host)===1 && is_string($endpoint) && parse_url($endpoint,PHP_URL_HOST)==='stage.devfor.link');
            $scheduled=static function($pre,$event){$id=$event->args[0]??null;if(is_int($id) && get_post_meta($id,self::MARKER,true)===self::$run && in_array($event->hook??'',['weact_next_cms_reconcile_effect','weact_search_index_post'],true))return false;return$pre;};
            $http=static fn()=>new WP_Error('owned_bulk_no_network','Owned fixture refuses outbound requests');add_filter('pre_schedule_event',$scheduled,PHP_INT_MAX,2);add_filter('pre_http_request',$http,PHP_INT_MAX);
            putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');if(self::$mode==='verify')putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');
            $value=match(self::$mode){'setup'=>self::setup(),'inspect'=>self::inspect(),'verify'=>self::verify(),'cleanup'=>self::cleanup()};$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'PASS','phase'=>self::$mode]+$value;
        }catch(Throwable $error){$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'FAIL','phase'=>self::$phase];}
        finally{if($scheduled!==null)remove_filter('pre_schedule_event',$scheduled,PHP_INT_MAX);if($http!==null)remove_filter('pre_http_request',$http,PHP_INT_MAX);putenv($originalScope===false?'WEACT_NEXT_CMS_WRITE_SCOPE':'WEACT_NEXT_CMS_WRITE_SCOPE='.$originalScope);putenv($originalBridge===false?'WEACT_NEXT_CMS_BRIDGE_ENABLED':'WEACT_NEXT_CMS_BRIDGE_ENABLED='.$originalBridge);if($originalCookie===null)unset($_COOKIE[LOGGED_IN_COOKIE]);else $_COOKIE[LOGGED_IN_COOKIE]=$originalCookie;wp_set_current_user(0);$wpdb->suppress_errors($suppressed);$wpdb->show_errors($shown);}
        echo 'WEACT_CMS_BULK_JSON='.json_encode($out,JSON_THROW_ON_ERROR)."\n";
    }
}
NextCmsBulkPublicationFixture::run();
