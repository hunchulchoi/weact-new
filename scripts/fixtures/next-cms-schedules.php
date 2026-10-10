<?php
declare(strict_types=1);

/** Owned native CLI fixture only. No public schedule activation, domain writes, DDL or S3.
 * Unmarked partial account creation is refused and its journal retained. */
final class NextCmsScheduleFixture
{
    private static string $run='';
    private static string $mode='';
    private static string $phase='scope';
    private static string $login='';
    private static string $journal='';
    private const MARKER='_weact_next_schedule_fixture_run';
    private const GRANT='_weact_next_schedule_fixture_grant';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned schedule fixture refused');}
    private static function checked($value){global $wpdb;self::check($value!==false && ($wpdb->last_error??'')==='');return$value;}
    private static function count(string $sql): int {global $wpdb;$value=self::checked($wpdb->get_var($sql));self::check((is_string($value)||is_int($value)) && preg_match('/^(?:0|[1-9][0-9]*)$/D',(string)$value)===1);return(int)$value;}
    private static function closed(): void {self::check(self::count('SELECT @@session.in_transaction')===0);}
    private static function option(): string {return Weact\ScheduleMutation::optionName(self::$run);}
    private static function fresh(int $id): void {clean_user_cache($id);wp_cache_delete($id,'user_meta');wp_set_current_user(0);}
    private static function clearOptions(): void {foreach([self::$journal,self::option(),'alloptions','notoptions']as$key)wp_cache_delete($key,'options');}
    private static function persist(array $state): void {self::checked(update_option(self::$journal,$state,false));self::clearOptions();self::check(get_option(self::$journal,null)===$state);}
    private static function seal(string $cookie): string {
        $nonce=random_bytes(12);$tag='';$encrypted=openssl_encrypt($cookie,'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,$nonce,$tag,self::$run,16);
        self::check(is_string($encrypted) && strlen($tag)===16);return base64_encode($nonce.$tag.$encrypted);
    }
    private static function unseal(string $value): string {
        $raw=base64_decode($value,true);self::check(is_string($raw) && strlen($raw)>28);
        $cookie=openssl_decrypt(substr($raw,28),'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,substr($raw,0,12),substr($raw,12,16),self::$run);
        self::check(is_string($cookie));return$cookie;
    }
    private static function customer(): array {
        global $wpdb;$out=[];
        foreach(['animals'=>'id','animal_state_events'=>'id','animal_media'=>'animal_id,asset_id','animal_content'=>'animal_id,content_id,relation','external_links'=>'id',
            'upload_sessions'=>'id','source_records'=>'id','media_assets'=>'id','media_variants'=>'id']as$table=>$order){
            $hash=hash_init('sha256');$offset=0;$count=0;
            do{$rows=self::checked($wpdb->get_results("SELECT * FROM {$wpdb->prefix}weact_{$table} ORDER BY {$order} LIMIT 500 OFFSET {$offset}",ARRAY_A));self::check(is_array($rows));
                foreach($rows as$row){self::check(is_array($row));hash_update($hash,json_encode($row,JSON_THROW_ON_ERROR)."\n");++$count;}$offset+=500;
            }while(count($rows)===500);$out[$table]=['count'=>$count,'sha256'=>hash_final($hash)];
        }return$out;
    }
    private static function grant(array $state): array {return ['version'=>1,'run'=>self::$run,'expiresAt'=>$state['expiresAt']];}
    private static function policy(): array {return ['version'=>1,'resources'=>['schedules'=>['view'=>true,'create'=>true,'edit'=>true,'delete'=>false]]];}
    private static function state(): ?array {
        self::clearOptions();$state=get_option(self::$journal,null);if($state===null)return null;
        self::check(is_array($state) && array_keys($state)===['run','actor','expiresAt','tokenHashes','cookieSealed','customer'] && $state['run']===self::$run
            && is_int($state['actor']) && $state['actor']>=0 && is_int($state['expiresAt']) && is_array($state['tokenHashes']) && count($state['tokenHashes'])<=3
            && count(array_unique($state['tokenHashes']))===count($state['tokenHashes']) && ($state['cookieSealed']===null||is_string($state['cookieSealed'])) && is_array($state['customer']));
        foreach($state['tokenHashes']as$hash)self::check(is_string($hash) && preg_match('/^[a-f0-9]{64}$/D',$hash)===1);return$state;
    }
    private static function user(array $state): ?WP_User {
        global $wpdb;$user=get_user_by('login',self::$login);if(!$user)return null;self::fresh((int)$user->ID);$user=get_userdata($user->ID);
        self::check($user instanceof WP_User && ($state['actor']===0||(int)$user->ID===$state['actor']) && $user->user_email===self::$login.'@example.invalid'
            && $user->roles===['weact_client'] && get_user_meta($user->ID,self::MARKER,false)===[self::$run]);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND meta_value=%s",self::MARKER,self::$run))===1);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_author=%d",$user->ID))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s",'wp:'.$user->ID))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_assets WHERE uploaded_by_ref=%s",'wp:'.$user->ID))===0);
        return$user;
    }
    private static function ledger(): ?array {
        global $wpdb;if(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name=%s",self::option()))===0)return null;
        return Weact\ScheduleMutation::readLedger(self::$run);
    }
    private static function setup(): array {
        global $wpdb;self::$phase='setup-preflight';self::closed();self::check(self::state()===null && !get_user_by('login',self::$login) && self::ledger()===null && get_role('weact_client')!==null);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND meta_value=%s",self::MARKER,self::$run))===0);
        $state=['run'=>self::$run,'actor'=>0,'expiresAt'=>time()+1800,'tokenHashes'=>[],'cookieSealed'=>null,'customer'=>self::customer()];
        self::check(add_option(self::$journal,$state,'',false));self::clearOptions();self::check(self::state()===$state);
        self::$phase='setup-account';$actor=wp_insert_user(['user_login'=>self::$login,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>self::$login.'@example.invalid',
            'display_name'=>'합성 일정 검증','role'=>'weact_client','meta_input'=>[self::MARKER=>self::$run]]);self::check(is_int($actor) && $actor>0);
        $state['actor']=$actor;self::persist($state);self::check(self::user($state) instanceof WP_User);
        self::$phase='setup-ledger';self::checked(update_user_meta($actor,self::GRANT,self::grant($state)));self::checked(update_user_meta($actor,'_weact_client_permissions',self::policy()));
        $ledger=['run'=>self::$run,'actor'=>$actor,'expiresAt'=>$state['expiresAt'],'revision'=>1,'items'=>[],'receipts'=>[]];
        self::check(add_option(self::option(),json_encode($ledger,JSON_THROW_ON_ERROR),'',false));self::clearOptions();self::check(self::ledger()===$ledger);
        self::$phase='setup-sessions';for($i=0;$i<3;$i++){$token=WP_Session_Tokens::get_instance($actor)->create($state['expiresAt']);$state['tokenHashes'][]=hash('sha256',$token);
            if($i===0)$state['cookieSealed']=self::seal(wp_generate_auth_cookie($actor,$state['expiresAt'],'logged_in',$token));self::persist($state);}
        self::fresh($actor);$tokens=get_user_meta($actor,'session_tokens',true);self::check(is_array($tokens) && count($tokens)===3 && array_diff(array_keys($tokens),$state['tokenHashes'])===[]);
        self::closed();self::check(self::customer()===$state['customer']);return ['customer'=>$state['customer'],'fixtureCount'=>1,'records'=>0,'sessions'=>3];
    }
    private static function error($value,int $status): void {self::check($value instanceof WP_Error && ($value->get_error_data()['status']??null)===$status);}
    private static function snapshot(): string {return hash('sha256',json_encode(self::ledger(),JSON_THROW_ON_ERROR));}
    private static function verify(): array {
        self::$phase='verify-preflight';self::closed();$state=self::state();self::check(is_array($state) && $state['expiresAt']>time());$user=self::user($state);self::check($user instanceof WP_User);
        $ledger=self::ledger();self::check(is_array($ledger) && $ledger===['run'=>self::$run,'actor'=>$user->ID,'expiresAt'=>$state['expiresAt'],'revision'=>1,'items'=>[],'receipts'=>[]]
            && get_user_meta($user->ID,self::GRANT,false)===[self::grant($state)] && get_user_meta($user->ID,'_weact_client_permissions',true)===self::policy() && self::customer()===$state['customer']);
        $cookie=self::unseal($state['cookieSealed']);self::check(wp_validate_auth_cookie($cookie,'logged_in')===$user->ID);$_COOKIE[LOGGED_IN_COOKIE]=$cookie;self::fresh($user->ID);wp_set_current_user($user->ID);
        self::$phase='verify-create';$input=['id'=>null,'version'=>null,'mutationId'=>wp_generate_uuid4(),'title'=>'합성 일정','description'=>"소유 fixture 안내\n검증",'startsAt'=>null,'endsAt'=>null,'location'=>null,'detailsUrl'=>null,'publication'=>'draft'];
        $created=Weact\ScheduleMutation::save($input);self::check(is_array($created) && $created['id']===$input['mutationId'] && $created['version']===1 && Weact\ScheduleInput::record($created));self::closed();
        self::$phase='verify-update';$update=array_replace($input,['id'=>$created['id'],'version'=>1,'mutationId'=>wp_generate_uuid4(),'title'=>'합성 일정 수정','startsAt'=>'2026-10-10T00:00:00Z','endsAt'=>'2028-01-01T00:00:00Z','location'=>'서울','detailsUrl'=>'/?view=participate','publication'=>'enabled']);
        $saved=Weact\ScheduleMutation::save($update);self::check(is_array($saved) && $saved['id']===$created['id'] && $saved['version']===2 && $saved['title']==='합성 일정 수정' && $saved['publication']==='enabled' && $saved['location']==='서울' && $saved['detailsUrl']==='/?view=participate' && $saved['startsAt']===$update['startsAt'] && $saved['endsAt']===$update['endsAt']);self::closed();$snapshot=self::snapshot();
        self::$phase='verify-replay';$bound=false;$dml=0;$filter=static function($sql)use(&$bound,&$dml){
            if(str_contains($sql,self::option()) && str_ends_with($sql,' FOR UPDATE'))$bound=true;
            if($bound && (preg_match('/^(?:INSERT|UPDATE|DELETE)\b/i',$sql)||$sql==='COMMIT'))++$dml;return$sql;
        };
        add_filter('query',$filter,PHP_INT_MAX);try{$replayed=Weact\ScheduleMutation::save($update);}finally{remove_filter('query',$filter,PHP_INT_MAX);}
        self::check($replayed===$saved && $bound && $dml===0 && self::snapshot()===$snapshot);self::closed();
        self::$phase='verify-conflict';self::error(Weact\ScheduleMutation::save(array_replace($update,['mutationId'=>wp_generate_uuid4()])),409);self::check(self::snapshot()===$snapshot);self::closed();
        self::$phase='verify-stop';$stopped=Weact\ScheduleMutation::save(array_replace($update,['version'=>2,'mutationId'=>wp_generate_uuid4(),'publication'=>'stopped']));
        self::check(is_array($stopped) && $stopped['id']===$created['id'] && $stopped['version']===3 && $stopped['publication']==='stopped');self::closed();
        self::$phase='verify-list';$list=Weact\ScheduleBridge::listing();self::check(is_array($list) && $list['items']===[$stopped] && $list['operations']===['view'=>true,'create'=>true,'edit'=>true,'stop'=>true]);
        $final=self::ledger();self::check(is_array($final) && $final['revision']===4 && count($final['receipts'])===3 && $final['items']===[$stopped]);
        self::error(Weact\ScheduleBridge::listing(['actor'=>$user->ID]),400);$snapshot=self::snapshot();self::closed();
        self::$phase='verify-disabled';self::checked(update_user_meta($user->ID,'_weact_client_disabled','1'));self::fresh($user->ID);wp_set_current_user($user->ID);
        try{self::error(Weact\ScheduleBridge::listing(),401);self::error(Weact\ScheduleMutation::save(array_replace($update,['version'=>3,'mutationId'=>wp_generate_uuid4()])),401);}
        finally{self::check(delete_user_meta($user->ID,'_weact_client_disabled'));self::fresh($user->ID);wp_set_current_user($user->ID);}
        self::check(self::snapshot()===$snapshot && self::customer()===$state['customer']);self::closed();
        return ['customer'=>$state['customer'],'fixtureScheduleWrites'=>3,'replayDml'=>0,'conflicts'=>1,'finalVersion'=>3,'queryDenied'=>true,'disabledDenied'=>true,'transactionClosed'=>true];
    }
    private static function cleanup(): array {
        global $wpdb;self::$phase='cleanup-preflight';self::closed();$state=self::state();$ledger=self::ledger();
        if($state===null){self::check($ledger===null && !get_user_by('login',self::$login) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key IN (%s,%s) AND meta_value=%s",self::MARKER,self::GRANT,self::$run))===0);
            return ['customer'=>self::customer(),'residual'=>['users'=>0,'sessions'=>0,'options'=>0,'markers'=>0,'grants'=>0,'journals'=>0],'transactionClosed'=>true];}
        $user=self::user($state);self::check($ledger===null || $user instanceof WP_User && $ledger['run']===self::$run && $ledger['actor']===$user->ID && $ledger['expiresAt']===$state['expiresAt']);
        if($user instanceof WP_User){$grants=get_user_meta($user->ID,self::GRANT,false);self::check($grants===[]||$grants===[self::grant($state)]);$policy=get_user_meta($user->ID,'_weact_client_permissions',true);self::check($policy===''||$policy===self::policy());}
        self::$phase='cleanup-ledger';if($ledger!==null){self::checked($wpdb->query('START TRANSACTION'));$complete=false;
            try{$locked=self::checked($wpdb->get_row($wpdb->prepare("SELECT option_id,option_value FROM {$wpdb->options} WHERE option_name=%s FOR UPDATE",self::option()),ARRAY_A));
                self::check(is_array($locked) && json_decode($locked['option_value'],true,16,JSON_THROW_ON_ERROR)===$ledger);
                self::clearOptions();self::check(self::checked(delete_option(self::option()))===true);
                self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name=%s",self::option()))===0);self::checked($wpdb->query('COMMIT'));$complete=true;
            }finally{if(!$complete)self::checked($wpdb->query('ROLLBACK'));}self::clearOptions();}
        self::$phase='cleanup-account';if($user instanceof WP_User){WP_Session_Tokens::get_instance($user->ID)->destroy_all();self::fresh($user->ID);self::check(get_user_meta($user->ID,'session_tokens',true)==='');
            require_once ABSPATH.'wp-admin/includes/user.php';self::check(wp_delete_user($user->ID)===true);self::fresh($user->ID);
            self::check(!get_userdata($user->ID) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE user_id=%d",$user->ID))===0);}
        self::$phase='cleanup-journal';self::check(delete_option(self::$journal));self::clearOptions();self::closed();
        self::check(!get_user_by('login',self::$login) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name IN (%s,%s)",self::option(),self::$journal))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND meta_value=%s",self::MARKER,self::$run))===0);
        $customer=self::customer();self::check($customer===$state['customer']);return ['customer'=>$customer,'residual'=>['users'=>0,'sessions'=>0,'options'=>0,'markers'=>0,'grants'=>0,'journals'=>0],'transactionClosed'=>true];
    }
    public static function run(): void {
        global $wpdb;$suppressed=$wpdb->suppress_errors(true);$shown=$wpdb->hide_errors();ini_set('display_errors','0');$originalScope=getenv('WEACT_NEXT_CMS_WRITE_SCOPE');$originalBridge=getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED');$originalCookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
        try{$run=getenv('WEACT_NEXT_SCHEDULE_RUN');$mode=getenv('WEACT_NEXT_SCHEDULE_MODE');self::check(is_string($run) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)===1 && in_array($mode,['setup','verify','cleanup'],true));
            self::$run=$run;self::$mode=$mode;self::$login='nextcms_schedule_'.str_replace('-','',$run);self::$journal='weact_next_schedule_fixture_'.str_replace('-','',$run);
            $dbHost=getenv('WORDPRESS_DB_HOST');$endpoint=getenv('WEACT_S3_ENDPOINT');
            self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_SCHEDULE_TEST_ALLOW')==='1' && getenv('WEACT_DATA_SCOPE')==='weact-new'
                && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $originalScope==='disabled' && getenv('WEACT_WORKER_ENABLED')==='0'
                && is_string($dbHost) && preg_match('/^stage\.devfor\.link(?::[0-9]{1,5})?$/D',$dbHost)===1 && is_string($endpoint) && parse_url($endpoint,PHP_URL_HOST)==='stage.devfor.link');
            // Only this CLI verification process opens fixture writes. Setup/cleanup retain disabled gates.
            putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');if(self::$mode==='verify')putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');
            $value=match(self::$mode){'setup'=>self::setup(),'verify'=>self::verify(),'cleanup'=>self::cleanup()};$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'PASS','phase'=>self::$mode]+$value;
        }catch(Throwable $error){$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'FAIL','phase'=>self::$phase];}
        finally{putenv($originalScope===false?'WEACT_NEXT_CMS_WRITE_SCOPE':'WEACT_NEXT_CMS_WRITE_SCOPE='.$originalScope);putenv($originalBridge===false?'WEACT_NEXT_CMS_BRIDGE_ENABLED':'WEACT_NEXT_CMS_BRIDGE_ENABLED='.$originalBridge);
            if($originalCookie===null)unset($_COOKIE[LOGGED_IN_COOKIE]);else $_COOKIE[LOGGED_IN_COOKIE]=$originalCookie;wp_set_current_user(0);$wpdb->suppress_errors($suppressed);$wpdb->show_errors($shown);}
        echo 'WEACT_SCHEDULE_JSON='.json_encode($out,JSON_THROW_ON_ERROR)."\n";
    }
}
NextCmsScheduleFixture::run();
