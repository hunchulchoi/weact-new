<?php
declare(strict_types=1);
namespace Weact;

require_once __DIR__.'/CmsBoard.php';
require_once __DIR__.'/ClientManagementResourceAccess.php';

final class BoardLayoutDenied extends \RuntimeException
{public function __construct(public readonly \WP_Error $error){parent::__construct('Board request denied');}}

/** Unregistered CMS adapter. Reading never creates or rewrites an option. */
final class BoardLayoutBridge
{
    private const OPTION='weact_board_layouts';
    private const MARKER='_weact_next_board_fixture_run';
    private const GRANT='_weact_next_board_fixture_grant';
    private static bool $writing=false,$control=false,$dml=false;
    private static ?array $pin=null;
    private static ?string $writeSql=null;
    private static function check(bool $yes): void {if(!$yes)throw new \RuntimeException('Board storage unavailable');}
    private static function error(string $code,int $status): \WP_Error
    {return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'표시 설정 권한이 없습니다.','CONFLICT'=>'표시 설정이 변경되었습니다. 다시 확인해 주세요.','NO_CHANGE'=>'변경된 표시 설정이 없습니다.','WRITE_DISABLED'=>'표시 설정 저장이 비활성화되어 있습니다.',default=>'표시 설정을 처리하지 못했습니다. 다시 시도해 주세요.'},['status'=>$status]);}
    private static function deny(string $code,int $status): never {throw new BoardLayoutDenied(self::error($code,$status));}
    private static function uuid(mixed $v): bool {return is_string($v) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$v)===1;}
    private static function sha(mixed $v): bool {return is_string($v) && preg_match('/^[a-f0-9]{64}$/D',$v)===1;}
    private static function version(mixed $v): bool {return is_string($v) && preg_match('/^sha256:[a-f0-9]{64}$/D',$v)===1;}
    private static function hash(mixed $v): string {return hash('sha256',serialize($v));}
    private static function keys(array $v,array $expected): void {$keys=array_keys($v);sort($keys);sort($expected);self::check($keys===$expected);foreach($v as$k=>$unused)self::check(\ReflectionReference::fromArrayElement($v,$k)===null);}
    private static function id(mixed $v): int {self::check((is_int($v)||is_string($v)) && preg_match('/^[1-9][0-9]*$/D',(string)$v)===1 && (int)$v<=9007199254740991 && (int)$v>0 && (string)(int)$v===(string)$v);return(int)$v;}
    private static function label(mixed $v,bool $nonempty=false): string {self::check(is_string($v) && (!$nonempty || $v!=='') && mb_check_encoding($v,'UTF-8') && strlen($v)<=1000 && mb_strlen($v,'UTF-8')<=250 && preg_match('/[\x00-\x1f\x7f]/u',$v)===0);return$v;}
    private static function connection(): void {global $wpdb;if(self::$pin===null)return;self::check($wpdb===self::$pin[0]);if(self::$pin[1]!==null)self::check($wpdb->dbh===self::$pin[1] && mysqli_thread_id(self::$pin[1])===self::$pin[2]);}
    private static function checked(mixed $v): mixed {global $wpdb;self::connection();self::check($v!==false && ($wpdb->last_error??'')==='');return$v;}
    public static function enabled(): bool {global $wpdb;return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture' && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $wpdb->options==='weactnew_options' && $wpdb->users==='weactnew_users' && $wpdb->usermeta==='weactnew_usermeta';}
    public static function optionName(string $run): string {if(!self::uuid($run))throw new \DomainException('Invalid board fixture');return'weact_next_board_'.str_replace('-','',$run);}
    private static function option(string $name,bool $lock=false): ?array
    {
        global $wpdb;$rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT option_id,option_name,CASE WHEN OCTET_LENGTH(option_value)<=524288 THEN option_value ELSE NULL END AS option_value FROM {$wpdb->options} WHERE option_name=%s LIMIT 2".($lock?' FOR UPDATE':''),$name),ARRAY_A));
        self::check(is_array($rows) && array_is_list($rows) && count($rows)<=1);if($rows===[])return null;$row=$rows[0];self::check(is_array($row));self::keys($row,['option_id','option_name','option_value']);self::id($row['option_id']);self::check($row['option_name']===$name && is_string($row['option_value']) && strlen($row['option_value'])<=524288 && mb_check_encoding($row['option_value'],'UTF-8'));return$row;
    }
    /** Mirror the existing 4/5/6-key CmsBoard projection, without get_option cache. */
    private static function layouts(?array $row,bool $strict=false): array
    {
        if($row===null){if($strict)throw new \RuntimeException('Board option missing');return CmsBoard::DEFAULTS;}
        $raw=$row['option_value'];$value=null;
        if(str_starts_with($raw,'a:')){$value=@unserialize($raw,['allowed_classes'=>false,'max_depth'=>8]);if(!is_array($value) || serialize($value)!==$raw)$value=null;}
        try{
            if(!is_array($value))throw new \DomainException('Invalid board layouts');
            foreach($value as$k=>$v)self::check(\ReflectionReference::fromArrayElement($value,$k)===null && is_string($v) && in_array($v,CmsBoard::LAYOUTS,true));
            if(count($value)===5)return CmsBoard::sanitize($value);
            if(count($value)===6){self::keys($value,['all',...array_keys(CmsBoard::TABS)]);unset($value['all']);return CmsBoard::sanitize($value);}
            self::keys($value,['all','story','notice','report']);return['rescue'=>$value['story'],'animal_updates'=>$value['story'],'press'=>CmsBoard::DEFAULTS['press'],'notice'=>$value['notice'],'report'=>$value['report']];
        }catch(\Throwable $e){if($strict)throw new \RuntimeException('Invalid board storage');return CmsBoard::DEFAULTS;}
    }
    /** Complete private authority snapshot; normal per-menu denial is not an error for other tabs. */
    private static function access(): array
    {
        $reads=[];$edits=[];$base=null;
        foreach(CmsBoard::TABS as$tab=>$label){
            $r='stories.'.$tab;$view=ClientManagementResourceAccess::authorize($r,'view');
            if($view instanceof \WP_Error){if($view->get_error_code()!=='FORBIDDEN')throw new BoardLayoutDenied($view);$reads[$r]=false;$edits[$r]=false;continue;}
            self::check(is_array($view) && is_array($view['session']??null));$actor=$view['session']['actor'];self::check(is_int($actor['id']??null));self::id($actor['id']);self::label($actor['label']??null);if($base!==null && $base!==$view)self::deny('FORBIDDEN',403);$base=$view;$reads[$r]=true;
            $edit=ClientManagementResourceAccess::authorize($r,'edit');if($edit instanceof \WP_Error){if($edit->get_error_code()!=='FORBIDDEN')throw new BoardLayoutDenied($edit);$edits[$r]=false;}else{if($edit!==$view)self::deny('FORBIDDEN',403);$edits[$r]=true;}
        }
        if($base===null)self::deny('FORBIDDEN',403);return['base'=>$base,'reads'=>$reads,'edits'=>$edits];
    }
    private static function metadata(int $actor,string $key): array {global $wpdb;$wpdb->last_error='';$v=get_user_meta($actor,$key,false);self::checked(true);self::check(is_array($v) && array_is_list($v) && count($v)<=1);return$v;}
    private static function fixture(array $access): array
    {
        $actor=$access['base']['session']['actor']['id'];$markers=self::metadata($actor,self::MARKER);$grants=self::metadata($actor,self::GRANT);
        if(count($markers)!==1 || !self::uuid($markers[0]) || count($grants)!==1 || !is_array($grants[0]))self::deny('FORBIDDEN',403);
        $run=$markers[0];$g=$grants[0];self::keys($g,['version','run','actor','option','expiresAt']);$expected=['version'=>1,'run'=>$run,'actor'=>$actor,'option'=>self::OPTION,'expiresAt'=>$g['expiresAt']];
        if($g!==$expected || !is_int($g['expiresAt']) || $g['expiresAt']<=time() || $g['expiresAt']>time()+86400)self::deny('FORBIDDEN',403);
        clean_user_cache($actor);wp_cache_delete($actor,'user_meta');$user=get_userdata($actor);if(!$user instanceof \WP_User || $user->ID!==$actor || $user->user_login!=='nextcms_board_actor_'.str_replace('-','',$run))self::deny('FORBIDDEN',403);
        return$g;
    }
    private static function editable(array $access): bool
    {if(!self::enabled())return false;try{$g=self::fixture($access);$ledger=self::ledger($g['run'],false)['value'];foreach($g as$k=>$v)if($ledger[$k]!==$v)self::deny('FORBIDDEN',403);return true;}catch(BoardLayoutDenied $e){if($e->error->get_error_code()==='FORBIDDEN')return false;throw$e;}}
    private static function page(array $access,?array $row): array
    {
        $layouts=self::layouts($row);$enabled=self::editable($access);if($enabled)try{self::layouts($row,true);}catch(\Throwable $e){$enabled=false;}$tabs=[];foreach(CmsBoard::TABS as$tab=>$label)$tabs[]=['resource'=>'stories.'.$tab,'label'=>self::label($label,true),'layout'=>$layouts[$tab],'canEdit'=>$enabled && $access['edits']['stories.'.$tab]];
        $actor=$access['base']['session']['actor'];$version='sha256:'.self::hash(['actor'=>$actor,'row'=>$row,'layouts'=>$layouts]);return['actor'=>$actor,'version'=>$version,'writesEnabled'=>$enabled,'tabs'=>$tabs];
    }
    public static function snapshot(): array|\WP_Error
    {try{$before=self::access();$row=self::option(self::OPTION);$page=self::page($before,$row);$fresh=self::option(self::OPTION);$after=self::access();if($after!==$before)self::deny('FORBIDDEN',403);if($fresh!==$row)self::deny('CONFLICT',409);if(self::page($after,$fresh)!==$page)self::deny('FORBIDDEN',403);return$page;}catch(BoardLayoutDenied $e){return$e->error;}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}
    public static function session(): array|\WP_Error
    {try{$before=self::access();$snapshot=self::snapshot();if($snapshot instanceof \WP_Error)return$snapshot;$after=self::access();if($before!==$after)self::deny('FORBIDDEN',403);return$after['base']['session'];}catch(BoardLayoutDenied $e){return$e->error;}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}
    public static function permission($request): true|\WP_Error
    {$session=self::session();if($session instanceof \WP_Error)return$session;$nonce=$request->get_header('x_wp_nonce');return is_string($nonce) && wp_verify_nonce($nonce,'wp_rest')?true:self::error('AUTH_REQUIRED',401);}
    private static function input(array $v): array {self::keys($v,['resource','layout','version','mutationId']);self::check(is_string($v['resource']) && in_array($v['resource'],array_map(static fn($t)=>'stories.'.$t,array_keys(CmsBoard::TABS)),true) && is_string($v['layout']) && in_array($v['layout'],CmsBoard::LAYOUTS,true) && self::version($v['version']) && self::uuid($v['mutationId']));return['resource'=>$v['resource'],'layout'=>$v['layout'],'version'=>$v['version'],'mutationId'=>$v['mutationId']];}
    private static function ledger(string $run,bool $lock): array
    {
        $row=self::option(self::optionName($run),$lock);if($row===null)self::deny('FORBIDDEN',403);$v=json_decode($row['option_value'],true,16,JSON_THROW_ON_ERROR);self::check(is_array($v) && json_encode($v,JSON_THROW_ON_ERROR)===$row['option_value']);self::keys($v,['version','run','actor','option','expiresAt','receipts']);
        self::check(array_keys($v)===['version','run','actor','option','expiresAt','receipts'] && $v['version']===1 && $v['run']===$run && is_int($v['actor']) && $v['actor']>0 && $v['actor']<=9007199254740991 && $v['option']===self::OPTION && is_int($v['expiresAt']) && is_array($v['receipts']) && count($v['receipts'])<=100);
        foreach($v['receipts']as$id=>$r){self::check(self::uuid($id) && is_array($r));self::keys($r,['requestHash','beforeVersion','afterVersion','afterRawHash','authorityHash']);self::check(array_keys($r)===['requestHash','beforeVersion','afterVersion','afterRawHash','authorityHash'] && self::sha($r['requestHash']) && self::version($r['beforeVersion']) && self::version($r['afterVersion']) && $r['beforeVersion']!==$r['afterVersion'] && self::sha($r['afterRawHash']) && self::sha($r['authorityHash']));}return['row'=>$row,'value'=>$v];
    }
    private static function grant(array $access,array $ledger,string $resource): void {if(!self::enabled())self::deny('WRITE_DISABLED',503);if(!$access['edits'][$resource] || !$access['reads'][$resource])self::deny('FORBIDDEN',403);$g=self::fixture($access);foreach($g as$k=>$v)if($ledger[$k]!==$v)self::deny('FORBIDDEN',403);}
    private static function transaction(): void {global $wpdb;self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[1,'1'],true));}
    private static function control(string $sql): void {global $wpdb;self::check(!self::$control);self::$control=true;if($sql==='COMMIT' || $sql==='ROLLBACK')self::$dml=false;try{self::checked($wpdb->query($sql));if($sql==='START TRANSACTION')self::$dml=true;}finally{self::$control=false;}}
    /** Lock the actor row and complete user_id metadata range, including insertion gaps. */
    private static function actorRows(int $id): array
    {
        global $wpdb;$users=self::checked($wpdb->get_results($wpdb->prepare("SELECT ID,CASE WHEN OCTET_LENGTH(user_login)<=65536 THEN user_login ELSE NULL END AS user_login FROM {$wpdb->users} WHERE ID=%d FOR UPDATE",$id),ARRAY_A));self::check(is_array($users) && count($users)===1 && is_array($users[0]));self::keys($users[0],['ID','user_login']);self::check(self::id($users[0]['ID'])===$id && is_string($users[0]['user_login']));
        $ids=self::checked($wpdb->get_results($wpdb->prepare("SELECT umeta_id FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d ORDER BY umeta_id LIMIT 1001 FOR UPDATE",$id),ARRAY_A));self::check(is_array($ids) && array_is_list($ids) && count($ids)<=1000);
        $sum=self::checked($wpdb->get_var($wpdb->prepare("SELECT COALESCE(SUM(OCTET_LENGTH(meta_key)+OCTET_LENGTH(meta_value)+32),0) FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d",$id)));self::check((is_int($sum)||is_string($sum)) && preg_match('/^(?:0|[1-9][0-9]*)$/D',(string)$sum)===1 && strlen((string)$sum)<=8 && (int)$sum<=8388608);
        $rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT umeta_id,user_id,meta_key,CASE WHEN OCTET_LENGTH(meta_value)<=65536 THEN meta_value ELSE NULL END AS meta_value FROM {$wpdb->usermeta} FORCE INDEX (user_id) WHERE user_id=%d ORDER BY umeta_id LIMIT 1001 FOR UPDATE",$id),ARRAY_A));self::check(is_array($rows) && array_is_list($rows) && count($rows)===count($ids));$last=0;$bytes=0;foreach($rows as$i=>$r){self::check(is_array($r));self::keys($r,['umeta_id','user_id','meta_key','meta_value']);$mid=self::id($r['umeta_id']);self::check($mid>$last && $mid===self::id($ids[$i]['umeta_id']) && self::id($r['user_id'])===$id && is_string($r['meta_key']) && strlen($r['meta_key'])<=255 && is_string($r['meta_value']) && strlen($r['meta_value'])<=65536);$last=$mid;$bytes+=strlen(serialize($r));self::check($bytes<=8388608);}return['user'=>$users[0],'metadata'=>$rows];
    }
    private static function cas(array $row,string $raw): void {global $wpdb;self::transaction();self::check(strlen($raw)<=524288 && self::$writeSql===null);$sql=$wpdb->prepare("UPDATE {$wpdb->options} SET option_value=%s WHERE option_name=%s AND BINARY option_name=BINARY %s AND BINARY option_value=BINARY %s AND option_id=%d",$raw,$row['option_name'],$row['option_name'],$row['option_value'],self::id($row['option_id']));self::$writeSql=$sql;try{$n=self::checked($wpdb->query($sql));}finally{self::$writeSql=null;}if($n!==1)self::deny('CONFLICT',409);}
    public static function save(array $input): array|\WP_Error
    {
        try{$input=self::input($input);}catch(\Throwable $e){return self::error('INVALID_REQUEST',400);}if(!self::enabled())return self::error('WRITE_DISABLED',503);
        global $wpdb;$owned=false;$entered=false;$guard=null;$driver=null;$mode=null;$suppression=null;$result=null;$run=null;
        try{
            self::check(!self::$writing);self::$writing=true;$entered=true;self::$pin=[$wpdb,null,null];
            if(class_exists('wpdb') && $wpdb instanceof \wpdb){self::check($wpdb->dbh instanceof \mysqli);self::$pin=[$wpdb,$wpdb->dbh,mysqli_thread_id($wpdb->dbh)];$driver=new \mysqli_driver;$mode=$driver->report_mode;mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);$suppression=$wpdb->suppress_errors(true);}
            $guard=static function($sql)use($driver){self::connection();self::check(is_string($sql) && (preg_match('/^\s*SELECT\b/i',$sql)===1 || (self::$dml && self::$writeSql!==null && $sql===self::$writeSql) || (self::$control && in_array($sql,['SET TRANSACTION ISOLATION LEVEL REPEATABLE READ','START TRANSACTION','COMMIT','ROLLBACK'],true))));if($driver!==null)mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);return$sql;};add_filter('query',$guard,PHP_INT_MAX);
            self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true) && in_array(self::checked($wpdb->get_var('SELECT @@session.autocommit')),[1,'1'],true));
            foreach([$wpdb->users,$wpdb->usermeta,$wpdb->options]as$table)self::check(self::checked($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',$table)))==='InnoDB');self::check(in_array(self::checked($wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s AND INDEX_NAME='user_id' AND COLUMN_NAME='user_id' AND SEQ_IN_INDEX=1 AND INDEX_TYPE='BTREE'",$wpdb->usermeta))),[1,'1'],true));
            $access=self::access();$g=self::fixture($access);$run=$g['run'];$initial=self::ledger($run,false);self::grant($access,$initial['value'],$input['resource']);
            self::control('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');$owned=true;self::control('START TRANSACTION');self::transaction();self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.tx_isolation')),['REPEATABLE-READ','REPEATABLE READ'],true));
            $actor=$access['base']['session']['actor']['id'];$actorRows=self::actorRows($actor);$row=self::option(self::OPTION,true);$layouts=self::layouts($row,true);$locked=self::ledger($run,true);$ledger=$locked['value'];if($ledger!==$initial['value'])self::deny('CONFLICT',409);self::grant($access,$ledger,$input['resource']);if(self::access()!==$access)self::deny('FORBIDDEN',403);
            $page=self::page($access,$row);$hash=self::hash(['actor'=>$actor,'input'=>$input]);$authorityHash=self::hash($access['base']['authority']);$receipt=$ledger['receipts'][$input['mutationId']]??null;
            if($receipt!==null){if($receipt['requestHash']!==$hash || $receipt['beforeVersion']!==$input['version'] || $receipt['afterVersion']!==$page['version'] || $receipt['afterRawHash']!==self::hash($row) || $receipt['authorityHash']!==$authorityHash)self::deny('CONFLICT',409);}
            else{
                if($page['version']!==$input['version'])self::deny('CONFLICT',409);$tab=substr($input['resource'],8);if($layouts[$tab]===$input['layout'])self::deny('NO_CHANGE',422);self::check(count($ledger['receipts'])<100);$layouts[$tab]=$input['layout'];$raw=serialize(CmsBoard::sanitize($layouts));self::cas($row,$raw);$expected=$row;$expected['option_value']=$raw;
                if(self::option(self::OPTION,true)!==$expected)self::deny('CONFLICT',409);if(self::access()!==$access)self::deny('FORBIDDEN',403);self::grant($access,$ledger,$input['resource']);$page=self::page($access,$expected);$row=$expected;
                $receipt=['requestHash'=>$hash,'beforeVersion'=>$input['version'],'afterVersion'=>$page['version'],'afterRawHash'=>self::hash($row),'authorityHash'=>$authorityHash];$ledger['receipts'][$input['mutationId']]=$receipt;self::cas($locked['row'],json_encode($ledger,JSON_THROW_ON_ERROR));
                if(self::ledger($run,true)['value']!==$ledger)self::deny('CONFLICT',409);
            }
            self::grant($access,$ledger,$input['resource']);if(self::access()!==$access)self::deny('FORBIDDEN',403);if(self::actorRows($actor)!==$actorRows || self::option(self::OPTION,true)!==$row || self::page($access,$row)!==$page)self::deny('CONFLICT',409);
            self::transaction();self::control('COMMIT');self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true));$owned=false;
            $after=self::access();self::grant($after,$ledger,$input['resource']);if($after!==$access)self::deny('FORBIDDEN',403);if(self::option(self::OPTION)!==$row || self::ledger($run,false)['value']!==$ledger || self::actorRows($actor)!==$actorRows)self::deny('CONFLICT',409);$current=self::snapshot();if($current instanceof \WP_Error)throw new BoardLayoutDenied($current);if($current!==$page)self::deny('CONFLICT',409);$result=$current;
        }catch(BoardLayoutDenied $e){$result=$e->error;}catch(\Throwable $e){$result=self::error('SOURCE_UNAVAILABLE',503);}
        finally{
            if($owned){$observed=$wpdb;try{$wpdb=self::$pin[0]??$wpdb;$active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));if(in_array($active,[1,'1'],true))self::control('ROLLBACK');self::check(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true));}catch(\Throwable $e){$result=self::error('SOURCE_UNAVAILABLE',503);}finally{$wpdb=$observed;}}
            foreach([self::OPTION,$run!==null?self::optionName($run):null,'alloptions','notoptions']as$key)if($key!==null)try{wp_cache_delete($key,'options');}catch(\Throwable $ignored){}
            try{if(isset($actor)){clean_user_cache($actor);wp_cache_delete($actor,'user_meta');}}catch(\Throwable $ignored){}
            try{if($guard!==null)remove_filter('query',$guard,PHP_INT_MAX);if($driver!==null)mysqli_report($mode);if($suppression!==null)(self::$pin[0]??$wpdb)->suppress_errors($suppression);}catch(\Throwable $ignored){$result=self::error('SOURCE_UNAVAILABLE',503);}
            if($entered){self::$writing=false;self::$control=false;self::$dml=false;self::$pin=null;self::$writeSql=null;}
        }return$result??self::error('SOURCE_UNAVAILABLE',503);
    }
    /** Exact4 all-string JSON: decoded-key duplicates cannot be hidden by json_decode. */
    public static function parse(string $raw): array|\WP_Error
    {
        try{
            self::check(strlen($raw)>0 && strlen($raw)<=8192 && mb_check_encoding($raw,'UTF-8'));$decoded=json_decode($raw,true,4,JSON_THROW_ON_ERROR);self::check(is_array($decoded));
            $string='"(?:[^"\\\\\x00-\x1f]|\\\\(?:["\\\\/bfnrt]|u[0-9a-fA-F]{4}))*"';$pair='('.$string.')\s*:\s*('.$string.')';self::check(preg_match('~^\s*\{\s*'.$pair.'(?:\s*,\s*'.$pair.')*\s*\}\s*$~Du',$raw)===1);preg_match_all('~'.$pair.'~u',$raw,$pairs,PREG_SET_ORDER);$seen=[];foreach($pairs as$p){$key=json_decode($p[1],true,2,JSON_THROW_ON_ERROR);self::check(!isset($seen[$key]));$seen[$key]=true;}self::check(count($seen)===4);return self::input($decoded);
        }catch(\Throwable $e){return self::error('INVALID_REQUEST',400);}
    }
    private static function headers(): array {return['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff','X-Robots-Tag'=>'noindex, nofollow'];}
    private static function response(array|\WP_Error $v,bool $head=false): \WP_REST_Response {return new \WP_REST_Response($head?null:($v instanceof \WP_Error?['code'=>$v->get_error_code()]:$v),$v instanceof \WP_Error?$v->get_error_data()['status']:200,self::headers());}
    public static function isBootstrapRequest(): bool {global $pagenow;return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && $pagenow==='admin-post.php' && ($_SERVER['REQUEST_METHOD']??'')==='GET' && ($_GET['action']??null)==='weact_board_layout_session';}
    public static function bootstrap(): void
    {
        nocache_headers();foreach(self::headers()as$k=>$v)header($k.': '.$v);$method=$_SERVER['REQUEST_METHOD']??'';if($method!=='GET')header('Allow: GET');if($method==='HEAD'){status_header(405);exit;}
        $v=$method!=='GET'?self::error('INVALID_REQUEST',405):(array_keys($_GET)!==['action'] || ($_GET['action']??null)!=='weact_board_layout_session' || ($_SERVER['QUERY_STRING']??'')!=='action=weact_board_layout_session'?self::error('INVALID_REQUEST',400):self::session());if($v instanceof \WP_Error)wp_send_json(['code'=>$v->get_error_code()],$v->get_error_data()['status']);wp_send_json($v);
    }
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;foreach(['admin_post_','admin_post_nopriv_']as$p)add_action($p.'weact_board_layout_session',[self::class,'bootstrap']);
        add_filter('rest_post_dispatch',static function($response,$server,$request){if(preg_match('#^/weact/v1/next-cms/board-layouts(?:/save)?/?$#D',$request->get_route()))foreach(self::headers()as$k=>$v)$response->header($k,$v);return$response;},10,3);
        add_action('rest_api_init',static function(){foreach([''=>'GET','/save'=>'POST']as$suffix=>$method)register_rest_route('weact/v1','/next-cms/board-layouts'.$suffix,['methods'=>'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS','permission_callback'=>static function($request)use($method){return$request->get_method()===$method?self::permission($request):true;},'callback'=>static function($request)use($method){
            try{if($request->get_method()!==$method){$r=self::response(self::error('INVALID_REQUEST',405),$request->get_method()==='HEAD');$r->header('Allow',$method);return$r;}if($request->get_query_params()!==[])return self::response(self::error('INVALID_REQUEST',400));if($method==='GET')return self::response(self::snapshot());if(preg_match('/^application\/json(?:\s*;\s*charset=utf-8)?$/iD',(string)$request->get_header('content-type'))!==1)return self::response(self::error('INVALID_REQUEST',400));$input=self::parse($request->get_body());return self::response($input instanceof \WP_Error?$input:self::save($input));}catch(\Throwable $e){return self::response(self::error('SOURCE_UNAVAILABLE',503));}
        }]);});
    }
}
