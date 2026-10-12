<?php
declare(strict_types=1);
namespace Weact;

final class PopupDenied extends \RuntimeException {public function __construct(public readonly \WP_Error $error){parent::__construct('Popup write denied');}}

/** Bounded option JSON CAS for an existing, actor-owned fixture ledger only. */
final class PopupMutation
{
    private static function deny(string $code,int $status): never {throw new PopupDenied(PopupBridge::error($code,$status));}
    private static function checked($value){global $wpdb;if($value===false || ($wpdb->last_error??'')!=='')throw new \RuntimeException('Popup storage unavailable');return$value;}
    public static function optionName(string $run): string {if(!PopupInput::uuid($run))throw new \DomainException('Invalid popup owner');return'weact_next_popup_'.str_replace('-','',$run);}
    private static function encode(array $value): string {return json_encode($value,JSON_THROW_ON_ERROR);}
    private static function sha(mixed $value): bool {return is_string($value) && preg_match('/^[a-f0-9]{64}$/D',$value)===1;}
    private static function hash(array $value): string {return hash('sha256',self::encode($value));}
    public static function readLedger(string $run,bool $lock=false): array
    {
        global $wpdb;$row=self::checked($wpdb->get_row($wpdb->prepare("SELECT option_id,option_value FROM {$wpdb->options} WHERE option_name=%s".($lock?' FOR UPDATE':''),self::optionName($run)),ARRAY_A));
        if($row===null)self::deny('FORBIDDEN',403);
        if(!is_array($row) || !is_string($row['option_value']??null) || strlen($row['option_value'])>262144)throw new \RuntimeException('Invalid popup collection');
        $value=json_decode($row['option_value'],true,16,JSON_THROW_ON_ERROR);
        if(!is_array($value) || self::encode($value)!==$row['option_value'] || array_keys($value)!==['run','actor','expiresAt','revision','items','receipts']
            || $value['run']!==$run || !is_int($value['actor']) || $value['actor']<1 || $value['actor']>9007199254740991 || !is_int($value['expiresAt']) || $value['expiresAt']<1
            || !is_int($value['revision']) || $value['revision']<0 || $value['revision']>9007199254740991 || !is_array($value['items']) || !array_is_list($value['items']) || count($value['items'])>20
            || !is_array($value['receipts']) || count($value['receipts'])>100)throw new \RuntimeException('Invalid popup ledger');
        $seen=[];foreach($value['items']as$item){if(!PopupInput::record($item) || isset($seen[$item['id']]))throw new \RuntimeException('Invalid popup record');$seen[$item['id']]=true;}
        foreach($value['receipts']as$uuid=>$receipt){
            if(!PopupInput::uuid($uuid) || !is_array($receipt) || array_keys($receipt)!==['actor','requestHash','snapshotHash','recordId','version'] || $receipt['actor']!==$value['actor']
                || !self::sha($receipt['requestHash']) || !self::sha($receipt['snapshotHash']) || !PopupInput::uuid($receipt['recordId']) || !isset($seen[$receipt['recordId']])
                || !is_int($receipt['version']) || $receipt['version']<1 || $receipt['version']>9007199254740991)throw new \RuntimeException('Invalid popup receipt');
        }
        return$value;
    }
    private static function fence(array $before,array $ledger,string $operation): void
    {
        if(!CmsMutation::enabled())self::deny('WRITE_DISABLED',503);$context=PopupBridge::context($operation,$ledger);
        if($context instanceof \WP_Error)throw new PopupDenied($context);
        if($context['authority']!==$before['authority'])self::deny('FORBIDDEN',403);
    }
    private static function active(): void {global $wpdb;$value=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));if($value!=='1' && $value!==1)throw new \RuntimeException('Popup transaction lost');}
    private static function clear(string $key): void {foreach([$key,'alloptions','notoptions']as$name)wp_cache_delete($name,'options');}
    public static function save(array $input): array|\WP_Error
    {
        $input=PopupInput::validate($input);if($input instanceof \WP_Error)return$input;if(!CmsMutation::enabled())return PopupBridge::error('WRITE_DISABLED',503);
        global $wpdb;$connectionGuard=null;$driver=null;$reportMode=null;$started=false;$commitAttempted=false;$key=null;
        try{
            // wpdb otherwise reconnects/replays errno 2006. Pin the handle and enable strict mysqli errors.
            if(class_exists('wpdb') && $wpdb instanceof \wpdb){$handle=$wpdb->dbh;if(!$handle instanceof \mysqli)throw new \RuntimeException('Live popup connection required');
                $thread=mysqli_thread_id($handle);$driver=new \mysqli_driver();$reportMode=$driver->report_mode;mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);
                $connectionGuard=static function($sql)use($wpdb,$handle,$thread){if($wpdb->dbh!==$handle || mysqli_thread_id($handle)!==$thread)throw new \RuntimeException('Popup connection changed');mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);return$sql;};add_filter('query',$connectionGuard,PHP_INT_MAX);
            }
            $active=self::checked($wpdb->get_var('SELECT @@session.in_transaction'));if($active!=='0' && $active!==0)throw new \RuntimeException('Existing transaction');
            foreach([$wpdb->options,$wpdb->users,$wpdb->usermeta]as$table)if(self::checked($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',$table)))!=='InnoDB')throw new \RuntimeException('Transactional popup storage required');
            $operation=$input['id']===null?'create':'edit';$before=PopupBridge::context($operation);if($before instanceof \WP_Error)throw new PopupDenied($before);
            $initial=$before['ledger'];$key=self::optionName($initial['run']);$actor=$before['authority']['actor'];
            self::checked($wpdb->query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED'));self::checked($wpdb->query('START TRANSACTION'));$started=true;self::active();
            $user=self::checked($wpdb->get_row($wpdb->prepare("SELECT ID FROM {$wpdb->users} WHERE ID=%d FOR UPDATE",$actor),ARRAY_A));if(!is_array($user) || (string)($user['ID']??'')!==(string)$actor)self::deny('FORBIDDEN',403);
            $meta=self::checked($wpdb->get_results($wpdb->prepare("SELECT umeta_id FROM {$wpdb->usermeta} WHERE user_id=%d ORDER BY umeta_id LIMIT 201 FOR UPDATE",$actor),ARRAY_A));if(!is_array($meta) || count($meta)>200)throw new \RuntimeException('Popup account storage unavailable');self::active();
            $ledger=self::readLedger($initial['run'],true);self::active();
            if(array_intersect_key($ledger,array_flip(['run','actor','expiresAt']))!==array_intersect_key($initial,array_flip(['run','actor','expiresAt'])))self::deny('FORBIDDEN',403);
            self::fence($before,$ledger,$operation);self::active();
            $hash=self::hash(['actor'=>$actor,'input'=>$input]);$id=$input['id']??$input['mutationId'];$index=null;
            foreach($ledger['items']as$n=>$item)if($item['id']===$id)$index=$n;
            $receipt=$ledger['receipts'][$input['mutationId']]??null;
            if($receipt!==null){
                if($receipt['actor']!==$actor || $receipt['requestHash']!==$hash || $receipt['recordId']!==$id || $index===null
                    || $receipt['version']!==$ledger['items'][$index]['version'] || $receipt['snapshotHash']!==self::hash($ledger['items'][$index]))self::deny('CONFLICT',409);
                $saved=$ledger['items'][$index];self::fence($before,$ledger,$operation);self::active();self::checked($wpdb->query('ROLLBACK'));$started=false;
            }else{
                if(count($ledger['receipts'])>=100 || $ledger['revision']>=9007199254740991)throw new \RuntimeException('Popup receipt capacity reached');
                if($input['id']===null){if($index!==null)self::deny('CONFLICT',409);if(count($ledger['items'])>=20)self::deny('CAPACITY_REACHED',400);$version=1;}
                else{if($index===null)self::deny('NOT_FOUND',404);if($ledger['items'][$index]['version']!==$input['version'])self::deny('CONFLICT',409);$version=$input['version']+1;}
                $saved=['id'=>$id,'version'=>$version];foreach(['title','message','startsAt','endsAt','buttonLabel','buttonUrl','publication']as$field)$saved[$field]=$input[$field];$saved['updatedAt']=gmdate('Y-m-d\TH:i:s\Z');
                if(!PopupInput::record($saved))throw new \RuntimeException('Popup projection invalid');
                if($index===null)$ledger['items'][]=$saved;else$ledger['items'][$index]=$saved;++$ledger['revision'];
                $ledger['receipts'][$input['mutationId']]=['actor'=>$actor,'requestHash'=>$hash,'snapshotHash'=>self::hash($saved),'recordId'=>$id,'version'=>$version];
                $encoded=self::encode($ledger);if(strlen($encoded)>262144)self::deny('CAPACITY_REACHED',400);
                self::fence($before,$ledger,$operation);self::active();self::clear($key);
                if(self::checked(update_option($key,$encoded,false))!==true)throw new \RuntimeException('Popup option write failed');
                self::active();if(self::readLedger($ledger['run'],true)!==$ledger)throw new \RuntimeException('Popup option readback failed');
                self::fence($before,$ledger,$operation);self::active();$commitAttempted=true;self::checked($wpdb->query('COMMIT'));$started=false;
            }
            // An auth failure or ambiguous COMMIT never compensates a possibly committed record.
            self::clear($key);$latest=self::readLedger($ledger['run']);if($latest!==$ledger)self::deny('CONFLICT',409);self::fence($before,$latest,$operation);return$saved;
        }catch(\Throwable $e){
            if($started && !$commitAttempted){try{self::checked($wpdb->query('ROLLBACK'));}catch(\Throwable $rollback){return PopupBridge::error('SOURCE_UNAVAILABLE',503);}}
            return$e instanceof PopupDenied?$e->error:PopupBridge::error('SOURCE_UNAVAILABLE',503);
        }finally{
            if($key!==null)self::clear($key);if($connectionGuard!==null)remove_filter('query',$connectionGuard,PHP_INT_MAX);if($driver!==null)mysqli_report($reportMode);
        }
    }
}
