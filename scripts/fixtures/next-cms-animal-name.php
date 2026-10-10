<?php
declare(strict_types=1);

/** Root-serialized CLI qualification. No HTTP, customer edits, DDL or S3 writes.
 * If native account insertion stops before its UUID marker exists, cleanup
 * refuses the unmarked account and preserves the journal for manual recovery.
 * A unique login alone is not proof authorizing account deletion. */
final class NextCmsAnimalNameFixture
{
    private static string $run='';
    private static string $mode='';
    private static string $phase='scope';
    private static string $login='';
    private static string $journal='';
    private const MARKER='_weact_next_animal_fixture_run';
    private const GRANT='_weact_next_animal_name_grant';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned name fixture refused');}
    private static function checked($value){global $wpdb;self::check($value!==false && ($wpdb->last_error??'')==='');return$value;}
    private static function count(string $sql): int {global $wpdb;$n=self::checked($wpdb->get_var($sql));self::check((is_string($n)||is_int($n)) && preg_match('/^(?:0|[1-9][0-9]*)$/D',(string)$n)===1);return(int)$n;}
    private static function closed(): void {self::check(self::count('SELECT @@session.in_transaction')===0);}
    private static function slug(): string {return 'nextcms-name-'.str_replace('-','',self::$run);}
    private static function initialName(): string {return '합성 이름 '.str_replace('-','',self::$run);}
    private static function nextName(): string {return '합성 수정 '.str_replace('-','',self::$run);}
    private static function option(): string {return Weact\DomainAnimalMutation::optionName(self::$run);}
    private static function fresh(int $id): void {clean_user_cache($id);wp_cache_delete($id,'user_meta');wp_set_current_user(0);}
    private static function persist(array $state): void {
        self::checked(update_option(self::$journal,$state,false));
        // update_option returns false for an unchanged value; callers persist changes only.
        foreach([self::$journal,'alloptions','notoptions']as$key)wp_cache_delete($key,'options');self::check(get_option(self::$journal,null)===$state);
    }
    private static function hash(array $row): string {ksort($row);return hash('sha256',serialize($row));}
    private static function invariant(array $row): string {unset($row['name'],$row['version'],$row['updated_at']);return self::hash($row);}
    private static function grant(array $state): array {return ['id'=>self::$run,'run'=>self::$run,'expiresAt'=>$state['expiresAt'],'canEdit'=>true];}
    private static function seal(string $cookie): string {
        $nonce=random_bytes(12);$tag='';$encrypted=openssl_encrypt($cookie,'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,$nonce,$tag,self::$run,16);
        self::check(is_string($encrypted) && strlen($tag)===16);return base64_encode($nonce.$tag.$encrypted);
    }
    private static function unseal(string $value): string {
        $raw=base64_decode($value,true);self::check(is_string($raw) && strlen($raw)>28);
        $cookie=openssl_decrypt(substr($raw,28),'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,substr($raw,0,12),substr($raw,12,16),self::$run);
        self::check(is_string($cookie));return$cookie;
    }
    private static function owner(): ?array {
        global $wpdb;$row=self::checked((new Weact\Repository($wpdb))->get(self::$run));if($row===null)return null;
        self::check($row['public_id']===self::$run && $row['slug']===self::slug() && $row['species_code']==='dog' && $row['deleted_at']===null
            && $row['publication_status']==='draft' && $row['protection_status']==='in_care' && $row['adoption_status']==='available' && $row['application_status']==='closed'
            && in_array($row['name'],[self::initialName(),self::nextName()],true) && in_array($row['version'],[1,2],true));return$row;
    }
    private static function user(array $state): ?WP_User {
        global $wpdb;$user=get_user_by('login',self::$login);if(!$user)return null;self::fresh((int)$user->ID);$user=get_userdata($user->ID);
        self::check($user instanceof WP_User && ($state['actor']===0 || (int)$user->ID===$state['actor']) && $user->user_email===self::$login.'@example.invalid'
            && $user->roles===['weact_operator'] && get_user_meta($user->ID,self::MARKER,false)===[self::$run]);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND meta_value=%s",self::MARKER,self::$run))===1);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_author=%d",$user->ID))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s",'wp:'.$user->ID))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_assets WHERE uploaded_by_ref=%s",'wp:'.$user->ID))===0);
        return$user;
    }
    private static function references(?int $id): int {
        if($id===null)return 0;global $wpdb;$total=0;
        foreach(['animal_state_events'=>'animal_id','animal_media'=>'animal_id','animal_content'=>'animal_id','external_links'=>'animal_id','source_records'=>'animal_id','upload_sessions'=>'owner_animal_id']as$table=>$key)
            $total+=self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_{$table} WHERE {$key}=%d",$id));return$total;
    }
    private static function customer(?int $id): array {
        global $wpdb;$out=[];
        foreach(['animals'=>'id','animal_state_events'=>'id','animal_media'=>'animal_id,asset_id','animal_content'=>'animal_id,content_id,relation','external_links'=>'id',
            'upload_sessions'=>'id','source_records'=>'id','media_assets'=>'id','media_variants'=>'id']as$table=>$order){
            $where=$table==='animals'?$wpdb->prepare(' WHERE public_id<>%s',self::$run):'';
            if($id!==null && in_array($table,['animal_state_events','animal_media','animal_content','external_links','source_records'],true))$where=$wpdb->prepare(' WHERE animal_id IS NULL OR animal_id<>%d',$id);
            if($id!==null && $table==='upload_sessions')$where=$wpdb->prepare(' WHERE owner_animal_id IS NULL OR owner_animal_id<>%d',$id);
            $context=hash_init('sha256');$offset=0;$count=0;
            do{$rows=self::checked($wpdb->get_results("SELECT * FROM {$wpdb->prefix}weact_{$table}{$where} ORDER BY {$order} LIMIT 500 OFFSET {$offset}",ARRAY_A));self::check(is_array($rows));
                foreach($rows as$row){self::check(is_array($row));hash_update($context,json_encode($row,JSON_THROW_ON_ERROR)."\n");++$count;}$offset+=500;
            }while(count($rows)===500);$out[$table]=['count'=>$count,'sha256'=>hash_final($context)];
        }return$out;
    }
    private static function state(): ?array {
        $state=get_option(self::$journal,null);if($state===null)return null;
        self::check(is_array($state) && array_keys($state)===['run','actor','expiresAt','tokenHashes','cookieSealed','customer'] && $state['run']===self::$run
            && is_int($state['actor']) && $state['actor']>=0 && is_int($state['expiresAt']) && is_array($state['tokenHashes']) && count($state['tokenHashes'])<=3
            && count(array_unique($state['tokenHashes']))===count($state['tokenHashes']) && ($state['cookieSealed']===null || is_string($state['cookieSealed'])) && is_array($state['customer']));
        foreach($state['tokenHashes']as$hash)self::check(is_string($hash) && preg_match('/^[a-f0-9]{64}$/D',$hash)===1);return$state;
    }
    private static function setup(): array {
        global $wpdb;self::$phase='setup-preflight';self::closed();self::check(self::state()===null && !get_user_by('login',self::$login) && self::owner()===null);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name=%s",self::option()))===0);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_animals WHERE slug=%s",self::slug()))===0);
        $state=['run'=>self::$run,'actor'=>0,'expiresAt'=>time()+1800,'tokenHashes'=>[],'cookieSealed'=>null,'customer'=>self::customer(null)];self::persist($state);
        self::$phase='setup-account';$actor=wp_insert_user(['user_login'=>self::$login,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>self::$login.'@example.invalid',
            'display_name'=>'합성 개체 이름 검증','role'=>'weact_operator','meta_input'=>[self::MARKER=>self::$run]]);self::check(is_int($actor) && $actor>0);
        $state['actor']=$actor;self::persist($state);self::check(self::user($state) instanceof WP_User);
        self::$phase='setup-owner';$row=(new Weact\Repository($wpdb))->save(['public_id'=>self::$run,'slug'=>self::slug(),'name'=>self::initialName(),'species_code'=>'dog'],'operator','wp:'.$actor,null);
        self::check($row['version']===1 && self::owner()===$row && self::references($row['id'])===0);self::closed();
        // Register the controlled marker only AFTER the ordinary fixture creation.
        $ledger=['id'=>self::$run,'run'=>self::$run,'actor'=>$actor,'expiresAt'=>$state['expiresAt'],'invariantHash'=>self::invariant($row),'receipts'=>[]];
        self::check(add_option(self::option(),json_encode($ledger,JSON_THROW_ON_ERROR),'',false));self::checked(update_user_meta($actor,self::GRANT,self::grant($state)));
        self::$phase='setup-sessions';for($i=0;$i<3;$i++){
            $token=WP_Session_Tokens::get_instance($actor)->create($state['expiresAt']);$state['tokenHashes'][]=hash('sha256',$token);
            if($i===0)$state['cookieSealed']=self::seal(wp_generate_auth_cookie($actor,$state['expiresAt'],'logged_in',$token));self::persist($state);
        }
        self::fresh($actor);$tokens=get_user_meta($actor,'session_tokens',true);self::check(is_array($tokens) && count($tokens)===3 && array_diff(array_keys($tokens),$state['tokenHashes'])===[]);
        self::check(self::customer($row['id'])===$state['customer']);return ['customer'=>$state['customer'],'version'=>1,'fixtureCount'=>1,'sessions'=>3];
    }
    private static function ledgerValue(): string {global $wpdb;$value=self::checked($wpdb->get_var($wpdb->prepare("SELECT option_value FROM {$wpdb->options} WHERE option_name=%s",self::option())));self::check(is_string($value));return$value;}
    private static function snapshot(): array {$row=self::owner();self::check(is_array($row));return[self::hash($row),self::ledgerValue(),self::references($row['id'])];}
    private static function error($value,int $status): void {self::check($value instanceof WP_Error && ($value->get_error_data()['status']??null)===$status);}
    private static function verify(): array {
        global $wpdb;self::$phase='verify-preflight';self::closed();$state=self::state();self::check(is_array($state) && $state['expiresAt']>time());$user=self::user($state);self::check($user instanceof WP_User);
        $row=self::owner();self::check(is_array($row) && $row['version']===1 && self::references($row['id'])===0 && self::customer($row['id'])===$state['customer']);
        $cookie=self::unseal($state['cookieSealed']);self::check(wp_validate_auth_cookie($cookie,'logged_in')===$user->ID);$_COOKIE[LOGGED_IN_COOKIE]=$cookie;self::fresh($user->ID);wp_set_current_user($user->ID);
        $input=['version'=>1,'name'=>self::nextName(),'mutationId'=>wp_generate_uuid4()];self::$phase='verify-positive';
        $saved=Weact\DomainAnimalMutation::apply(self::$run,$input);self::check(is_array($saved) && $saved['id']===self::$run && $saved['version']===2 && $saved['name']===self::nextName() && $saved['canEdit']===true);self::closed();
        $snapshot=self::snapshot();$events=0;$bound=false;$filter=static function($sql)use(&$events,&$bound){
            if(str_contains($sql,self::$run) && str_ends_with($sql,' FOR UPDATE'))$bound=true;
            if($bound && (preg_match('/^(?:UPDATE|INSERT|DELETE)\b/i',$sql) || $sql==='COMMIT'))++$events;return$sql;
        };
        self::$phase='verify-replay';add_filter('query',$filter,PHP_INT_MAX);try{$replay=Weact\DomainAnimalMutation::apply(self::$run,$input);}finally{remove_filter('query',$filter,PHP_INT_MAX);}
        self::check($replay===$saved && $bound && $events===0 && self::snapshot()===$snapshot);self::closed();
        self::$phase='verify-conflicts';self::error(Weact\DomainAnimalMutation::apply(self::$run,array_replace($input,['name'=>self::initialName()])),409);
        self::error(Weact\DomainAnimalMutation::apply(self::$run,array_replace($input,['mutationId'=>wp_generate_uuid4()])),409);self::check(self::snapshot()===$snapshot);
        self::$phase='verify-native-bypass';$denied=false;putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');
        try{try{(new Weact\Repository($wpdb))->save(['public_id'=>self::$run,'name'=>self::initialName()],'operator','wp:'.$user->ID,2);}catch(DomainException $error){$denied=true;}}
        finally{putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');}self::check($denied && self::snapshot()===$snapshot);self::closed();
        $missing=$wpdb->prefix.'cp85_missing_'.str_replace('-','',self::$run);self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=%s',$missing))===0);
        foreach(['grant','receipt']as$case){
            self::$phase='verify-'.$case;$bound=false;$injected=0;
            $filter=static function($sql)use($case,$row,$user,$state,$missing,&$bound,&$injected,$wpdb){
                if(str_contains($sql,self::$run) && str_ends_with($sql,' FOR UPDATE') && str_contains($sql,'weact_animals'))$bound=true;
                if($bound && $injected===0 && $case==='grant' && preg_match('/^UPDATE `?'.preg_quote($wpdb->prefix.'weact_animals','/').'`?\s/i',$sql)){
                    ++$injected;update_user_meta($user->ID,self::GRANT,array_replace(self::grant($state),['canEdit'=>false]));self::fresh($user->ID);wp_set_current_user($user->ID);
                }
                if($bound && $injected===0 && $case==='receipt' && preg_match('/^UPDATE `?'.preg_quote($wpdb->options,'/').'`?\s/i',$sql) && str_contains($sql,self::option())){
                    ++$injected;return preg_replace('/^UPDATE `?'.preg_quote($wpdb->options,'/').'`?/i','UPDATE `'.$missing.'`',$sql);
                }return$sql;
            };
            add_filter('query',$filter,PHP_INT_MAX);
            try{$result=Weact\DomainAnimalMutation::apply(self::$run,['version'=>2,'name'=>self::initialName(),'mutationId'=>wp_generate_uuid4()]);}
            finally{remove_filter('query',$filter,PHP_INT_MAX);self::closed();self::fresh($user->ID);
                if(get_user_meta($user->ID,self::GRANT,true)!==self::grant($state))self::checked(update_user_meta($user->ID,self::GRANT,self::grant($state)));wp_set_current_user($user->ID);}
            self::error($result,$case==='grant'?403:503);self::check($injected===1 && self::snapshot()===$snapshot);
        }
        self::$phase='verify-disabled';update_user_meta($user->ID,'_weact_client_disabled','1');self::fresh($user->ID);wp_set_current_user($user->ID);
        try{self::error(Weact\DomainAnimalMutation::apply(self::$run,['version'=>2,'name'=>self::initialName(),'mutationId'=>wp_generate_uuid4()]),401);}
        finally{delete_user_meta($user->ID,'_weact_client_disabled');self::fresh($user->ID);wp_set_current_user($user->ID);}
        self::check(self::snapshot()===$snapshot && self::customer($row['id'])===$state['customer']);self::closed();
        return ['customer'=>$state['customer'],'positiveWrites'=>1,'replayDml'=>0,'conflicts'=>2,'nativeBypassDenied'=>true,'rollbackChecks'=>2,'disabledDenied'=>true,'transactionClosed'=>true];
    }
    private static function cleanup(): array {
        global $wpdb;self::$phase='cleanup-preflight';self::closed();$state=self::state();$row=self::owner();$id=$row['id']??null;
        if($state===null){self::check($row===null && !get_user_by('login',self::$login) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name=%s",self::option()))===0);
            return ['customer'=>self::customer(null),'residual'=>['animals'=>0,'events'=>0,'users'=>0,'sessions'=>0,'options'=>0,'references'=>0],'transactionClosed'=>true];}
        $user=self::user($state);self::check($row===null || $user instanceof WP_User);self::check(self::references($id)===0);
        self::$phase='cleanup-owned';self::checked($wpdb->query('START TRANSACTION'));$complete=false;
        try{
            if($row!==null){$locked=self::checked($wpdb->get_row($wpdb->prepare("SELECT id,public_id,slug FROM {$wpdb->prefix}weact_animals WHERE public_id=%s FOR UPDATE",self::$run),ARRAY_A));
                self::check(is_array($locked) && (int)$locked['id']===$id && $locked['public_id']===self::$run && $locked['slug']===self::slug());
                self::check(self::checked($wpdb->delete($wpdb->prefix.'weact_animals',['id'=>$id,'public_id'=>self::$run,'slug'=>self::slug()]))===1);}
            $ledger=self::checked($wpdb->get_row($wpdb->prepare("SELECT option_id,option_value FROM {$wpdb->options} WHERE option_name=%s FOR UPDATE",self::option()),ARRAY_A));
            if($ledger!==null){$value=json_decode($ledger['option_value'],true,32,JSON_THROW_ON_ERROR);self::check(is_array($value) && $value['id']===self::$run && $value['run']===self::$run && $user instanceof WP_User && $value['actor']===$user->ID);
                self::check(self::checked($wpdb->delete($wpdb->options,['option_id'=>$ledger['option_id'],'option_name'=>self::option()]))===1);}
            self::checked($wpdb->query('COMMIT'));$complete=true;
        }finally{if(!$complete)self::checked($wpdb->query('ROLLBACK'));}
        if($user instanceof WP_User){WP_Session_Tokens::get_instance($user->ID)->destroy_all();self::fresh($user->ID);self::check(get_user_meta($user->ID,'session_tokens',true)==='');
            require_once ABSPATH.'wp-admin/includes/user.php';self::check(wp_delete_user($user->ID)===true);self::fresh($user->ID);
            self::check(!get_userdata($user->ID) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE user_id=%d",$user->ID))===0);}
        self::check(delete_option(self::$journal));foreach([self::journalKey(),self::option(),'alloptions','notoptions']as$key)wp_cache_delete($key,'options');
        self::$phase='cleanup-residual';self::closed();self::check(self::owner()===null && !get_user_by('login',self::$login) && self::references($id)===0);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name IN (%s,%s)",self::$journal,self::option()))===0);
        $customer=self::customer($id);self::check($customer===$state['customer']);
        return ['customer'=>$customer,'residual'=>['animals'=>0,'events'=>0,'users'=>0,'sessions'=>0,'options'=>0,'references'=>0],'transactionClosed'=>true];
    }
    private static function journalKey(): string {return self::$journal;}
    public static function run(): void {
        global $wpdb;$suppressed=$wpdb->suppress_errors(true);$shown=$wpdb->hide_errors();ini_set('display_errors','0');$originalScope=getenv('WEACT_NEXT_CMS_WRITE_SCOPE');$originalBridge=getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED');$originalCookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
        try{
            $run=getenv('WEACT_NEXT_ANIMAL_NAME_RUN');$mode=getenv('WEACT_NEXT_ANIMAL_NAME_MODE');
            self::check(is_string($run) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)===1 && in_array($mode,['setup','verify','cleanup'],true));
            self::$run=$run;self::$mode=$mode;self::$login='nextcms_animal_'.str_replace('-','',$run);self::$journal='weact_next_animal_fixture_'.str_replace('-','',$run);
            $dbHost=getenv('WORDPRESS_DB_HOST');$endpoint=getenv('WEACT_S3_ENDPOINT');
            self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_ANIMAL_NAME_TEST_ALLOW')==='1' && getenv('WEACT_DATA_SCOPE')==='weact-new'
                && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $originalScope==='disabled' && getenv('WEACT_WORKER_ENABLED')==='0'
                && is_string($dbHost) && preg_match('/^stage\.devfor\.link(?::[0-9]{1,5})?$/D',$dbHost)===1 && is_string($endpoint) && parse_url($endpoint,PHP_URL_HOST)==='stage.devfor.link');
            // This CLI process only: never alter Portainer/live stack settings.
            putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');
            $value=match(self::$mode){'setup'=>self::setup(),'verify'=>self::verify(),'cleanup'=>self::cleanup()};$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'PASS','phase'=>self::$mode]+$value;
        }catch(Throwable $error){$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'FAIL','phase'=>self::$phase];}
        finally{putenv($originalScope===false?'WEACT_NEXT_CMS_WRITE_SCOPE':'WEACT_NEXT_CMS_WRITE_SCOPE='.$originalScope);putenv($originalBridge===false?'WEACT_NEXT_CMS_BRIDGE_ENABLED':'WEACT_NEXT_CMS_BRIDGE_ENABLED='.$originalBridge);
            if($originalCookie===null)unset($_COOKIE[LOGGED_IN_COOKIE]);else $_COOKIE[LOGGED_IN_COOKIE]=$originalCookie;wp_set_current_user(0);$wpdb->suppress_errors($suppressed);$wpdb->show_errors($shown);}
        echo 'WEACT_ANIMAL_NAME_JSON='.json_encode($out,JSON_THROW_ON_ERROR)."\n";
    }
}
NextCmsAnimalNameFixture::run();
