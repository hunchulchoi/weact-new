<?php
declare(strict_types=1);
namespace Weact;

final class ClientAccountNativeCreateDenied extends \RuntimeException
{
    public function __construct(public readonly \WP_Error $error){parent::__construct('Account creation denied');}
}
/** Internal native creation port. The caller owns the active transaction and
 * must roll it back on every error; this port never starts or finishes it. */
final class ClientAccountNativeCreate
{
    private const MARKER='_weact_next_account_create_fixture_run';
    private const GRANT='_weact_next_account_create_fixture_grant';
    private const POLICY='_weact_client_permissions';
    private static bool $writing=false;
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.','INVALID_REQUEST'=>'요청 형식을 확인해 주세요.','CONFLICT'=>'계정 자료가 변경되었습니다. 다시 확인해 주세요.','WRITE_DISABLED'=>'저장 연결을 준비 중입니다.',default=>'계정을 만들지 못했습니다. 다시 시도해 주세요.'},['status'=>$status]);
    }
    private static function deny(string $code,int $status): never{throw new ClientAccountNativeCreateDenied(self::error($code,$status));}
    private static function check(bool $yes): void{if(!$yes)throw new \RuntimeException('Native account creation unavailable');}
    private static function safe(\WP_Error $value): \WP_Error
    {
        $statuses=['AUTH_REQUIRED'=>401,'FORBIDDEN'=>403,'INVALID_REQUEST'=>400,'CONFLICT'=>409,'WRITE_DISABLED'=>503,'SOURCE_UNAVAILABLE'=>503];$code=$value->get_error_code();$data=$value->get_error_data();
        return isset($statuses[$code]) && is_array($data) && ($data['status']??null)===$statuses[$code]?self::error($code,$statuses[$code]):self::error('SOURCE_UNAVAILABLE',503);
    }
    private static function enabled(): bool
    {
        global $wpdb;
        return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture' && getenv('WEACT_DATA_SCOPE')==='weact-new'
            && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $wpdb->users==='weactnew_users' && $wpdb->usermeta==='weactnew_usermeta' && $wpdb->options==='weactnew_options';
    }
    private static function context(array $v): array
    {
        $keys=array_keys($v);sort($keys);$expected=['actorId','run','allowedLogin','expiresAt'];sort($expected);
        if($keys!==$expected || !is_int($v['actorId']) || $v['actorId']<1 || $v['actorId']>9007199254740991
            || !is_string($v['run']) || preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$v['run'])!==1
            || !is_string($v['allowedLogin']) || $v['allowedLogin']!=='nextcms_account_client_'.str_replace('-','',$v['run'])
            || !is_int($v['expiresAt']) || $v['expiresAt']<=time() || $v['expiresAt']>time()+86400)self::deny('FORBIDDEN',403);
        return ['actorId'=>$v['actorId'],'run'=>$v['run'],'allowedLogin'=>$v['allowedLogin'],'expiresAt'=>$v['expiresAt']];
    }
    private static function tree(mixed $v,int $depth,int &$nodes): void
    {
        self::check($depth<=16 && ++$nodes<=10000);
        if(is_array($v)){
            self::check(count($v)<=1000);foreach($v as$key=>$child){self::check(\ReflectionReference::fromArrayElement($v,$key)===null && (is_int($key) || (is_string($key) && mb_check_encoding($key,'UTF-8'))));self::tree($child,$depth+1,$nodes);}return;
        }
        self::check($v===null || is_bool($v) || is_int($v) || (is_float($v) && is_finite($v)) || (is_string($v) && mb_check_encoding($v,'UTF-8')));
    }
    private static function rows(int $id,string $key,bool $ownership=false): array
    {
        global $wpdb;$wpdb->last_error='';$rows=get_user_meta($id,$key,false);self::check($wpdb->last_error==='' && is_array($rows) && array_is_list($rows));
        if($ownership && count($rows)>1)self::deny('FORBIDDEN',403);
        self::check(count($rows)<=1);$nodes=0;self::tree($rows,0,$nodes);self::check(strlen(serialize($rows))<=65536);return $rows;
    }
    private static function fresh(int $id): ?\WP_User
    {
        clean_user_cache($id);wp_cache_delete($id,'user_meta');$user=get_userdata($id);return $user instanceof \WP_User && $user->ID===$id?$user:null;
    }
    private static function grant(array $ctx): array{return ['version'=>1,'run'=>$ctx['run'],'actor'=>$ctx['actorId'],'allowedLogin'=>$ctx['allowedLogin'],'expiresAt'=>$ctx['expiresAt']];}
    /** Private current actor proof only; neither context nor reauth receipt is authority. */
    private static function authority(array $ctx): array
    {
        self::context($ctx);if(!self::enabled())self::deny('WRITE_DISABLED',503);
        $snapshot=ClientManagementBridge::snapshot('accounts');if($snapshot instanceof \WP_Error)throw new ClientAccountNativeCreateDenied(self::safe($snapshot));
        if($snapshot['actor']['id']!==$ctx['actorId'] || ($snapshot['delegation']['create']??null)!==true)self::deny('FORBIDDEN',403);
        $session=CmsLogout::session();if($session instanceof \WP_Error)throw new ClientAccountNativeCreateDenied(self::safe($session));
        if($session['actor']!==$snapshot['actor'])self::deny('FORBIDDEN',403);
        $user=self::fresh($ctx['actorId']);if(!$user)self::deny('AUTH_REQUIRED',401);
        if($user->user_login!=='nextcms_account_actor_'.str_replace('-','',$ctx['run']) || self::rows($user->ID,self::MARKER,true)!==[$ctx['run']] || self::rows($user->ID,self::GRANT,true)!==[self::grant($ctx)])self::deny('FORBIDDEN',403);
        $disabled=self::rows($user->ID,'_weact_client_disabled');self::check(in_array($disabled[0]??null,[null,'','0','1'],true));if(($disabled[0]??null)==='1')self::deny('AUTH_REQUIRED',401);
        $policy=self::rows($user->ID,self::POLICY);$nodes=0;self::tree([$user->roles,$user->allcaps,$user->caps],0,$nodes);self::check(strlen(serialize([$user->roles,$user->allcaps,$user->caps]))<=65536);
        self::check(is_string($user->user_pass) && strlen($user->user_pass)>0 && strlen($user->user_pass)<=4096 && mb_check_encoding($user->user_pass,'UTF-8'));
        if(!user_can($user,'read'))self::deny('FORBIDDEN',403);
        $developer=!in_array('weact_client',$user->roles,true) && ($user->allcaps['weact_manage_client_policies']??null)===true;
        if(!$developer && !($user->roles===['weact_client'] && ($policy[0]['accounts']['create']??null)===true))self::deny('FORBIDDEN',403);
        return ['actor'=>$snapshot['actor'],'login'=>$user->user_login,'roles'=>$user->roles,'caps'=>$user->allcaps,'rawCaps'=>$user->caps,'passwordHash'=>$user->user_pass,
            'cookie'=>$_COOKIE[LOGGED_IN_COOKIE]??null,'sessionExpiresAt'=>$session['expiresAt'],'policyRows'=>$policy,'disabledRows'=>$disabled];
    }
    private static function connection(array $pin): void
    {
        global $wpdb;self::check($wpdb===$pin[0]);
        if($pin[1]!==null)self::check($wpdb->dbh===$pin[1] && mysqli_thread_id($pin[1])===$pin[2]);
    }
    private static function checked(mixed $v,array $pin): mixed
    {
        global $wpdb;self::check($v!==false && $wpdb->last_error==='');self::connection($pin);return $v;
    }
    private static function transaction(array $pin): void
    {
        global $wpdb;self::connection($pin);$wpdb->last_error='';$active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'),$pin);self::check(in_array($active,[1,'1'],true));
        $wpdb->last_error='';$isolation=self::checked($wpdb->get_var('SELECT @@session.tx_isolation'),$pin);self::check(in_array($isolation,['REPEATABLE-READ','REPEATABLE READ'],true));
    }
    private static function fence(array $ctx,array $stamp,array $pin): void
    {
        self::transaction($pin);if(self::authority($ctx)!==$stamp)self::deny('FORBIDDEN',403);self::transaction($pin);
    }
    private static function role(): void
    {
        $role=get_role('weact_client');self::check($role instanceof \WP_Role && is_array($role->capabilities));$caps=$role->capabilities;ksort($caps);self::check($caps===['read'=>true,'weact_manage'=>true]);
    }
    private static function loginRows(string $login,array $pin): array
    {
        global $wpdb;self::transaction($pin);$wpdb->last_error='';$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT ID FROM {$wpdb->users} WHERE user_login=%s ORDER BY ID LIMIT 2 FOR UPDATE",$login),ARRAY_A),$pin);
        self::check(is_array($rows) && array_is_list($rows) && count($rows)<=1);
        foreach($rows as$row)self::check(is_array($row) && array_keys($row)===['ID'] && (is_int($row['ID']) || (is_string($row['ID']) && preg_match('/^[1-9][0-9]*$/D',$row['ID'])===1))
            && (int)$row['ID']>0 && (int)$row['ID']<=9007199254740991 && (string)(int)$row['ID']===(string)$row['ID']);return $rows;
    }
    private static function target(int $id,array $input): \WP_User
    {
        self::role();$user=self::fresh($id);self::check($user!==null && $user->user_login===$input['login'] && $user->display_name===$input['displayName'] && $user->user_email===''
            && $user->roles===['weact_client'] && $user->caps===['weact_client'=>true] && is_array($user->allcaps));
        $caps=$user->allcaps;ksort($caps);self::check($caps===['read'=>true,'weact_client'=>true,'weact_manage'=>true]);
        self::check(is_string($user->user_pass) && strlen($user->user_pass)>0 && strlen($user->user_pass)<=4096 && mb_check_encoding($user->user_pass,'UTF-8') && $user->user_pass!==$input['password']);return $user;
    }
    public static function create(array $input,array $context): array|\WP_Error
    {
        $value=ClientAccountChangeInput::validate($input);if($value instanceof \WP_Error)return self::safe($value);if($value['operation']!=='create')return self::error('INVALID_REQUEST',400);
        $entered=false;$createdId=0;
        try{
            self::check(!self::$writing);self::$writing=true;$entered=true;$ctx=self::context($context);if(!self::enabled())self::deny('WRITE_DISABLED',503);
            if($value['login']!==$ctx['allowedLogin'])self::deny('FORBIDDEN',403);
            global $wpdb;$pin=[$wpdb,null,null];if(class_exists('wpdb') && $wpdb instanceof \wpdb){self::check($wpdb->dbh instanceof \mysqli);$pin[1]=$wpdb->dbh;$pin[2]=mysqli_thread_id($wpdb->dbh);}
            self::transaction($pin);foreach([$wpdb->users,$wpdb->usermeta,$wpdb->options]as$table){$wpdb->last_error='';self::check(self::checked($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',$table)),$pin)==='InnoDB');}
            $stamp=self::authority($ctx);$proof=ClientAccountReauthentication::authorize($value);if($proof instanceof \WP_Error)throw new ClientAccountNativeCreateDenied(self::safe($proof));
            self::check($proof===['actorId'=>$ctx['actorId'],'operation'=>'create','version'=>$value['version']]);self::fence($ctx,$stamp,$pin);self::role();
            self::check(sanitize_user($value['login'],true)===$value['login']);$wpdb->last_error='';$exists=username_exists($value['login']);self::checked($exists===false?null:$exists,$pin);
            if($exists!==false){self::check(is_int($exists) && $exists>0 && $exists<=9007199254740991);self::deny('CONFLICT',409);}
            if(self::loginRows($value['login'],$pin)!==[])self::deny('CONFLICT',409);self::fence($ctx,$stamp,$pin);
            $wpdb->last_error='';$id=wp_insert_user(['user_login'=>$value['login'],'user_pass'=>$value['password'],'display_name'=>wp_slash($value['displayName']),'user_email'=>'','role'=>'weact_client']);
            if($id instanceof \WP_Error){self::checked(null,$pin);if($id->get_error_code()==='existing_user_login')self::deny('CONFLICT',409);throw new \RuntimeException('Native account creation unavailable');}
            self::checked($id,$pin);self::check(is_int($id) && $id>0 && $id<=9007199254740991 && $id!==$ctx['actorId']);$createdId=$id;self::fence($ctx,$stamp,$pin);
            $user=self::target($id,$value);$hash=$user->user_pass;self::check(wp_check_password($value['password'],$hash,$id)===true);self::fence($ctx,$stamp,$pin);
            $rows=self::loginRows($value['login'],$pin);self::check(count($rows)===1 && (int)$rows[0]['ID']===$id);
            foreach([self::POLICY,'_weact_client_disabled',self::MARKER,self::GRANT,'session_tokens','_application_passwords']as$key)self::check(self::rows($id,$key)===[]);
            $metadata=[self::POLICY=>['version'=>1,'resources'=>[],'accounts'=>['create'=>false,'delete'=>false]],'_weact_client_disabled'=>'0',self::MARKER=>$ctx['run'],self::GRANT=>self::grant($ctx)];
            foreach($metadata as$key=>$expected){
                self::fence($ctx,$stamp,$pin);$wpdb->last_error='';$metaId=add_user_meta($id,$key,$expected,true);self::checked($metaId,$pin);self::check(is_int($metaId) && $metaId>0 && $metaId<=9007199254740991);
                self::transaction($pin);self::fresh($id);self::check(self::rows($id,$key)===[$expected]);self::fence($ctx,$stamp,$pin);
            }
            $user=self::target($id,$value);self::check($user->user_pass===$hash);foreach($metadata as$key=>$expected)self::check(self::rows($id,$key)===[$expected]);
            foreach(['session_tokens','_application_passwords']as$key)self::check(self::rows($id,$key)===[]);self::fence($ctx,$stamp,$pin);
            return ['id'=>$id,'label'=>$value['displayName']];
        }catch(ClientAccountNativeCreateDenied $denied){return self::safe($denied->error);}catch(\Throwable $ignored){return self::error('SOURCE_UNAVAILABLE',503);}
        finally{if($entered)self::$writing=false;if($createdId>0){try{clean_user_cache($createdId);wp_cache_delete($createdId,'user_meta');}catch(\Throwable $ignored){/* Caller still owns rollback and cache cleanup. */}}unset($value,$input);}
    }
}
