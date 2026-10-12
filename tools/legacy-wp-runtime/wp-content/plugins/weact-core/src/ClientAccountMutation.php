<?php
declare(strict_types=1);
namespace Weact;
final class ClientAccountMutationDenied extends \RuntimeException
{
    public function __construct(public readonly \WP_Error $error){parent::__construct('Account mutation denied');}
}
/** Fixture-only CMS account dispatch and native deactivation CAS. Passwords are never ledger material. */
final class ClientAccountMutation
{
    private const MARKER='_weact_next_account_fixture_run';
    private const GRANT='_weact_next_account_fixture_grant';
    private const POLICY='_weact_client_permissions';
    private static bool $writing=false;
    private static ?object $storage=null;
    private static function uuid(mixed $v): bool{return is_string($v) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$v)===1;}
    private static function sha(mixed $v): bool{return is_string($v) && preg_match('/^[a-f0-9]{64}$/D',$v)===1;}
    private static function date(mixed $v): bool
    {
        if(!is_string($v) || preg_match('/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/D',$v)!==1)return false;
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z',$v,new \DateTimeZone('UTC'));return $date!==false && $date->format('Y-m-d\TH:i:s\Z')===$v;
    }
    private static function version(mixed $v): bool{return is_string($v) && preg_match('/^sha256:[a-f0-9]{64}$/D',$v)===1;}
    private static function error(string $code,int $status): \WP_Error{return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.','CONFLICT'=>'계정 자료가 변경되었습니다. 다시 확인해 주세요.','WRITE_DISABLED'=>'저장 연결을 준비 중입니다.','NO_CHANGE'=>'변경된 계정 자료가 없습니다.',default=>'저장하지 못했습니다. 다시 시도해 주세요.'},['status'=>$status]);}
    private static function deny(string $code,int $status): never{throw new ClientAccountMutationDenied(self::error($code,$status));}
    private static function check(bool $v): void{if(!$v)throw new \RuntimeException('Account storage unavailable');}
    private static function checked(mixed $v): mixed{global $wpdb;self::check($wpdb===self::$storage);self::check($v!==false && ($wpdb->last_error??'')==='');return $v;}
    private static function encode(array $v): string{return json_encode($v,JSON_THROW_ON_ERROR);}
    private static function hash(mixed $v): string{return hash('sha256',serialize($v));}
    public static function enabled(): bool
    {
        global $wpdb;
        return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture' && getenv('WEACT_DATA_SCOPE')==='weact-new'
            && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $wpdb->users==='weactnew_users' && $wpdb->usermeta==='weactnew_usermeta' && $wpdb->options==='weactnew_options';
    }
    public static function optionName(string $run): string{if(!self::uuid($run))throw new \DomainException('Invalid account owner');return 'weact_next_account_'.str_replace('-','',$run);}
    private static function scalarRows(int $id,string $key,bool $ownership=false): array
    {
        global $wpdb;$wpdb->last_error='';$rows=get_user_meta($id,$key,false);
        self::check(($wpdb->last_error??'')==='' && is_array($rows) && array_is_list($rows));if($ownership && count($rows)>1)self::deny('FORBIDDEN',403);self::check(count($rows)<=1);return $rows;
    }
    private static function fresh(int $id): ?\WP_User{clean_user_cache($id);wp_cache_delete($id,'user_meta');$u=get_userdata($id);return $u instanceof \WP_User && $u->ID===$id?$u:null;}
    private static function authority(): array
    {
        $old=get_current_user_id();if($old>0)self::fresh($old);wp_set_current_user(0);$session=CmsLogout::session();if($session instanceof \WP_Error)throw new ClientAccountMutationDenied($session);
        $id=$session['actor']['id'];$u=self::fresh($id);if(!$u)self::deny('AUTH_REQUIRED',401);
        $snapshot=self::snapshot();if($snapshot['actor']!==$session['actor'] || $snapshot['delegation']['delete']!==true)self::deny('FORBIDDEN',403);
        self::check(is_string($u->user_pass) && strlen($u->user_pass)>0 && strlen($u->user_pass)<=4096);
        return ['id'=>$id,'label'=>$u->display_name,'roles'=>$u->roles,'caps'=>$u->allcaps,'passwordHash'=>$u->user_pass,'cookie'=>$_COOKIE[LOGGED_IN_COOKIE]??null,'expiresAt'=>$session['expiresAt']];
    }
    private static function owner(array $authority,int $target,array $ledger): void
    {
        if(!self::enabled())self::deny('WRITE_DISABLED',503);$run=$ledger['run'];$compact=str_replace('-','',$run);
        $expected=['version'=>1,'run'=>$run,'actor'=>$authority['id'],'target'=>$target,'expiresAt'=>$ledger['expiresAt']];
        if($ledger['actor']!==$authority['id'] || $ledger['target']!==$target || $ledger['expiresAt']<=time() || $ledger['expiresAt']>time()+86400 || $target===$authority['id'])self::deny('FORBIDDEN',403);
        foreach([$authority['id']=>'nextcms_account_actor_'.$compact,$target=>'nextcms_account_client_'.$compact]as$id=>$login){
            $u=self::fresh($id);if(!$u || $u->user_login!==$login || self::scalarRows($id,self::MARKER,true)!==[$run] || self::scalarRows($id,self::GRANT,true)!==[$expected])self::deny('FORBIDDEN',403);
            $disabled=self::scalarRows($id,'_weact_client_disabled');self::check(in_array($disabled[0]??null,[null,'','0','1'],true));if($id===$authority['id'] && ($disabled[0]??null)==='1')self::deny('AUTH_REQUIRED',401);
            if($id===$target && ($u->roles!==['weact_client'] || user_can($u,'manage_options') || ($u->allcaps['weact_manage_client_policies']??null)===true))self::deny('FORBIDDEN',403);
        }
    }
    private static function ledger(string $run,bool $lock): array
    {
        global $wpdb;$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT option_id,CASE WHEN OCTET_LENGTH(option_value)<=524288 THEN option_value ELSE NULL END AS option_value FROM {$wpdb->options} WHERE option_name=%s".($lock?' FOR UPDATE':''),self::optionName($run)),ARRAY_A));
        self::check(is_array($rows) && count($rows)<=1);if($rows===[])self::deny('FORBIDDEN',403);$row=$rows[0];self::check(is_array($row) && isset($row['option_id']) && is_string($row['option_value']??null));self::nativeId($row['option_id']);
        $value=json_decode($row['option_value'],true,32,JSON_THROW_ON_ERROR);
        self::check(is_array($value) && self::encode($value)===$row['option_value'] && array_keys($value)===['version','run','actor','target','expiresAt','receipts'] && $value['version']===1 && $value['run']===$run
            && is_int($value['actor']) && $value['actor']>0 && $value['actor']<=9007199254740991 && is_int($value['target']) && $value['target']>0 && $value['target']<=9007199254740991 && is_int($value['expiresAt']) && is_array($value['receipts']) && count($value['receipts'])<=100);
        foreach($value['receipts']as$id=>$receipt){
            self::check(self::uuid($id) && is_array($receipt) && array_keys($receipt)===['actor','target','operation','requestHash','beforeVersion','afterVersion','afterRawHash','cohortHash','authorityHash','changedAt']
                && $receipt['actor']===$value['actor'] && $receipt['target']===$value['target'] && $receipt['operation']==='delete' && self::sha($receipt['requestHash']) && self::version($receipt['beforeVersion']) && self::version($receipt['afterVersion'])
                && self::sha($receipt['afterRawHash']) && self::sha($receipt['cohortHash']) && self::sha($receipt['authorityHash']) && self::date($receipt['changedAt']));

        }
        return ['row'=>$row,'value'=>$value];
    }
    private static function transaction(): void{global $wpdb;$v=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));self::check($v===1 || $v==='1');}
    private static function nativeId(mixed $v): int{self::check((is_int($v) || (is_string($v) && preg_match('/^[1-9][0-9]*$/D',$v))) && (int)$v>0 && (int)$v<=9007199254740991 && (string)(int)$v===(string)$v);return (int)$v;}
    private static function metaRow(int $id,string $key): ?array
    {
        global $wpdb;$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT umeta_id,user_id,meta_key,CASE WHEN OCTET_LENGTH(meta_value)<=65536 THEN meta_value ELSE NULL END AS meta_value FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d AND meta_key=%s AND BINARY meta_key=BINARY %s ORDER BY umeta_id LIMIT 2 FOR UPDATE",$id,$key,$key),ARRAY_A));
        self::check(is_array($rows) && count($rows)<=1);if($rows===[])return null;$r=$rows[0];self::check(is_array($r) && self::nativeId($r['user_id'])===$id && $r['meta_key']===$key && is_string($r['meta_value']) && strlen($r['meta_value'])<=65536);self::nativeId($r['umeta_id']);return $r;
    }
    /** Lock complete user_id index ranges at RR, including an absent policy's
     * insertion gap. Locking a wp_users row alone does not fence WP meta inserts. */
    private static function cohort(): array
    {
        global $wpdb;$users=self::checked($wpdb->get_results("SELECT ID,user_login,display_name FROM {$wpdb->users} ORDER BY ID LIMIT 1001 FOR UPDATE",ARRAY_A));self::check(is_array($users) && count($users)<=1000);$out=[];$bytes=0;$previous=0;
        foreach($users as$u){self::check(is_array($u));$id=self::nativeId($u['ID']);self::check($id>$previous);$previous=$id;
            self::check(is_string($u['user_login']) && is_string($u['display_name']));
            $ids=self::checked($wpdb->get_results($wpdb->prepare("SELECT umeta_id,user_id,meta_key,CASE WHEN OCTET_LENGTH(meta_value)<=65536 THEN meta_value ELSE NULL END AS meta_value FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d ORDER BY umeta_id LIMIT 1001 FOR UPDATE",$id),ARRAY_A));self::check(is_array($ids) && count($ids)<=1000);
            $lastMeta=0;foreach($ids as$row){self::check(is_array($row));$metaId=self::nativeId($row['umeta_id']);self::check($metaId>$lastMeta && self::nativeId($row['user_id'])===$id && is_string($row['meta_key']) && strlen($row['meta_key'])<=1024 && is_string($row['meta_value']) && strlen($row['meta_value'])<=65536);$lastMeta=$metaId;}
            $metadata=[];foreach([$wpdb->prefix.'capabilities','_weact_client_disabled',self::POLICY,'session_tokens','_application_passwords']as$key)$metadata[$key]=self::metaRow($id,$key);
            $out[]=['user'=>$u,'metadata'=>$metadata,'allMetadata'=>$ids];$bytes+=strlen(serialize($out[array_key_last($out)]));self::check($bytes<=8388608);
        }return $out;
    }
    private static function snapshot(): array{$v=ClientManagementBridge::snapshot('accounts');if($v instanceof \WP_Error)throw new ClientAccountMutationDenied($v);return $v;}
    private static function fence(array $authority,int $target,array $ledger): void
    {
        if(self::authority()!==$authority)self::deny('FORBIDDEN',403);self::owner($authority,$target,$ledger);self::transaction();
    }
    private static function authorityHash(array $a): string{return self::hash(['id'=>$a['id'],'roles'=>$a['roles'],'caps'=>$a['caps']]);}
    private static function credentials(int $id): array{return ['disabled'=>self::metaRow($id,'_weact_client_disabled'),'sessionTokens'=>self::metaRow($id,'session_tokens'),'applicationPasswords'=>self::metaRow($id,'_application_passwords')];}
    private static function expected(array $snapshot,int $target): array
    {
        foreach($snapshot['clients']as&$client)if($client['id']===$target)$client['disabled']=true;unset($client);
        $managers=0;foreach($snapshot['clients']as$c)if(!$c['disabled'] && ($c['delegation']['create'] || $c['delegation']['delete']))++$managers;
        foreach($snapshot['clients']as&$c){$c['protectedReasons']=[];if($c['id']===$snapshot['actor']['id'])$c['protectedReasons'][]='self';if(!$c['disabled'] && $managers===1 && ($c['delegation']['create'] || $c['delegation']['delete']))$c['protectedReasons'][]='last_account_manager';}unset($c);
        $payload=['actor'=>$snapshot['actor'],'canEdit'=>false,'delegation'=>$snapshot['delegation'],'clients'=>$snapshot['clients']];$snapshot['version']='sha256:'.hash('sha256',json_encode($payload,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));return $snapshot;
    }
    public static function apply(array $input): array|\WP_Error
    {
        $input=ClientAccountChangeInput::validate($input);if($input instanceof \WP_Error)return $input;if(!self::enabled())return self::error('WRITE_DISABLED',503);
        if($input['operation']==='create')return class_exists(ClientAccountCreation::class)?ClientAccountCreation::apply($input):self::error('WRITE_DISABLED',503);
        global $wpdb;$originalDb=$wpdb;$owned=false;$entered=false;$connectionGuard=null;$driver=null;$mode=null;$oldSuppression=null;$result=null;$run=null;
        try{
            self::check(!self::$writing);self::$writing=true;$entered=true;self::$storage=$originalDb;
            if(class_exists('wpdb') && $wpdb instanceof \wpdb){$handle=$wpdb->dbh;self::check($handle instanceof \mysqli);$thread=mysqli_thread_id($handle);$driver=new \mysqli_driver;$mode=$driver->report_mode;mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);$oldSuppression=$wpdb->suppress_errors(true);
                $connectionGuard=static function($sql)use($wpdb,$handle,$thread){if(($GLOBALS['wpdb']??null)!==$wpdb || $wpdb->dbh!==$handle || mysqli_thread_id($handle)!==$thread)throw new \RuntimeException('Account connection changed');mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);return $sql;};add_filter('query',$connectionGuard,PHP_INT_MAX);}
            self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true));self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.autocommit')),[1,'1'],true));
            // Direct credential metadata revocation is only valid for the native WP manager.
            self::check(apply_filters('session_token_manager','WP_User_Meta_Session_Tokens')==='WP_User_Meta_Session_Tokens');
            foreach([$wpdb->users,$wpdb->usermeta,$wpdb->options]as$table)self::check(self::checked($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',$table)))==='InnoDB');
            self::check(in_array(self::checked($wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s AND INDEX_NAME='user_id' AND COLUMN_NAME='user_id' AND SEQ_IN_INDEX=1 AND INDEX_TYPE='BTREE'",$wpdb->usermeta))),[1,'1'],true));
            $authority=self::authority();$markers=self::scalarRows($authority['id'],self::MARKER,true);if(count($markers)!==1 || !self::uuid($markers[0]))self::deny('FORBIDDEN',403);$run=$markers[0];
            $initial=self::ledger($run,false);self::owner($authority,$input['targetId'],$initial['value']);
            self::checked($wpdb->query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'));$owned=true;self::checked($wpdb->query('START TRANSACTION'));self::transaction();self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.tx_isolation')),['REPEATABLE-READ','REPEATABLE READ'],true));
            $cohort=self::cohort();$locked=self::ledger($run,true);$ledger=$locked['value'];if($ledger!==$initial['value'])self::deny('CONFLICT',409);self::fence($authority,$input['targetId'],$ledger);
            $snapshot=self::snapshot();$patch=ClientAccountChangeInput::audit($input);self::check(is_array($patch));$requestHash=self::hash(['actor'=>$authority['id'],'patch'=>$patch]);$before=self::credentials($input['targetId']);$receipt=$ledger['receipts'][$input['mutationId']]??null;
            if($receipt!==null){
                if($receipt['requestHash']!==$requestHash || $receipt['beforeVersion']!==$input['version'] || $receipt['afterVersion']!==$snapshot['version'] || $receipt['afterRawHash']!==self::hash($before) || $receipt['cohortHash']!==self::hash($cohort) || $receipt['authorityHash']!==self::authorityHash($authority))self::deny('CONFLICT',409);
                if(wp_check_password($input['reauthPassword'],$authority['passwordHash'],$authority['id'])!==true)self::deny('FORBIDDEN',403);
                if(($before['disabled']['meta_value']??null)!=='1' || $before['sessionTokens']!==null || $before['applicationPasswords']!==null)self::deny('CONFLICT',409);
                self::fence($authority,$input['targetId'],$ledger);if(self::snapshot()!==$snapshot || self::cohort()!==$cohort || self::credentials($input['targetId'])!==$before)self::deny('CONFLICT',409);
            }else{
                if(count($ledger['receipts'])>=100)throw new \RuntimeException('Account ledger full');
                $reauth=ClientAccountReauthentication::authorize($input);if($reauth instanceof \WP_Error)throw new ClientAccountMutationDenied($reauth);
                if($reauth!==['actorId'=>$authority['id'],'operation'=>'delete','version'=>$snapshot['version'],'targetId'=>$input['targetId']] || $snapshot['version']!==$input['version'])self::deny('CONFLICT',409);
                self::fence($authority,$input['targetId'],$ledger);$disabled=$before['disabled'];self::check($disabled===null || in_array($disabled['meta_value'],['','0'],true));self::transaction();
                if($disabled!==null)$changed=self::checked($wpdb->query($wpdb->prepare("UPDATE {$wpdb->usermeta} SET meta_value=%s WHERE umeta_id=%d AND BINARY meta_value=BINARY %s AND user_id=%d AND meta_key=%s AND BINARY meta_key=BINARY %s",'1',self::nativeId($disabled['umeta_id']),$disabled['meta_value'],$input['targetId'],'_weact_client_disabled','_weact_client_disabled')));
                else $changed=self::checked($wpdb->query($wpdb->prepare("INSERT INTO {$wpdb->usermeta} (user_id,meta_key,meta_value) SELECT %d,%s,%s FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d AND meta_key=%s AND BINARY meta_key=BINARY %s)",$input['targetId'],'_weact_client_disabled','1',$input['targetId'],'_weact_client_disabled','_weact_client_disabled')));
                if($changed!==1)self::deny('CONFLICT',409);
                foreach(['sessionTokens'=>'session_tokens','applicationPasswords'=>'_application_passwords']as$name=>$key)if($before[$name]!==null){$row=$before[$name];self::transaction();$n=self::checked($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->usermeta} WHERE umeta_id=%d AND user_id=%d AND meta_key=%s AND BINARY meta_key=BINARY %s AND BINARY meta_value=BINARY %s",self::nativeId($row['umeta_id']),$input['targetId'],$key,$key,$row['meta_value'])));if($n!==1)self::deny('CONFLICT',409);}
                clean_user_cache($input['targetId']);wp_cache_delete($input['targetId'],'user_meta');$saved=self::credentials($input['targetId']);self::check(($saved['disabled']['meta_value']??null)==='1' && $saved['sessionTokens']===null && $saved['applicationPasswords']===null);
                $expected=self::expected($snapshot,$input['targetId']);if(self::snapshot()!==$expected)self::deny('CONFLICT',409);
                $freshCohort=self::cohort();
                // Compare unrelated raw rows exactly; the intended three-key delta is explicit.
                $preserved=$freshCohort;foreach($preserved as$i=>&$c)if(self::nativeId($c['user']['ID'])===$input['targetId']){
                    $keys=['_weact_client_disabled','session_tokens','_application_passwords'];
                    $other=static fn($row)=>!in_array($row['meta_key'],$keys,true);
                    if(array_values(array_filter($c['allMetadata'],$other))!==array_values(array_filter($cohort[$i]['allMetadata'],$other)))self::deny('CONFLICT',409);
                    foreach($keys as$key)$c['metadata'][$key]=$cohort[$i]['metadata'][$key];$c['allMetadata']=$cohort[$i]['allMetadata'];
                }unset($c);if($preserved!==$cohort)self::deny('CONFLICT',409);
                self::fence($authority,$input['targetId'],$ledger);
                $receipt=['actor'=>$authority['id'],'target'=>$input['targetId'],'operation'=>'delete','requestHash'=>$requestHash,'beforeVersion'=>$snapshot['version'],'afterVersion'=>$expected['version'],'afterRawHash'=>self::hash($saved),'cohortHash'=>self::hash($freshCohort),'authorityHash'=>self::authorityHash($authority),'changedAt'=>gmdate('Y-m-d\\TH:i:s\\Z')];$ledger['receipts'][$input['mutationId']]=$receipt;$encoded=self::encode($ledger);self::check(strlen($encoded)<=524288);self::transaction();
                $changed=self::checked($wpdb->query($wpdb->prepare("UPDATE {$wpdb->options} SET option_value=%s WHERE option_id=%d AND BINARY option_value=BINARY %s AND option_name=%s",$encoded,self::nativeId($locked['row']['option_id']),$locked['row']['option_value'],self::optionName($run))));if($changed!==1)self::deny('CONFLICT',409);
                if(self::ledger($run,true)['value']!==$ledger)self::deny('CONFLICT',409);self::fence($authority,$input['targetId'],$ledger);if(self::snapshot()!==$expected || self::cohort()!==$freshCohort || self::credentials($input['targetId'])!==$saved)self::deny('CONFLICT',409);$snapshot=$expected;
            }
            self::transaction();self::checked($wpdb->query('COMMIT'));self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true));$owned=false;
            if(self::authority()!==$authority)self::deny('FORBIDDEN',403);self::owner($authority,$input['targetId'],$ledger);
            if(self::snapshot()!==$snapshot || self::ledger($run,false)['value']!==$ledger || self::hash(self::credentials($input['targetId']))!==$receipt['afterRawHash'] || self::hash(self::cohort())!==$receipt['cohortHash'])self::deny('CONFLICT',409);
            self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true));self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.autocommit')),[1,'1'],true));
            $result=['actorId'=>$authority['id'],'operation'=>'delete','targetId'=>$input['targetId'],'version'=>$snapshot['version'],'mutationId'=>$input['mutationId'],'replayed'=>isset($initial['value']['receipts'][$input['mutationId']])];
        }catch(ClientAccountMutationDenied $e){$result=$e->error;}catch(\Throwable $e){$result=self::error('SOURCE_UNAVAILABLE',503);}
        finally{
            if($owned){$observedDb=$wpdb;$wpdb=$originalDb;try{$active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));if($active===1 || $active==='1'){self::checked($wpdb->query('ROLLBACK'));$active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));}self::check($active===0 || $active==='0');}catch(\Throwable $e){$result=self::error('SOURCE_UNAVAILABLE',503);}finally{$wpdb=$observedDb;}}
            foreach(array_filter([$authority['id']??null,$input['targetId']??null])as$id)try{clean_user_cache($id);wp_cache_delete($id,'user_meta');}catch(\Throwable $ignored){}
            if($run!==null)foreach([self::optionName($run),'alloptions','notoptions']as$key)try{wp_cache_delete($key,'options');}catch(\Throwable $ignored){}
            try{if($connectionGuard!==null)remove_filter('query',$connectionGuard,PHP_INT_MAX);}catch(\Throwable $ignored){$result=self::error('SOURCE_UNAVAILABLE',503);}
            try{if($driver!==null)mysqli_report($mode);}catch(\Throwable $ignored){$result=self::error('SOURCE_UNAVAILABLE',503);}
            try{if($oldSuppression!==null)$wpdb->suppress_errors($oldSuppression);}catch(\Throwable $ignored){$result=self::error('SOURCE_UNAVAILABLE',503);}
            if($entered){self::$storage=null;self::$writing=false;}
        }
        return $result??self::error('SOURCE_UNAVAILABLE',503);
    }
}
