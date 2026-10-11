<?php
declare(strict_types=1);
namespace Weact;
final class ClientAccountCreationDenied extends \RuntimeException
{
    public function __construct(public readonly \WP_Error $error){parent::__construct('Account mutation denied');}
}
/** Unregistered, fixture-only native CAS. Passwords are never ledger material. */
final class ClientAccountCreation
{
    private const MARKER='_weact_next_account_create_fixture_run';
    private const GRANT='_weact_next_account_create_fixture_grant';
    private const POLICY='_weact_client_permissions';
    private static bool $writing=false;
    private static bool $control=false;
    private static bool $allowDml=false;
    private static ?array $pin=null;
    private static function uuid(mixed $v): bool{return is_string($v) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$v)===1;}
    private static function sha(mixed $v): bool{return is_string($v) && preg_match('/^[a-f0-9]{64}$/D',$v)===1;}
    private static function date(mixed $v): bool
    {
        if(!is_string($v) || preg_match('/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/D',$v)!==1)return false;
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z',$v,new \DateTimeZone('UTC'));return $date!==false && $date->format('Y-m-d\TH:i:s\Z')===$v;
    }
    private static function version(mixed $v): bool{return is_string($v) && preg_match('/^sha256:[a-f0-9]{64}$/D',$v)===1;}
    private static function error(string $code,int $status): \WP_Error{return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.','CONFLICT'=>'계정 자료가 변경되었습니다. 다시 확인해 주세요.','WRITE_DISABLED'=>'저장 연결을 준비 중입니다.','NO_CHANGE'=>'변경된 계정 자료가 없습니다.',default=>'저장하지 못했습니다. 다시 시도해 주세요.'},['status'=>$status]);}
    private static function deny(string $code,int $status): never{throw new ClientAccountCreationDenied(self::error($code,$status));}
    private static function check(bool $v): void{if(!$v)throw new \RuntimeException('Account storage unavailable');}
    private static function connection(): void{global $wpdb;self::check(self::$pin!==null && $wpdb===self::$pin[0]);if(self::$pin[1]!==null)self::check($wpdb->dbh===self::$pin[1] && mysqli_thread_id(self::$pin[1])===self::$pin[2]);}
    private static function checked(mixed $v): mixed{global $wpdb;self::connection();self::check($v!==false && ($wpdb->last_error??'')==='');return $v;}
    private static function queryAllowed(string $sql,bool $control): bool{return preg_match('/^\s*(?:SELECT|INSERT|UPDATE|DELETE)\b/i',$sql)===1 || ($control && in_array($sql,['SET TRANSACTION ISOLATION LEVEL REPEATABLE READ','START TRANSACTION','COMMIT','ROLLBACK'],true));}
    private static function control(string $sql): void{global $wpdb;self::check(!self::$control);if($sql==='COMMIT' || $sql==='ROLLBACK')self::$allowDml=false;self::$control=true;try{self::checked($wpdb->query($sql));if($sql==='START TRANSACTION')self::$allowDml=true;}finally{self::$control=false;}}
    private static function encode(array $v): string{return json_encode($v,JSON_THROW_ON_ERROR);}
    private static function hash(mixed $v): string{return hash('sha256',serialize($v));}
    public static function enabled(): bool
    {
        global $wpdb;
        return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture' && getenv('WEACT_DATA_SCOPE')==='weact-new'
            && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $wpdb->users==='weactnew_users' && $wpdb->usermeta==='weactnew_usermeta' && $wpdb->options==='weactnew_options';
    }
    public static function optionName(string $run): string{if(!self::uuid($run))throw new \DomainException('Invalid account owner');return 'weact_next_account_create_'.str_replace('-','',$run);}
    private static function scalarRows(int $id,string $key,bool $ownership=false): array
    {
        global $wpdb;$wpdb->last_error='';$rows=get_user_meta($id,$key,false);
        self::check(($wpdb->last_error??'')==='' && is_array($rows) && array_is_list($rows));if($ownership && count($rows)>1)self::deny('FORBIDDEN',403);self::check(count($rows)<=1);return $rows;
    }
    private static function fresh(int $id): ?\WP_User{clean_user_cache($id);wp_cache_delete($id,'user_meta');$u=get_userdata($id);return $u instanceof \WP_User && $u->ID===$id?$u:null;}
    private static function authority(): array
    {
        $old=get_current_user_id();if($old>0)self::fresh($old);wp_set_current_user(0);$session=CmsLogout::session();if($session instanceof \WP_Error)throw new ClientAccountCreationDenied($session);
        $id=$session['actor']['id'];$u=self::fresh($id);if(!$u)self::deny('AUTH_REQUIRED',401);
        $snapshot=self::snapshot();if($snapshot['actor']!==$session['actor'] || $snapshot['delegation']['create']!==true)self::deny('FORBIDDEN',403);
        self::check(is_string($u->user_pass) && strlen($u->user_pass)>0 && strlen($u->user_pass)<=4096);
        return ['id'=>$id,'label'=>$u->display_name,'roles'=>$u->roles,'caps'=>$u->allcaps,'passwordHash'=>$u->user_pass,'cookie'=>$_COOKIE[LOGGED_IN_COOKIE]??null,'expiresAt'=>$session['expiresAt']];
    }
    private static function owner(array $authority,array $ledger): void
    {
        if(!self::enabled())self::deny('WRITE_DISABLED',503);$run=$ledger['run'];$compact=str_replace('-','',$run);
        $expected=['version'=>1,'run'=>$run,'actor'=>$authority['id'],'allowedLogin'=>$ledger['allowedLogin'],'expiresAt'=>$ledger['expiresAt']];
        if($ledger['actor']!==$authority['id'] || $ledger['expiresAt']<=time() || $ledger['expiresAt']>time()+86400 || $ledger['allowedLogin']!=='nextcms_account_client_'.$compact)self::deny('FORBIDDEN',403);
        $u=self::fresh($authority['id']);if(!$u || $u->user_login!=='nextcms_account_actor_'.$compact || self::scalarRows($u->ID,self::MARKER,true)!==[$run] || self::scalarRows($u->ID,self::GRANT,true)!==[$expected])self::deny('FORBIDDEN',403);
        if((self::scalarRows($u->ID,'_weact_client_disabled')[0]??null)==='1')self::deny('AUTH_REQUIRED',401);
    }
    private static function ledger(string $run,bool $lock): array
    {
        global $wpdb;$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT option_id,option_name,CASE WHEN OCTET_LENGTH(option_value)<=524288 THEN option_value ELSE NULL END AS option_value FROM {$wpdb->options} WHERE option_name=%s AND BINARY option_name=BINARY %s".($lock?' FOR UPDATE':''),self::optionName($run),self::optionName($run)),ARRAY_A));
        self::check(is_array($rows) && count($rows)<=1);if($rows===[])self::deny('FORBIDDEN',403);$row=$rows[0];self::check(is_array($row) && array_keys($row)===['option_id','option_name','option_value'] && $row['option_name']===self::optionName($run) && isset($row['option_id']) && is_string($row['option_value']??null));self::nativeId($row['option_id']);
        $v=json_decode($row['option_value'],true,32,JSON_THROW_ON_ERROR);
        self::check(is_array($v) && self::encode($v)===$row['option_value'] && array_keys($v)===['version','run','actor','allowedLogin','expiresAt','receipts'] && $v['version']===1 && $v['run']===$run && is_int($v['actor']) && $v['actor']>0 && $v['actor']<=9007199254740991 && is_string($v['allowedLogin']) && $v['allowedLogin']==='nextcms_account_client_'.str_replace('-','',$run) && is_int($v['expiresAt']) && is_array($v['receipts']) && count($v['receipts'])<=100);
        foreach($v['receipts']as$id=>$r)self::check(self::uuid($id) && is_array($r) && array_keys($r)===['actor','target','operation','requestHash','beforeVersion','afterVersion','afterRawHash','cohortHash','authorityHash','changedAt'] && $r['actor']===$v['actor'] && is_int($r['target']) && $r['target']>0 && $r['target']<=9007199254740991 && $r['target']!==$v['actor'] && $r['operation']==='create' && self::sha($r['requestHash']) && self::version($r['beforeVersion']) && self::version($r['afterVersion']) && $r['beforeVersion']!==$r['afterVersion'] && self::sha($r['afterRawHash']) && self::sha($r['cohortHash']) && self::sha($r['authorityHash']) && self::date($r['changedAt']));
        return ['row'=>$row,'value'=>$v];
    }
    private static function transaction(): void{global $wpdb;$v=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));self::check($v===1 || $v==='1');}
    private static function nativeId(mixed $v): int{self::check((is_int($v) || (is_string($v) && preg_match('/^[1-9][0-9]*$/D',$v))) && (int)$v>0 && (int)$v<=9007199254740991 && (string)(int)$v===(string)$v);return (int)$v;}
    /** Lock complete user_id index ranges at RR, including an absent policy's
     * insertion gap. Locking a wp_users row alone does not fence WP meta inserts. */
    private static function cohort(): array
    {
        global $wpdb;$fields=['ID','user_login','user_pass','user_nicename','user_email','user_url','user_registered','user_status','display_name'];
        $select=['ID'];foreach(array_slice($fields,1)as$field)$select[]="CASE WHEN OCTET_LENGTH($field)<=65536 THEN $field ELSE NULL END AS $field";
        $users=self::checked($wpdb->get_results('SELECT '.implode(',',$select)." FROM {$wpdb->users} ORDER BY ID LIMIT 1001 FOR UPDATE",ARRAY_A));self::check(is_array($users) && array_is_list($users) && count($users)<=1000);$out=[];$bytes=0;$previous=0;
        foreach($users as$u){self::check(is_array($u));$keys=array_keys($u);sort($keys);$expected=$fields;sort($expected);self::check($keys===$expected);$id=self::nativeId($u['ID']);self::check($id>$previous);$previous=$id;
            foreach(array_slice($fields,1)as$field)self::check(is_string($u[$field]) && strlen($u[$field])<=65536 && mb_check_encoding($u[$field],'UTF-8'));
            $ids=self::checked($wpdb->get_results($wpdb->prepare("SELECT umeta_id FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d ORDER BY umeta_id LIMIT 1001 FOR UPDATE",$id),ARRAY_A));self::check(is_array($ids) && array_is_list($ids) && count($ids)<=1000);
            $sum=self::checked($wpdb->get_var($wpdb->prepare("SELECT COALESCE(SUM(OCTET_LENGTH(meta_key)+OCTET_LENGTH(meta_value)+32),0) FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d",$id)));self::check((is_int($sum) || is_string($sum)) && preg_match('/^(?:0|[1-9][0-9]*)$/D',(string)$sum)===1 && strlen((string)$sum)<=8 && (int)$sum<=8388608-$bytes);
            $meta=self::checked($wpdb->get_results($wpdb->prepare("SELECT umeta_id,user_id,meta_key,CASE WHEN OCTET_LENGTH(meta_value)<=65536 THEN meta_value ELSE NULL END AS meta_value FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d ORDER BY umeta_id LIMIT 1001 FOR UPDATE",$id),ARRAY_A));self::check(is_array($meta) && array_is_list($meta) && count($meta)===count($ids));$last=0;
            foreach($meta as$i=>$r){self::check(is_array($r) && array_keys($r)===['umeta_id','user_id','meta_key','meta_value']);$mid=self::nativeId($r['umeta_id']);self::check($mid>$last && $mid===self::nativeId($ids[$i]['umeta_id']) && self::nativeId($r['user_id'])===$id && is_string($r['meta_key']) && strlen($r['meta_key'])<=255 && is_string($r['meta_value']) && strlen($r['meta_value'])<=65536);$last=$mid;}
            $out[]=['user'=>$u,'metadata'=>$meta];$bytes+=strlen(serialize($out[array_key_last($out)]));self::check($bytes<=8388608);
        }return $out;
    }
    private static function snapshot(): array{$v=ClientManagementBridge::snapshot('accounts');if($v instanceof \WP_Error)throw new ClientAccountCreationDenied($v);return $v;}
    private static function fence(array $authority,array $ledger): void
    {
        if(self::authority()!==$authority)self::deny('FORBIDDEN',403);self::owner($authority,$ledger);self::transaction();
    }
    private static function authorityHash(array $a): string{return self::hash(['id'=>$a['id'],'roles'=>$a['roles'],'caps'=>$a['caps']]);}
    private static function minimal(int $target,array $ledger,string $label): void
    {
        self::check($target!==$ledger['actor']);$u=self::fresh($target);$grant=['version'=>1,'run'=>$ledger['run'],'actor'=>$ledger['actor'],'allowedLogin'=>$ledger['allowedLogin'],'expiresAt'=>$ledger['expiresAt']];
        self::check($u!==null && $u->user_login===$ledger['allowedLogin'] && $u->display_name===$label && $u->user_email==='' && $u->roles===['weact_client'] && $u->caps===['weact_client'=>true]);
        foreach($u->allcaps as$cap=>$enabled)self::check(in_array($cap,['read','weact_manage','weact_client'],true) && $enabled===true);
        self::check(($u->allcaps['read']??null)===true && ($u->allcaps['weact_manage']??null)===true && ($u->allcaps['weact_client']??null)===true && !user_can($u,'manage_options'));
        self::check(self::scalarRows($target,self::MARKER)===[$ledger['run']] && self::scalarRows($target,self::GRANT)===[$grant] && self::scalarRows($target,'_weact_client_disabled')===['0'] && self::scalarRows($target,self::POLICY)===[['version'=>1,'resources'=>[],'accounts'=>['create'=>false,'delete'=>false]]] && self::scalarRows($target,'session_tokens')===[] && self::scalarRows($target,'_application_passwords')===[]);
    }
    private static function targetRaw(array $cohort,int $id): array{foreach($cohort as$row)if(self::nativeId($row['user']['ID'])===$id)return $row;throw new \RuntimeException('Created account missing');}
    private static function expected(array $snapshot,int $target,string $label): array
    {
        $snapshot['clients'][]=['id'=>$target,'label'=>$label,'disabled'=>false,'delegation'=>['create'=>false,'delete'=>false],'protectedReasons'=>[]];usort($snapshot['clients'],static fn($a,$b)=>$a['id']<=>$b['id']);
        $payload=['actor'=>$snapshot['actor'],'canEdit'=>false,'delegation'=>$snapshot['delegation'],'clients'=>$snapshot['clients']];$snapshot['version']='sha256:'.hash('sha256',json_encode($payload,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));return $snapshot;
    }
    public static function apply(array $input): array|\WP_Error
    {
        $input=ClientAccountChangeInput::validate($input);if($input instanceof \WP_Error)return $input;
        if(!self::enabled() || $input['operation']!=='create')return self::error('WRITE_DISABLED',503);
        global $wpdb;$owned=false;$entered=false;$connectionGuard=null;$driver=null;$mode=null;$oldSuppression=null;$result=null;$run=null;$target=null;
        try{
            self::check(!self::$writing);self::$writing=true;$entered=true;self::$pin=[$wpdb,null,null];
            if(class_exists('wpdb') && $wpdb instanceof \wpdb){$handle=$wpdb->dbh;self::check($handle instanceof \mysqli);$thread=mysqli_thread_id($handle);self::$pin=[$wpdb,$handle,$thread];$driver=new \mysqli_driver;$mode=$driver->report_mode;mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);$oldSuppression=$wpdb->suppress_errors(true);
            }
            $connectionGuard=static function($sql)use($driver){self::connection();self::check(is_string($sql) && self::queryAllowed($sql,self::$control));self::check(self::$allowDml || preg_match('/^\s*(?:INSERT|UPDATE|DELETE)\b/i',$sql)!==1);if($driver!==null)mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);return $sql;};add_filter('query',$connectionGuard,PHP_INT_MAX);
            self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true));self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.autocommit')),[1,'1'],true));
            self::check(apply_filters('session_token_manager','WP_User_Meta_Session_Tokens')==='WP_User_Meta_Session_Tokens');
            foreach([$wpdb->users,$wpdb->usermeta,$wpdb->options]as$table)self::check(self::checked($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',$table)))==='InnoDB');
            self::check(in_array(self::checked($wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s AND INDEX_NAME='user_id' AND COLUMN_NAME='user_id' AND SEQ_IN_INDEX=1 AND INDEX_TYPE='BTREE'",$wpdb->usermeta))),[1,'1'],true));
            $authority=self::authority();$markers=self::scalarRows($authority['id'],self::MARKER,true);if(count($markers)!==1 || !self::uuid($markers[0]))self::deny('FORBIDDEN',403);$run=$markers[0];
            $initial=self::ledger($run,false);self::owner($authority,$initial['value']);if($input['login']!==$initial['value']['allowedLogin'])self::deny('FORBIDDEN',403);
            self::control('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');$owned=true;self::control('START TRANSACTION');self::transaction();self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.tx_isolation')),['REPEATABLE-READ','REPEATABLE READ'],true));
            $cohort=self::cohort();$locked=self::ledger($run,true);$ledger=$locked['value'];if($ledger!==$initial['value'])self::deny('CONFLICT',409);self::fence($authority,$ledger);
            $snapshot=self::snapshot();$patch=ClientAccountChangeInput::audit($input);self::check(is_array($patch));$requestHash=self::hash(['actor'=>$authority['id'],'patch'=>$patch]);$receipt=$ledger['receipts'][$input['mutationId']]??null;
            if($receipt!==null){
                $target=$receipt['target'];self::minimal($target,$ledger,$input['displayName']);$raw=self::targetRaw($cohort,$target);
                if($receipt['requestHash']!==$requestHash || $receipt['beforeVersion']!==$input['version'] || $receipt['afterVersion']!==$snapshot['version'] || $receipt['afterRawHash']!==self::hash($raw) || $receipt['cohortHash']!==self::hash($cohort) || $receipt['authorityHash']!==self::authorityHash($authority))self::deny('CONFLICT',409);
                if(wp_check_password($input['reauthPassword'],$authority['passwordHash'],$authority['id'])!==true)self::deny('FORBIDDEN',403);
                self::fence($authority,$ledger);self::minimal($target,$ledger,$input['displayName']);if(self::snapshot()!==$snapshot || self::cohort()!==$cohort)self::deny('CONFLICT',409);
            }else{
                if(count($ledger['receipts'])>=100)throw new \RuntimeException('Account ledger full');
                $reauth=ClientAccountReauthentication::authorize($input);if($reauth instanceof \WP_Error)throw new ClientAccountCreationDenied($reauth);
                if($reauth!==['actorId'=>$authority['id'],'operation'=>'create','version'=>$snapshot['version']] || $snapshot['version']!==$input['version'])self::deny('CONFLICT',409);
                self::fence($authority,$ledger);
                $created=ClientAccountNativeCreate::create($input,['actorId'=>$authority['id'],'run'=>$run,'allowedLogin'=>$ledger['allowedLogin'],'expiresAt'=>$ledger['expiresAt']]);if($created instanceof \WP_Error)throw new ClientAccountCreationDenied($created);
                self::check(is_array($created) && array_keys($created)===['id','label'] && is_int($created['id']) && $created['id']>0 && $created['id']<=9007199254740991 && $created['label']===$input['displayName']);$target=$created['id'];self::fence($authority,$ledger);self::minimal($target,$ledger,$input['displayName']);
                $freshCohort=self::cohort();$raw=self::targetRaw($freshCohort,$target);$preserved=array_values(array_filter($freshCohort,static fn($row)=>(int)$row['user']['ID']!==$target));if(count($freshCohort)!==count($cohort)+1 || $preserved!==$cohort)self::deny('CONFLICT',409);
                $expected=self::expected($snapshot,$target,$input['displayName']);if(self::snapshot()!==$expected)self::deny('CONFLICT',409);
                $receipt=['actor'=>$authority['id'],'target'=>$target,'operation'=>'create','requestHash'=>$requestHash,'beforeVersion'=>$snapshot['version'],'afterVersion'=>$expected['version'],'afterRawHash'=>self::hash($raw),'cohortHash'=>self::hash($freshCohort),'authorityHash'=>self::authorityHash($authority),'changedAt'=>gmdate('Y-m-d\TH:i:s\Z')];$ledger['receipts'][$input['mutationId']]=$receipt;$encoded=self::encode($ledger);self::check(strlen($encoded)<=524288);self::transaction();
                $changed=self::checked($wpdb->query($wpdb->prepare("UPDATE {$wpdb->options} SET option_value=%s WHERE option_id=%d AND BINARY option_value=BINARY %s AND option_name=%s AND BINARY option_name=BINARY %s",$encoded,self::nativeId($locked['row']['option_id']),$locked['row']['option_value'],self::optionName($run),self::optionName($run))));if($changed!==1)self::deny('CONFLICT',409);
                if(self::ledger($run,true)['value']!==$ledger)self::deny('CONFLICT',409);self::fence($authority,$ledger);self::minimal($target,$ledger,$input['displayName']);if(self::snapshot()!==$expected || self::cohort()!==$freshCohort)self::deny('CONFLICT',409);$snapshot=$expected;
            }
            self::transaction();self::control('COMMIT');self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true));$owned=false;
            if(self::authority()!==$authority)self::deny('FORBIDDEN',403);self::owner($authority,$ledger);self::minimal($target,$ledger,$input['displayName']);
            $current=self::cohort();if(self::snapshot()!==$snapshot || self::ledger($run,false)['value']!==$ledger || self::hash(self::targetRaw($current,$target))!==$receipt['afterRawHash'] || self::hash($current)!==$receipt['cohortHash'])self::deny('CONFLICT',409);
            self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true));self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.autocommit')),[1,'1'],true));
            $result=['actorId'=>$authority['id'],'operation'=>'create','targetId'=>$target,'version'=>$snapshot['version'],'mutationId'=>$input['mutationId'],'replayed'=>isset($initial['value']['receipts'][$input['mutationId']])];
        }catch(ClientAccountCreationDenied $e){$result=$e->error;}catch(\Throwable $e){$result=self::error('SOURCE_UNAVAILABLE',503);}
        finally{
            if($owned){$observed=$wpdb;try{$wpdb=self::$pin[0]??$wpdb;$active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));if($active===1 || $active==='1'){self::control('ROLLBACK');$active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));}self::check($active===0 || $active==='0');}catch(\Throwable $e){$result=self::error('SOURCE_UNAVAILABLE',503);}finally{$wpdb=$observed;}}
            foreach(array_filter([$authority['id']??null,$target])as$id)try{clean_user_cache($id);wp_cache_delete($id,'user_meta');}catch(\Throwable $ignored){}
            if($run!==null)foreach([self::optionName($run),'alloptions','notoptions']as$key)try{wp_cache_delete($key,'options');}catch(\Throwable $ignored){}
            try{if($connectionGuard!==null)remove_filter('query',$connectionGuard,PHP_INT_MAX);}catch(\Throwable $ignored){$result=self::error('SOURCE_UNAVAILABLE',503);}
            try{if($driver!==null)mysqli_report($mode);}catch(\Throwable $ignored){$result=self::error('SOURCE_UNAVAILABLE',503);}
            try{if($oldSuppression!==null)(self::$pin[0]??$wpdb)->suppress_errors($oldSuppression);}catch(\Throwable $ignored){$result=self::error('SOURCE_UNAVAILABLE',503);}
            if($entered){self::$writing=false;self::$pin=null;self::$control=false;self::$allowDml=false;}
        }
        return $result??self::error('SOURCE_UNAVAILABLE',503);
    }
}
