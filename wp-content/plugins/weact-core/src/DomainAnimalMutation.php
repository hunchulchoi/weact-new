<?php
declare(strict_types=1);
namespace Weact;

/** Internal denial keeps native failures out of the HTTP payload. */
final class DomainAnimalMutationDenied extends \RuntimeException
{
    public function __construct(public readonly \WP_Error $error){parent::__construct('Animal write denied');}
}

/** Name-only fixture CAS. Canonical row and bounded receipts share Repository's transaction. */
final class DomainAnimalMutation
{
    private static ?string $writing=null;
    private const GRANT='_weact_next_animal_name_grant';
    private const MARKER='_weact_next_animal_fixture_run';
    public static function enabled(): bool
    {
        global $wpdb;
        return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='fixture'
            && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_';
    }
    public static function optionName(string $id): string
    {
        if(!self::uuid($id))throw new \DomainException('Invalid animal owner');
        return 'weact_next_animal_'.str_replace('-','',$id);
    }
    private static function uuid(mixed $id): bool{return is_string($id) && (bool)preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$id);}
    private static function uuid4(mixed $id): bool{return is_string($id) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$id);}
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'CONFLICT'=>'다른 곳에서 수정되었습니다. 입력을 유지하고 다시 확인해 주세요.',
            'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.','WRITE_DISABLED'=>'저장 연결을 준비 중입니다.',default=>'저장하지 못했습니다. 다시 시도해 주세요.'},['status'=>$status]);
    }
    private static function deny(string $code,int $status): never{throw new DomainAnimalMutationDenied(self::error($code,$status));}
    private static function checked(mixed $value): mixed
    {
        global $wpdb;if($value===false || ($wpdb->last_error??'')!=='')throw new \RuntimeException('Animal storage unavailable');return$value;
    }
    /** Remains active with write gates off. An existing marker, even malformed/expired, controls this owner. */
    public static function guard(string $id): void
    {
        if(self::$writing===$id)return;
        $row=self::optionRow($id,false);
        if($row!==null)throw new \DomainException('Controlled animal writer required');
    }
    private static function optionRow(string $id,bool $lock): ?array
    {
        global $wpdb;
        $row=self::checked($wpdb->get_row($wpdb->prepare("SELECT option_id,option_value FROM {$wpdb->options} WHERE option_name=%s".($lock?' FOR UPDATE':''),self::optionName($id)),ARRAY_A));
        if($row!==null && (!is_array($row) || $row===[] || !is_string($row['option_value']??null) || strlen($row['option_value'])>65536))throw new \RuntimeException('Animal ledger unavailable');
        return$row;
    }
    private static function encode(array $value): string{return json_encode($value,JSON_THROW_ON_ERROR);}
    private static function ledger(string $id,bool $lock): array
    {
        $row=self::optionRow($id,$lock);if($row===null)self::deny('FORBIDDEN',403);
        $value=json_decode($row['option_value'],true,32,JSON_THROW_ON_ERROR);
        if(!is_array($value) || self::encode($value)!==$row['option_value'] || array_keys($value)!==['id','run','actor','expiresAt','invariantHash','receipts']
            || $value['id']!==$id || !self::uuid4($value['run']) || !is_int($value['actor']) || $value['actor']<1
            || !is_int($value['expiresAt']) || !self::sha($value['invariantHash']) || !is_array($value['receipts']) || count($value['receipts'])>100)throw new \RuntimeException('Invalid animal ledger');
        foreach($value['receipts']as$uuid=>$receipt){
            if(!self::uuid4($uuid) || !is_array($receipt) || array_keys($receipt)!==['actor','requestHash','afterVersion','snapshotHash','relationsHash']
                || !is_int($receipt['actor']) || $receipt['actor']<1 || !self::sha($receipt['requestHash']) || !self::sha($receipt['snapshotHash']) || !self::sha($receipt['relationsHash'])
                || !is_int($receipt['afterVersion']) || $receipt['afterVersion']<2 || $receipt['afterVersion']>9007199254740991)throw new \RuntimeException('Invalid animal receipt');
        }
        return$value;
    }
    private static function sha(mixed $hash): bool{return is_string($hash) && (bool)preg_match('/^[a-f0-9]{64}$/D',$hash);}
    private static function hash(array $value): string{ksort($value);return hash('sha256',serialize($value));}
    private static function invariant(array $row): string{unset($row['name'],$row['version'],$row['updated_at']);return self::hash($row);}
    private static function authority(): array
    {
        $session=DomainAnimalBridge::session();if($session instanceof \WP_Error)throw new DomainAnimalMutationDenied($session);
        // Fixture ownership never substitutes for current adoption-menu edit authority.
        $permission=DomainAnimalBridge::menuPermission('edit');if($permission instanceof \WP_Error)throw new DomainAnimalMutationDenied($permission);
        $actor=$session['actor']['id'];$user=get_userdata($actor);if(!$user instanceof \WP_User)self::deny('AUTH_REQUIRED',401);
        return ['id'=>$actor,'role'=>weact_role(),'roles'=>$user->roles,'caps'=>$user->allcaps,
            'cookie'=>defined('LOGGED_IN_COOKIE')?hash('sha256',(string)($_COOKIE[LOGGED_IN_COOKIE]??'')):null];
    }
    private static function authorize(array $row,array $ledger,array $authority): array
    {
        if(!self::enabled())self::deny('WRITE_DISABLED',503);
        $actor=$authority['id'];clean_user_cache($actor);wp_cache_delete($actor,'user_meta');
        $markers=get_user_meta($actor,self::MARKER,false);$grants=get_user_meta($actor,self::GRANT,false);$user=get_userdata($actor);
        $expected=['id'=>$ledger['id'],'run'=>$ledger['run'],'expiresAt'=>$ledger['expiresAt'],'canEdit'=>true];
        if($ledger['actor']!==$actor || $ledger['expiresAt']<=time() || $markers!==[$ledger['run']] || count($grants)!==1 || $grants[0]!==$expected
            || !$user instanceof \WP_User || $user->user_login!=='nextcms_animal_'.str_replace('-','',$ledger['run'])
            || ($row['public_id']??null)!==$ledger['id'] || ($row['slug']??null)!=='nextcms-name-'.str_replace('-','',$ledger['run'])
            || ($row['species_code']??null)!=='dog' || ($row['deleted_at']??null)!==null || ($row['publication_status']??null)!=='draft'
            || ($row['protection_status']??null)!=='in_care' || ($row['adoption_status']??null)!=='available' || ($row['application_status']??null)!=='closed'
            || !Policy::canRead($authority['role'],$row))self::deny('FORBIDDEN',403);
        if(!hash_equals($ledger['invariantHash'],self::invariant($row)))self::deny('CONFLICT',409);
        return$expected;
    }
    public static function editable(array $row): bool
    {
        if(!self::enabled())return false;
        try{$authority=self::authority();self::authorize($row,self::ledger($row['public_id'],false),$authority);return self::authority()===$authority;}catch(\Throwable $e){return false;}
    }
    private static function fence(array $row,array $ledger,array $authority): void
    {
        $current=self::authority();if($current!==$authority)self::deny('FORBIDDEN',403);self::authorize($row,$ledger,$current);
    }
    private static function relations(array $row,bool $lock): string
    {
        global $wpdb;$p=$wpdb->prefix.'weact_';$suffix=$lock?' FOR UPDATE':'';$out=[];
        foreach(['animal_state_events'=>['animal_id','id'],'external_links'=>['animal_id','id'],'animal_content'=>['animal_id','content_id,relation'],
            'animal_media'=>['animal_id','asset_id'],'source_records'=>['animal_id','id'],'upload_sessions'=>['owner_animal_id','id']]as$table=>[$column,$order]){
            $rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$p}{$table} WHERE {$column}=%d ORDER BY {$order} LIMIT 201{$suffix}",$row['id']),ARRAY_A));
            if(!is_array($rows) || count($rows)>200 || array_filter($rows,static fn($r)=>!is_array($r)))throw new \RuntimeException('Animal relations unavailable');$out[$table]=$rows;
        }
        foreach(['media_assets'=>"SELECT m.* FROM {$p}animal_media am JOIN {$p}media_assets m ON m.id=am.asset_id WHERE am.animal_id=%d ORDER BY m.id",
            'media_variants'=>"SELECT v.* FROM {$p}animal_media am JOIN {$p}media_variants v ON v.asset_id=am.asset_id WHERE am.animal_id=%d ORDER BY v.id"]as$table=>$sql){
            $rows=self::checked($wpdb->get_results($wpdb->prepare($sql." LIMIT 201{$suffix}",$row['id']),ARRAY_A));
            if(!is_array($rows) || count($rows)>200 || array_filter($rows,static fn($r)=>!is_array($r)))throw new \RuntimeException('Animal media unavailable');$out[$table]=$rows;
        }
        return self::hash($out);
    }
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        add_action('rest_api_init',static function(){register_rest_route('weact/v1','/next-cms/animals/(?P<uuid>[a-f0-9-]{36})/name',[
            'methods'=>'POST','permission_callback'=>[DomainAnimalBridge::class,'permission'],'callback'=>static function($request){
                try{
                    if($request->get_method()!=='POST' || $request->get_query_params()!==[] || !preg_match('/^application\/json(?:\s*;\s*charset=utf-8)?$/iD',(string)$request->get_header('content-type')))return self::error('INVALID_REQUEST',400);
                    $input=DomainAnimalMutationInput::parse($request->get_body());if($input instanceof \WP_Error)return$input;
                    $value=self::apply($request->get_url_params()['uuid']??'',$input);
                    return $value instanceof \WP_Error?$value:new \WP_REST_Response($value,200,['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff']);
                }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
            }]);});
    }
    public static function apply(string $id,array $input): array|\WP_Error
    {
        if(!self::uuid($id))return self::error('INVALID_REQUEST',400);
        $input=DomainAnimalMutationInput::validate($input);if($input instanceof \WP_Error)return$input;
        if(!self::enabled())return self::error('WRITE_DISABLED',503);
        global $wpdb;$connectionGuard=null;$driver=null;$reportMode=null;$entered=false;
        try{
            if(self::$writing!==null)throw new \RuntimeException('Nested animal writer');
            // Production wpdb may reconnect/replay errno 2006. Strict mysqli exceptions prevent that replay.
            if(class_exists('wpdb') && $wpdb instanceof \wpdb){
                $handle=$wpdb->dbh;if(!$handle instanceof \mysqli)throw new \RuntimeException('Live connection required');
                $thread=mysqli_thread_id($handle);$driver=new \mysqli_driver();$reportMode=$driver->report_mode;mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);
                $connectionGuard=static function($sql)use($wpdb,$handle,$thread){
                    if($wpdb->dbh!==$handle || mysqli_thread_id($handle)!==$thread)throw new \RuntimeException('Animal connection changed');mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);return$sql;
                };add_filter('query',$connectionGuard,PHP_INT_MAX);
            }
            $active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));
            if($active!=='0' && $active!==0)throw new \RuntimeException('Existing transaction');
            foreach([$wpdb->options,$wpdb->users,$wpdb->usermeta,...array_map(static fn($t)=>$wpdb->prefix.'weact_'.$t,
                ['animals','species','animal_state_events','external_links','animal_content','animal_media','source_records','upload_sessions','media_assets','media_variants'])]as$table)
                if(self::checked($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',$table)))!=='InnoDB')throw new \RuntimeException('Transactional animal storage required');
            $authority=self::authority();$repo=new Repository($wpdb);$row=self::checked($repo->get($id));if($row===null)self::deny('NOT_FOUND',404);
            $initial=self::ledger($id,false);self::authorize($row,$initial,$authority);
            self::checked($wpdb->query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED'));
            $guard=static function()use($wpdb){$active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));if($active!=='1' && $active!==1)throw new \RuntimeException('Animal transaction lost');};
            $requestHash=self::hash(['action'=>'name','id'=>$id,'actor'=>$authority['id'],'input'=>$input]);$ledger=null;$baseline=null;$related=null;
            $beforeWrite=static function(?array $old)use($id,$input,$authority,$initial,$requestHash,&$ledger,&$baseline,&$related,$guard): ?array {
                $guard();if($old===null)self::deny('NOT_FOUND',404);$ledger=self::ledger($id,true);
                if(array_diff_key($ledger,['receipts'=>true])!==array_diff_key($initial,['receipts'=>true]))self::deny('FORBIDDEN',403);
                self::fence($old,$ledger,$authority);$baseline=$old;$related=self::relations($old,true);$guard();
                $receipt=$ledger['receipts'][$input['mutationId']]??null;
                if($receipt!==null){
                    if($receipt['actor']!==$authority['id'] || !hash_equals($receipt['requestHash'],$requestHash) || $receipt['afterVersion']!==$old['version']
                        || !hash_equals($receipt['snapshotHash'],self::hash($old)) || !hash_equals($receipt['relationsHash'],$related))self::deny('CONFLICT',409);
                    self::fence($old,$ledger,$authority);return$old;
                }
                if(count($ledger['receipts'])>=100)throw new \RuntimeException('Animal receipt capacity reached');return null;
            };
            $beforeCommit=static function(array $saved)use($id,$input,$authority,$requestHash,&$ledger,&$baseline,&$related,$guard,$wpdb): void {
                $guard();if($saved['public_id']!==$id || $saved['version']!==$input['version']+1 || $saved['name']!==$input['name'] || self::invariant($saved)!==self::invariant($baseline)
                    || self::relations($saved,true)!==$related)throw new \RuntimeException('Animal preservation failed');
                self::fence($saved,$ledger,$authority);
                $ledger['receipts'][$input['mutationId']]=['actor'=>$authority['id'],'requestHash'=>$requestHash,'afterVersion'=>$saved['version'],'snapshotHash'=>self::hash($saved),'relationsHash'=>$related];
                $encoded=self::encode($ledger);if(strlen($encoded)>65536)throw new \RuntimeException('Animal ledger full');
                $guard();if(self::checked($wpdb->update($wpdb->options,['option_value'=>$encoded],['option_name'=>self::optionName($id)]))!==1)throw new \RuntimeException('Animal receipt write failed');
                if(self::ledger($id,true)!==$ledger)throw new \RuntimeException('Animal receipt verification failed');
                self::fence($saved,$ledger,$authority);$guard();
            };
            self::$writing=$id;$entered=true;
            $saved=$repo->save(['public_id'=>$id,'name'=>$input['name']],$authority['role'],'wp:'.$authority['id'],$input['version'],'',$beforeCommit,$beforeWrite,$guard);
            // A committed result is never compensated after an auth failure or ambiguous COMMIT response.
            self::fence($saved,$ledger,$authority);$current=self::checked($repo->get($id));if($current===null)self::deny('NOT_FOUND',404);
            if(self::hash($current)!==self::hash($saved) || self::relations($current,false)!==$related)self::deny('CONFLICT',409);
            $out=DomainAnimalBridge::detail($id);if($out instanceof \WP_Error)return$out;
            $current=self::checked($repo->get($id));if($current===null)self::deny('NOT_FOUND',404);
            if(self::hash($current)!==self::hash($saved) || self::relations($current,false)!==$related)self::deny('CONFLICT',409);
            $latest=self::ledger($id,false);
            if($latest!==$ledger)self::deny('CONFLICT',409);
            self::fence($current,$latest,$authority);
            if($out['id']!==$id || $out['version']!==$input['version']+1 || $out['name']!==$input['name'])self::deny('CONFLICT',409);
            if($out['canEdit']!==true)self::deny('FORBIDDEN',403);return$out;
        }catch(DomainAnimalMutationDenied $e){return$e->error;}catch(Conflict $e){return self::error('CONFLICT',409);}
        catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
        finally{
            if($entered)self::$writing=null;
            try{wp_cache_delete(self::optionName($id),'options');wp_cache_delete('alloptions','options');wp_cache_delete('notoptions','options');}catch(\Throwable $ignored){}
            if($connectionGuard!==null)remove_filter('query',$connectionGuard,PHP_INT_MAX);
            if($driver!==null)mysqli_report($reportMode);
        }
    }
}
