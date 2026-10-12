<?php
declare(strict_types=1);
namespace Weact;

/** Client identities and personal policy are separate from content permissions. */
final class ClientAccounts
{
    private static array $trusted=[],$touched=[];
    private static bool $creating=false;
    private const AUDIT='_weact_client_audit';
    private const DISABLED='_weact_client_disabled';
    public static function register(): void
    {
        foreach(['add_user_metadata','update_user_metadata','delete_user_metadata']as$hook)add_filter($hook,[self::class,'protectedMeta'],PHP_INT_MAX,5);
        add_filter('update_user_metadata_by_mid',[self::class,'protectedMetaUpdateByMid'],PHP_INT_MAX,4);
        add_filter('delete_user_metadata_by_mid',[self::class,'protectedMetaDeleteByMid'],PHP_INT_MAX,2);
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/manage/client-permissions',['methods'=>'GET','permission_callback'=>[self::class,'developerPermission'],'callback'=>[self::class,'permissions']]);
            register_rest_route('weact/v1','/manage/client-permissions/(?P<id>[1-9][0-9]*)',['methods'=>'POST','permission_callback'=>[self::class,'developerPermission'],'callback'=>[self::class,'updatePolicy']]);
            register_rest_route('weact/v1','/manage/client-accounts',[
                ['methods'=>'GET','permission_callback'=>[self::class,'accountPermission'],'callback'=>[self::class,'accounts']],
                ['methods'=>'POST','permission_callback'=>static fn($r)=>self::authorize($r,'create'),'callback'=>[self::class,'createAccount']],
            ]);
            register_rest_route('weact/v1','/manage/client-accounts/(?P<id>[1-9][0-9]*)',['methods'=>'DELETE','permission_callback'=>static fn($r)=>self::authorize($r,'delete'),'callback'=>[self::class,'disableAccount']]);
        });
        add_action('admin_menu',static function(){
            if(ClientPolicy::isDeveloper())add_menu_page('클라이언트 권한 설정','클라이언트 권한','read','weact-client-permissions',[self::class,'render'],'dashicons-shield',70);
            if(self::canAccount('create') || self::canAccount('delete'))add_menu_page('클라이언트 계정 관리','클라이언트 계정','read','weact-client-accounts',[self::class,'render'],'dashicons-admin-users',71);
        });
        add_action('admin_enqueue_scripts',static function($hook){
            if(!in_array($hook,['toplevel_page_weact-client-permissions','toplevel_page_weact-client-accounts'],true))return;
            $base=plugins_url('assets/',dirname(__DIR__).'/weact-core.php');$dir=dirname(__DIR__).'/assets/';
            wp_enqueue_style('weact-client-permissions',$base.'client-permissions.css',[],substr(hash_file('sha256',$dir.'client-permissions.css'),0,12));
            wp_enqueue_script('weact-client-permissions',$base.'client-permissions.js',[],substr(hash_file('sha256',$dir.'client-permissions.js'),0,12),true);
        });
    }
    private static function error(string $code,string $message,int $status): \WP_Error{return new \WP_Error('weact_'.$code,$message,['status'=>$status]);}
    private static function fresh(int $id): ?\WP_User
    {
        clean_user_cache($id);wp_cache_delete($id,'user_meta');$user=get_userdata($id);return$user instanceof \WP_User?$user:null;
    }
    private static function active($user): bool{return$user instanceof \WP_User && get_user_meta($user->ID,self::DISABLED,true)!=='1';}
    public static function canAccount(string $op,$user=null): bool
    {
        $user??=wp_get_current_user();if(!self::active($user))return false;
        return ClientPolicy::isDeveloper($user) || (ClientPolicy::isClient($user) && $user->roles===['weact_client'] && (ClientPolicy::policy($user)['accounts'][$op]??false)===true);
    }
    private static function authorize($request,string $operation='developer')
    {
        $actor=self::fresh(get_current_user_id());
        if(!self::active($actor) || !$actor->ID || !wp_verify_nonce((string)$request->get_header('X-WP-Nonce'),'wp_rest'))return self::error('accounts_denied','로그인과 접근 권한을 확인해 주세요.',403);
        $allowed=$operation==='developer'?ClientPolicy::isDeveloper($actor):($operation==='any'?(self::canAccount('create',$actor)||self::canAccount('delete',$actor)):self::canAccount($operation,$actor));
        return$allowed?true:self::error('accounts_denied','이 계정 관리 작업의 권한이 없습니다.',403);
    }
    public static function developerPermission($r){return self::authorize($r);}
    public static function accountPermission($r){return self::authorize($r,'any');}
    private static function positiveIdentity($value): ?int
    {
        if(is_int($value))return$value>0?$value:null;
        if(!is_string($value) || !preg_match('/^[1-9][0-9]*$/D',$value))return null;
        $id=(int)$value;return$id>0 && (string)$id===$value?$id:null;
    }
    private static function protectedKey($key): bool
    {
        global$wpdb;if(!is_string($key))return false;
        return in_array(strtolower($key),array_map('strtolower',[ClientPolicy::META,self::DISABLED,self::AUDIT,$wpdb->prefix.'capabilities',$wpdb->prefix.'user_level']),true);
    }
    public static function protectedMetaUpdateByMid($check,$mid,$value,$newKey=false)
    {
        return self::protectedMetaByMid($check,$mid,$value,$newKey);
    }
    public static function protectedMetaDeleteByMid($check,$mid)
    {
        return self::protectedMetaByMid($check,$mid,null,false);
    }
    private static function protectedMetaByMid($check,$mid,$value,$newKey)
    {
        global$wpdb;
        if($check!==null && !$check)return false;
        $mid=self::positiveIdentity($mid);
        if(!$mid || ($newKey!==false && (!is_string($newKey) || $newKey==='' || str_contains($newKey,"\0"))))return false;
        try{
            // get_metadata_by_mid itself is filterable. Resolve canonical owner/key from SQL.
            $table=$wpdb->usermeta??null;
            if(!is_string($table) || !preg_match('/^[A-Za-z0-9_]+$/D',$table))return false;
            $row=$wpdb->get_row($wpdb->prepare("SELECT umeta_id,user_id,meta_key FROM $table WHERE umeta_id = %d",$mid));
            if(!is_object($row) || self::positiveIdentity($row->umeta_id??null)!==$mid
                || !($id=self::positiveIdentity($row->user_id??null)) || !is_string($row->meta_key??null)
                || $row->meta_key==='' || str_contains($row->meta_key,"\0"))return false;
            $user=get_userdata($id);if(!$user instanceof \WP_User || $user->ID!==$id)return false;
            $keys=array_unique([$row->meta_key,$newKey===false?$row->meta_key:$newKey]);
            foreach($keys as$key){
                if(!self::protectedKey($key))continue;
                // By-mid never participates in native new-user/demo role initialization.
                if(!isset(self::$trusted[$id][$key]) && !ClientPolicy::isDeveloper())return false;
                if(self::protectedMeta($check,$id,$key,$value)===false)return false;
            }
            return$check;
        }catch(\Throwable $ignored){return false;}
    }
    public static function protectedMeta($check,$id,$key,$value=null,$unused=null)
    {
        global$wpdb;
        if(!self::protectedKey($key))return$check;
        $capability=in_array(strtolower($key),[strtolower($wpdb->prefix.'capabilities'),strtolower($wpdb->prefix.'user_level')],true);
        if($check!==null && !$check)return$check;
        $id=self::positiveIdentity($id);if(!$id)return false;
        $target=get_userdata($id);if(!$target instanceof \WP_User || $target->ID!==$id)return false;
        if(isset(self::$trusted[$id][$key]))return$check;
        if(self::$creating && $capability && (($key===$wpdb->prefix.'capabilities' && $value===['weact_client'=>true]) || ($key===$wpdb->prefix.'user_level' && (int)$value===0)))return$check;
        // Native staging demo creation may only assign the exact client role, never a capability.
        if($capability && class_exists(DemoLogin::class) && DemoLogin::enabled()){
            if($target instanceof \WP_User && isset(DemoLogin::USERS[$target->user_login]) && in_array($target->roles,[[],['weact_client']],true) && !user_can($target,'manage_options')
                && (($key===$wpdb->prefix.'capabilities' && $value===['weact_client'=>true]) || ($key===$wpdb->prefix.'user_level' && (int)$value===0)))return$check;
        }
        return ClientPolicy::isDeveloper()? $check:false;
    }
    private static function write(int $id,string $key,callable $fn)
    {
        self::$trusted[$id][$key]=true;self::$touched[$id]=true;
        try{return$fn();}finally{unset(self::$trusted[$id][$key]);}
    }
    private static function body($r,array $keys): array
    {
        $body=$r->get_json_params();if(!is_array($body) || array_diff(array_keys($body),$keys))throw new \DomainException('Invalid fields');return$body;
    }
    private static function reauthenticate(array $body): void
    {
        $actor=self::fresh(get_current_user_id());$password=$body['current_password']??null;
        if(!is_string($password) || $password==='' || strlen($password)>4096 || !self::active($actor) || !wp_check_password($password,$actor->user_pass,$actor->ID))throw new \UnexpectedValueException('Reauthentication failed');
    }
    private static function target($id): \WP_User
    {
        if(!is_scalar($id) || !preg_match('/^[1-9][0-9]{0,9}$/D',(string)$id))throw new \DomainException('Invalid client');
        $user=self::fresh((int)$id);
        if(!$user || $user->roles!==['weact_client'] || !ClientPolicy::isClient($user) || user_can($user,'manage_options') || $user->ID===get_current_user_id())throw new \UnexpectedValueException('Protected account');return$user;
    }
    public static function validatePolicy($policy): array
    {
        if(!is_array($policy) || array_diff(array_keys($policy),['version','resources','accounts','donations']) || ($policy['version']??null)!==1
            || !is_array($policy['resources']??null) || !is_array($policy['accounts']??null) || !is_bool($policy['donations']??null))throw new \DomainException('Invalid policy');
        foreach($policy['resources']as$id=>$ops){
            $resource=ClientPolicy::catalog()[$id]??null;if(!$resource || !is_array($ops) || array_diff(array_keys($ops),ClientPolicy::OPS))throw new \DomainException('Invalid resource');
            foreach($ops as$op=>$value)if(!is_bool($value))throw new \DomainException('Invalid operation');
            if(($ops['view']??false)!==true && array_filter($ops))throw new \DomainException('View required');
            if(in_array($resource['type'],['page','home'],true) && (($ops['create']??false) || ($ops['delete']??false)))throw new \DomainException('Fixed page operation');
            if($resource['type']==='home' && ($ops['edit']??false))throw new \DomainException('Fixed landing operation');
        }
        if(array_diff(array_keys($policy['accounts']),['create','delete']))throw new \DomainException('Invalid delegation');
        foreach($policy['accounts']as$value)if(!is_bool($value))throw new \DomainException('Invalid delegation');return ClientPolicy::normalize($policy);
    }
    private static function etag(array $policy): string{return hash('sha256',wp_json_encode($policy));}
    private static function clients(): array
    {
        $users=get_users(['role'=>'weact_client','number'=>1001,'orderby'=>'ID','order'=>'ASC']);if(count($users)>1000)throw new \RuntimeException('Client account limit');
        return array_values(array_filter(array_map(static fn($u)=>self::fresh((int)$u->ID),$users),static fn($u)=>$u instanceof \WP_User && $u->roles===['weact_client'] && ClientPolicy::isClient($u) && !user_can($u,'manage_options')));
    }
    private static function row(\WP_User $user,bool $policy=false): array
    {
        $row=['id'=>$user->ID,'login'=>$user->user_login,'name'=>$user->display_name,'disabled'=>!self::active($user)];
        if($policy){$row['policy']=ClientPolicy::policy($user);$row['etag']=self::etag($row['policy']);}return$row;
    }
    private static function response(array $data,int $status=200): \WP_REST_Response
    {
        nocache_headers();$r=new \WP_REST_Response($data,$status);$r->header('Cache-Control','private, no-store');return$r;
    }
    private static function mutation(callable $fn)
    {
        global$wpdb;$lock='weact-client-'.substr(hash('sha256',$wpdb->prefix),0,32);$locked=false;$begun=false;self::$touched=[];
        try{
            if((string)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s,5)',$lock))!=='1')throw new \RuntimeException('Account lock unavailable');$locked=true;
            $engines=$wpdb->get_col($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (%s,%s)',$wpdb->prefix.'users',$wpdb->prefix.'usermeta'));
            if(count($engines)!==2 || array_filter($engines,static fn($engine)=>strcasecmp((string)$engine,'InnoDB')!==0))throw new \RuntimeException('Account transaction unavailable');
            if($wpdb->query('START TRANSACTION')===false)throw new \RuntimeException('Account transaction unavailable');$begun=true;
            $result=$fn();if($wpdb->last_error || $wpdb->query('COMMIT')===false)throw new \RuntimeException('Account write failed');$begun=false;return$result;
        }catch(\Throwable $e){if($begun)$wpdb->query('ROLLBACK');throw$e;}
        finally{self::$creating=false;self::$trusted=[];foreach(array_keys(self::$touched)as$id){clean_user_cache($id);wp_cache_delete($id,'user_meta');}self::$touched=[];if($locked)$wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)',$lock));}
    }
    private static function audit(string $action,int $target,array $changes=[]): void
    {
        $actor=get_current_user_id();$event=['action'=>$action,'actor_id'=>$actor,'target_id'=>$target,'at'=>gmdate('c'),'changes'=>$changes];
        if(!self::write($actor,self::AUDIT,static fn()=>add_user_meta($actor,self::AUDIT,$event,false)))throw new \RuntimeException('Audit write failed');
    }
    private static function failure(\Throwable $e)
    {
        if($e instanceof \DomainException)return self::error('accounts_invalid','입력 항목과 허용된 업무 프로필을 확인해 주세요.',400);
        if($e instanceof \UnexpectedValueException)return self::error('accounts_denied','현재 비밀번호 또는 보호된 계정 조건을 확인해 주세요.',403);
        if($e instanceof \LengthException)return self::error('accounts_conflict','다른 변경이 있거나 마지막 계정 관리 담당자입니다. 새로고침 후 확인해 주세요.',409);
        return self::error('accounts_unavailable','계정 관리 작업을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.',503);
    }
    public static function permissions($r)
    {
        $permission=self::authorize($r);if($permission!==true)return$permission;
        try{return self::response(['resources'=>array_values(ClientPolicy::catalog()),'clients'=>array_map(static fn($u)=>self::row($u,true),self::clients())]);}catch(\Throwable $e){return self::failure($e);}
    }
    public static function accounts($r)
    {
        $permission=self::authorize($r,'any');if($permission!==true)return$permission;
        try{
            $clients=self::clients();$managers=array_filter($clients,static function($u){$p=ClientPolicy::policy($u);return self::active($u) && ($p['accounts']['create'] || $p['accounts']['delete']);});
            $rows=array_map(static function($u)use($managers){$row=self::row($u);$p=ClientPolicy::policy($u);$last=($p['accounts']['create']||$p['accounts']['delete']) && count($managers)<=1;
                $row['can_disable']=self::canAccount('delete') && self::active($u) && $u->ID!==get_current_user_id() && !$last;return$row;},$clients);
            return self::response(['clients'=>$rows,'operations'=>['create'=>self::canAccount('create'),'delete'=>self::canAccount('delete')],'profiles'=>[['id'=>'minimal','label'=>'기본 최소 권한 · 개발자가 메뉴 권한 지정']]]);
        }catch(\Throwable $e){return self::failure($e);}
    }
    public static function updatePolicy($r)
    {
        $permission=self::authorize($r);if($permission!==true)return$permission;
        try{
            $body=self::body($r,['policy','current_password','etag']);self::reauthenticate($body);$policy=self::validatePolicy($body['policy']??null);
            return self::mutation(static function()use($r,$body,$policy){
                if(self::authorize($r)!==true)throw new \UnexpectedValueException('Permission revoked');$target=self::target($r->get_url_params()['id']??null);$old=ClientPolicy::policy($target);
                if(!is_string($body['etag']??null) || !hash_equals(self::etag($old),$body['etag']))throw new \LengthException('Policy changed');
                $changes=[];foreach($policy['resources']as$id=>$ops)foreach($ops as$op=>$value)if(($old['resources'][$id][$op]??false)!==$value)$changes[]=['resource'=>$id,'operation'=>$op,'from'=>$old['resources'][$id][$op]??false,'to'=>$value];
                foreach(['create','delete']as$op)if($old['accounts'][$op]!==$policy['accounts'][$op])$changes[]=['resource'=>'accounts','operation'=>$op,'from'=>$old['accounts'][$op],'to'=>$policy['accounts'][$op]];
                if($old['donations']!==$policy['donations'])$changes[]=['resource'=>'donations','operation'=>'view','from'=>$old['donations'],'to'=>$policy['donations']];
                self::write($target->ID,ClientPolicy::META,static fn()=>update_user_meta($target->ID,ClientPolicy::META,$policy));
                if(!metadata_exists('user',$target->ID,ClientPolicy::META) || ClientPolicy::policy(self::fresh($target->ID))!==$policy)throw new \RuntimeException('Policy write failed');
                self::audit('permissions_update',$target->ID,$changes);return self::response(self::row($target,true));
            });
        }catch(\Throwable $e){return self::failure($e);}
    }
    public static function createAccount($r)
    {
        $permission=self::authorize($r,'create');if($permission!==true)return$permission;
        try{
            $body=self::body($r,['login','email','display_name','profile','current_password']);self::reauthenticate($body);
            $login=$body['login']??null;$email=$body['email']??null;$name=$body['display_name']??null;
            if(!is_string($login) || !preg_match('/^[a-z0-9][a-z0-9._-]{2,59}$/D',$login) || sanitize_user($login,true)!==$login || !is_string($email) || strlen($email)>254 || !is_email($email)
                || !is_string($name) || $name==='' || mb_strlen($name)>80 || sanitize_text_field($name)!==$name || ($body['profile']??null)!=='minimal')throw new \DomainException('Invalid account');
            $result=self::mutation(static function()use($r,$login,$email,$name){
                if(self::authorize($r,'create')!==true)throw new \UnexpectedValueException('Permission revoked');if(username_exists($login)||email_exists($email))throw new \LengthException('Account exists');
                self::$creating=true;try{$id=wp_insert_user(['user_login'=>$login,'user_email'=>$email,'display_name'=>$name,'nickname'=>$name,'role'=>'weact_client','user_pass'=>wp_generate_password(32,true,true)]);}finally{self::$creating=false;}
                if(is_wp_error($id) || !is_int($id) || $id<=0)throw new \RuntimeException('Account creation failed');self::$touched[$id]=true;
                $target=self::fresh($id);if(!$target || $target->roles!==['weact_client'])throw new \RuntimeException('Account role changed');
                $policy=ClientPolicy::normalize(['version'=>1]);self::write($id,ClientPolicy::META,static fn()=>update_user_meta($id,ClientPolicy::META,$policy));
                if(!metadata_exists('user',$id,ClientPolicy::META) || ClientPolicy::policy(self::fresh($id))!==$policy)throw new \RuntimeException('Account profile changed');self::audit('account_create',$id);return self::response(self::row($target),201);
            });
            $data=$result->get_data();$data['invitation_requested']=false;
            try{wp_send_new_user_notifications($data['id'],'user');$data['invitation_requested']=true;}catch(\Throwable $ignored){}
            $result->set_data($data);return$result;
        }catch(\Throwable $e){return self::failure($e);}
    }
    public static function disableAccount($r)
    {
        $permission=self::authorize($r,'delete');if($permission!==true)return$permission;
        try{
            $body=self::body($r,['current_password']);self::reauthenticate($body);
            return self::mutation(static function()use($r){
                if(self::authorize($r,'delete')!==true)throw new \UnexpectedValueException('Permission revoked');$target=self::target($r->get_url_params()['id']??null);
                if(!self::active($target))return self::response(self::row($target));
                $policy=ClientPolicy::policy($target);
                if($policy['accounts']['create'] || $policy['accounts']['delete']){
                    $others=array_filter(self::clients(),static function($user)use($target){$p=ClientPolicy::policy($user);return$user->ID!==$target->ID && self::active($user) && ($p['accounts']['create'] || $p['accounts']['delete']);});
                    if(!$others)throw new \LengthException('Last client account manager');
                }
                self::write($target->ID,self::DISABLED,static fn()=>update_user_meta($target->ID,self::DISABLED,'1'));
                if(self::active(self::fresh($target->ID)))throw new \RuntimeException('Account disable failed');
                \WP_Session_Tokens::get_instance($target->ID)->destroy_all();$deleted=\WP_Application_Passwords::delete_all_application_passwords($target->ID);
                self::fresh($target->ID);
                if(is_wp_error($deleted) || \WP_Session_Tokens::get_instance($target->ID)->get_all() || \WP_Application_Passwords::get_user_application_passwords($target->ID))throw new \RuntimeException('Account sessions remain');
                self::audit('account_disable',$target->ID);return self::response(self::row($target));
            });
        }catch(\Throwable $e){return self::failure($e);}
    }
    public static function initializeDemoPolicy($user,$policy): bool
    {
        if(!$user instanceof \WP_User || !class_exists(DemoLogin::class) || !DemoLogin::enabled() || !isset(DemoLogin::USERS[$user->user_login])
            || $user->roles!==['weact_client'] || !ClientPolicy::isClient($user) || user_can($user,'manage_options') || !self::active($user) || metadata_exists('user',$user->ID,ClientPolicy::META))return false;
        try{
            $policy=self::validatePolicy($policy);if($policy['accounts']['create'] || $policy['accounts']['delete'] || $policy['donations'])return false;
            foreach($policy['resources']as$ops)if($ops['delete'])return false;
            return self::mutation(static function()use($user,$policy){
                $latest=self::fresh($user->ID);if(!$latest || $latest->roles!==['weact_client'] || !ClientPolicy::isClient($latest) || !isset(DemoLogin::USERS[$latest->user_login]) || user_can($latest,'manage_options') || !self::active($latest) || metadata_exists('user',$user->ID,ClientPolicy::META))return false;
                $added=self::write($user->ID,ClientPolicy::META,static fn()=>add_user_meta($user->ID,ClientPolicy::META,$policy,true));
                if(!$added || ClientPolicy::policy(self::fresh($user->ID))!==$policy)throw new \RuntimeException('Demo policy seed failed');return true;
            });
        }catch(\Throwable $e){return false;}
    }
    public static function render(): void
    {
        $developer=ClientPolicy::isDeveloper();$policyPage=($_GET['page']??'')==='weact-client-permissions';
        if(!self::active(wp_get_current_user()) || ($policyPage && !$developer) || (!$policyPage && !self::canAccount('create') && !self::canAccount('delete'))){wp_die('이 계정 관리 화면에 접근할 권한이 없습니다.','',['response'=>403]);return;}
        ?>
        <div class="wrap" id="weact-client-permissions" data-api="<?= esc_attr(rest_url('weact/v1/manage/')) ?>" data-nonce="<?= esc_attr(wp_create_nonce('wp_rest')) ?>" data-mode="<?= $policyPage?'permissions':'accounts' ?>">
            <header class="cp-header"><div><p class="cp-eyebrow">WEACT CLIENT ACCESS</p><h1><?= $policyPage?'클라이언트 메뉴 권한 설정':'클라이언트 계정 관리' ?></h1><p>콘텐츠 업무 권한과 계정 추가·비활성 권한은 각각 관리합니다.</p></div><button type="button" id="cp-refresh">새로고침</button></header>
            <p id="cp-message" role="status" aria-live="polite">계정 정보를 불러오는 중입니다.</p>
            <section id="cp-policy" hidden><label for="cp-client">관리자 선택</label><select id="cp-client"></select><form id="cp-policy-form"><div class="cp-table-wrap"><table id="cp-matrix"><caption>홈페이지 메뉴별 권한</caption><thead><tr><th scope="col">업무 / 공개 메뉴</th><th scope="col">조회</th><th scope="col">추가</th><th scope="col">수정</th><th scope="col">삭제</th></tr></thead><tbody></tbody></table></div><fieldset id="cp-delegation"><legend>별도 업무 권한</legend><label><input id="cp-account-create" type="checkbox">클라이언트 계정 추가</label><label><input id="cp-account-delete" type="checkbox">클라이언트 계정 비활성</label><label><input id="cp-donations" type="checkbox">후원 현황 조회</label></fieldset><div id="cp-policy-summary" class="cp-summary"></div><label>현재 개발자 계정 비밀번호<input type="password" id="cp-policy-password" autocomplete="current-password" required></label><label><input type="checkbox" id="cp-policy-confirm" required>표시된 변경 내용을 확인했습니다.</label><button type="submit">확인한 권한 저장</button></form></section>
            <section id="cp-accounts" hidden><h2>클라이언트 관리자</h2><div id="cp-account-list"></div><form id="cp-create" hidden><h3>새 계정 만들기</h3><label>로그인 ID<input id="cp-login" pattern="[a-z0-9][a-z0-9._-]{2,59}" maxlength="60" required autocomplete="off"></label><label>초대 이메일<input id="cp-email" type="email" maxlength="254" required autocomplete="off"></label><label>표시 이름<input id="cp-name" maxlength="80" required></label><label>업무 프로필<select id="cp-profile"></select></label><p>새 계정은 최소 권한으로 생성됩니다. 개발자가 사용할 메뉴 권한을 지정해야 합니다.</p><label>내 현재 비밀번호<input id="cp-create-password" type="password" autocomplete="current-password" required></label><button type="submit">계정 생성 및 초대 메일 요청</button></form>
                <form id="cp-disable" hidden><h3>클라이언트 계정 비활성</h3><p id="cp-disable-target"></p><p>로그인과 기존 인증을 차단합니다. 작성한 글과 사진은 보존합니다.</p><label>내 현재 비밀번호<input id="cp-disable-password" type="password" autocomplete="current-password" required></label><label><input id="cp-disable-confirm" type="checkbox" required>위 계정의 접근을 차단하는 것을 확인했습니다.</label><button type="submit" class="cp-danger">확인한 계정 비활성</button><button id="cp-disable-cancel" type="button">취소</button></form></section>
        </div>
        <?php
    }
}
