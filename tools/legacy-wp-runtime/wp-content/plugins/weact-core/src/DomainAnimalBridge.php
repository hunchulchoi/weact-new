<?php
declare(strict_types=1);
namespace Weact;

/** Read-only domain administration; public adoption membership is a separate filter. */
final class DomainAnimalBridge
{
    private const NOTES=['breed'=>'breed_label','size'=>'size_label','birthDate'=>'birth_date','rescueDate'=>'rescue_date','rescueLocation'=>'rescue_location','rescueProject'=>'rescue_project','health'=>'health_text','personality'=>'personality_text','care'=>'care_notes','rescueBackground'=>'rescue_background'];
    private static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,$status===401?'로그인이 필요합니다.':($status===403?'접근 권한이 없습니다.':($status===404?'자료를 찾을 수 없습니다.':'개체 정보를 불러올 수 없습니다.')),['status'=>$status]);}
    private static function headers(): array {return ['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff'];}
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        foreach(['admin_post_','admin_post_nopriv_']as$prefix)add_action($prefix.'weact_animal_session',[self::class,'bootstrap']);
        // Include native nonce/auth/permission failures, before the callback can wrap data.
        add_filter('rest_post_dispatch',static function($response,$server,$request){
            if(preg_match('#^/weact/v1/next-cms/animals(?:/|$)#D',$request->get_route()))foreach(self::headers()as$key=>$value)$response->header($key,$value);
            return$response;
        },10,3);
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/next-cms/animals',['methods'=>'GET','permission_callback'=>[self::class,'permission'],'callback'=>static function($request){return self::response(self::listing($request->get_query_params()));}]);
            register_rest_route('weact/v1','/next-cms/animals/(?P<uuid>[a-f0-9-]{36})/history',['methods'=>'GET','permission_callback'=>[self::class,'permission'],'callback'=>static function($request){$query=$request->get_query_params();if(array_keys($query)!==['version'])return self::response(self::error('INVALID_REQUEST',400));return self::response(self::history($request->get_url_params()['uuid']??'',$query['version']));}]);
            register_rest_route('weact/v1','/next-cms/animals/(?P<uuid>[a-f0-9-]{36})',['methods'=>'GET','permission_callback'=>[self::class,'permission'],'callback'=>static function($request){if($request->get_query_params()!==[])return self::response(self::error('INVALID_REQUEST',400));return self::response(self::detail($request->get_url_params()['uuid']??''));}]);
        });
    }
    private static function response(array|\WP_Error $value): \WP_REST_Response {return $value instanceof \WP_Error?new \WP_REST_Response(['code'=>$value->get_error_code()],$value->get_error_data()['status'],self::headers()):new \WP_REST_Response($value,200,self::headers());}
    public static function isBootstrapRequest(): bool {global $pagenow;return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && $pagenow==='admin-post.php' && ($_SERVER['REQUEST_METHOD']??'')==='GET' && ($_GET['action']??null)==='weact_animal_session';}
    public static function bootstrap(): void
    {
        nocache_headers();foreach(self::headers()as$key=>$value)header($key.': '.$value);
        try{$value=($_SERVER['REQUEST_METHOD']??'')==='GET'?self::session():self::error('INVALID_REQUEST',405);}catch(\Throwable $e){$value=self::error('SOURCE_UNAVAILABLE',503);}
        if($value instanceof \WP_Error)wp_send_json(['code'=>$value->get_error_code()],$value->get_error_data()['status']);wp_send_json($value);
    }
    public static function session(): array|\WP_Error
    {
        $actor=get_current_user_id();if($actor>0){clean_user_cache($actor);wp_cache_delete($actor,'user_meta');}
        $value=CmsLogout::session();if($value instanceof \WP_Error)return$value;
        $id=$value['actor']['id'];clean_user_cache($id);wp_cache_delete($id,'user_meta');wp_set_current_user(0);wp_set_current_user($id);
        $allowed=self::menuPermission('view');if($allowed instanceof \WP_Error)return$allowed;
        return$value;
    }
    /** Personal adoption-menu policy applies to Next and every native manage route. */
    public static function menuPermission(string $operation): true|\WP_Error
    {
        if(!in_array($operation,['view','create','edit','delete'],true))return self::error('FORBIDDEN',403);
        try{
            $id=get_current_user_id();if($id<1)return self::error('AUTH_REQUIRED',401);
            clean_user_cache($id);wp_cache_delete($id,'user_meta');wp_set_current_user(0);wp_set_current_user($id);
            $user=get_userdata($id);if(!$user instanceof \WP_User)return self::error('SOURCE_UNAVAILABLE',503);
            global $wpdb;
            $metadata=static function(string $key)use($id,$wpdb){
                $rows=get_user_meta($id,$key,false);
                if(($wpdb->last_error??'')!=='' || !is_array($rows) || !array_is_list($rows) || count($rows)>1)throw new \RuntimeException('Animal policy unavailable');
                return$rows[0]??null;
            };
            $disabled=$metadata('_weact_client_disabled');
            if(!in_array($disabled,[null,'','0','1'],true))throw new \RuntimeException('Animal account unavailable');
            if($disabled==='1')return self::error('AUTH_REQUIRED',401);
            if(!current_user_can('weact_manage') || !in_array(weact_role(),['operator','admin'],true))return self::error('FORBIDDEN',403);
            $raw=$metadata('_weact_client_permissions');
            if($raw===null || $raw==='')return in_array('weact_client',(array)$user->roles,true)?self::error('FORBIDDEN',403):true;
            if(!is_array($raw) || count($raw)>16 || ($raw['version']??null)!==1 || !is_array($raw['resources']??null) || count($raw['resources'])>100)throw new \RuntimeException('Animal policy unavailable');
            // Inspect the plain tree first: serialize must never execute stored objects.
            $nodes=0;if(!self::policyTree($raw,0,$nodes) || strlen(serialize($raw))>65536)throw new \RuntimeException('Animal policy unavailable');
            foreach($raw['resources']as$key=>$operations){
                if(!is_string($key) || !is_array($operations))throw new \RuntimeException('Animal policy unavailable');
                foreach(['view','create','edit','delete','publish']as$op)if(array_key_exists($op,$operations) && !is_bool($operations[$op]))throw new \RuntimeException('Animal policy unavailable');
            }
            if(array_key_exists('accounts',$raw)){
                if(!is_array($raw['accounts']))throw new \RuntimeException('Animal policy unavailable');
                foreach(['create','delete']as$op)if(array_key_exists($op,$raw['accounts']) && !is_bool($raw['accounts'][$op]))throw new \RuntimeException('Animal policy unavailable');
            }
            $flags=$raw['resources']['adopt']??[];
            return ($flags['view']??null)===true && ($operation==='view' || ($flags[$operation]??null)===true)?true:self::error('FORBIDDEN',403);
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    /** Same bounded plain-policy grammar as the CMS verifier; unknown metadata is not rewritten. */
    private static function policyTree(mixed $value,int $depth,int &$nodes): bool
    {
        if($depth>16 || ++$nodes>10000)return false;
        if(is_array($value)){if(count($value)>1000)return false;foreach($value as$key=>$child){
            if(\ReflectionReference::fromArrayElement($value,$key)!==null || (!is_int($key) && (!is_string($key) || !preg_match('//u',$key))) || !self::policyTree($child,$depth+1,$nodes))return false;
        }return true;}
        return $value===null || is_bool($value) || is_int($value) || (is_float($value) && is_finite($value)) || (is_string($value) && preg_match('//u',$value)===1);
    }
    public static function permission($request): true|\WP_Error {$value=self::session();if($value instanceof \WP_Error)return$value;$nonce=$request->get_header('x_wp_nonce');return is_string($nonce) && wp_verify_nonce($nonce,'wp_rest')?true:self::error('AUTH_REQUIRED',401);}
    private static function authority(array $session): array {$user=get_userdata($session['actor']['id']);if(!$user instanceof \WP_User)throw new \RuntimeException();return ['id'=>$session['actor']['id'],'role'=>weact_role(),'roles'=>$user->roles,'caps'=>$user->allcaps];}
    private static function fence(array $before): true|\WP_Error {$session=self::session();if($session instanceof \WP_Error)return$session;return self::authority($session)===$before?true:self::error('FORBIDDEN',403);}
    private static function uuid(mixed $id): bool {return is_string($id) && (bool)preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$id);}
    private static function text(mixed $value,int $max=65535): string {if(!is_string($value) || strlen($value)>$max || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$value) || !mb_check_encoding($value,'UTF-8'))throw new \RuntimeException();return$value;}
    private static function summary(array $row): array
    {
        if(!self::uuid($row['public_id']??null) || (!is_int($row['version']??null) && (!is_string($row['version']??null) || !preg_match('/^[1-9][0-9]{0,15}$/D',$row['version']))) || (int)$row['version']<1 || (int)$row['version']>9007199254740991)throw new \RuntimeException();
        $name=self::text($row['name']??null,480);if(mb_strlen($name)>120 || trim($name)==='')throw new \RuntimeException();$species=self::text($row['species_code']??null,32);if(!preg_match('/^[a-z][a-z0-9_-]{0,31}$/D',$species))throw new \RuntimeException();
        foreach(Animal::AXES as$key=>$values)if(!in_array($row[$key]??null,$values,true))throw new \RuntimeException();
        $raw=$row['updated_at']??null;if(!is_string($raw) || !preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{6})?$/D',$raw))throw new \RuntimeException();
        $raw=str_contains($raw,'.')?$raw:$raw.'.000000';$date=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u',$raw,new \DateTimeZone('UTC'));if(!$date || $date->format('Y-m-d H:i:s.u')!==$raw)throw new \RuntimeException();
        return ['id'=>$row['public_id'],'version'=>(int)$row['version'],'name'=>$name,'species'=>$species,'protection'=>$row['protection_status'],'adoption'=>$row['adoption_status'],'application'=>$row['application_status'],'publication'=>$row['publication_status'],'isPublic'=>Policy::isPublic($row),'publicTab'=>Policy::publicTab($row),'updatedAt'=>$date->format('Y-m-d\TH:i:s.u\Z'),'canEdit'=>false];
    }
    private static function filters(array $filters): array
    {
        $allowed=['q','offset','public_tab',...array_keys(Animal::AXES)];if(array_diff(array_keys($filters),$allowed))throw new \DomainException();
        $q=$filters['q']??'';if(!is_string($q) || strlen($q)>480 || mb_strlen($q)>120 || !mb_check_encoding($q,'UTF-8') || preg_match('/[\x00-\x1f\x7f]/',$q))throw new \DomainException();
        $offset=$filters['offset']??0;if((!is_int($offset) && (!is_string($offset) || !preg_match('/^(?:0|[1-9][0-9]{0,6})$/D',$offset))) || (int)$offset<0 || (int)$offset>1000000)throw new \DomainException();
        $out=['q'=>$q,'offset'=>(int)$offset];foreach(Animal::AXES as$key=>$values){$value=$filters[$key]??'';if(!is_string($value) || ($value!=='' && !in_array($value,$values,true)))throw new \DomainException();if($value!=='')$out[$key]=$value;}
        $tab=$filters['public_tab']??'';if(!is_string($tab) || !in_array($tab,['','available','preparing','adopted','honorary'],true))throw new \DomainException();if($tab!=='')$out['public_tab']=$tab;return$out;
    }
    public static function listing(array $query): array|\WP_Error
    {
        try{$session=self::session();if($session instanceof \WP_Error)return$session;$before=self::authority($session);try{$filters=self::filters($query);}catch(\DomainException $e){return self::error('INVALID_REQUEST',400);}
            global $wpdb;$page=(new Repository($wpdb))->manageList($before['role'],$filters);$fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            if(!is_array($page['items']??null) || count($page['items'])>24 || !is_int($page['total']??null) || $page['total']<0 || !is_bool($page['has_more']??null))throw new \RuntimeException();
            $items=[];$seen=[];foreach($page['items']as$row){if(!is_array($row) || !Policy::canRead($before['role'],$row))throw new \RuntimeException();$item=self::summary($row);if(isset($seen[$item['id']]))throw new \RuntimeException();$seen[$item['id']]=true;$items[]=$item;}
            if(count($items)!==min(24,max(0,$page['total']-$filters['offset'])) || $page['has_more']!==($filters['offset']+count($items)<$page['total']))throw new \RuntimeException();
            return ['items'=>$items,'total'=>$page['total'],'offset'=>$filters['offset'],'limit'=>24,'hasMore'=>$page['has_more']];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function detail(string $id): array|\WP_Error
    {
        try{$session=self::session();if($session instanceof \WP_Error)return$session;$before=self::authority($session);if(!self::uuid($id))return self::error('INVALID_REQUEST',400);
            global $wpdb;$repo=new Repository($wpdb);$row=$repo->get($id);if(($wpdb->last_error??'')!=='')throw new \RuntimeException();
            $fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            if(!$row || !Policy::canRead($before['role'],$row))return self::error('NOT_FOUND',404);$out=self::summary($row);if($out['id']!==$id || !in_array($row['sex']??null,['male','female','unknown'],true))throw new \RuntimeException();
            $notes=[];foreach(self::NOTES as$key=>$column){$value=$row[$column]??null;$notes[$key]=$value===null?null:self::text($value);}
            $out['canEdit']=class_exists(DomainAnimalMutation::class) && DomainAnimalMutation::editable($row);
            $stateRights=class_exists(DomainAnimalStateMutation::class)?DomainAnimalStateMutation::editable($row):['adoption'=>false,'application'=>false];
            if($stateRights!==['adoption'=>false,'application'=>false])$out['canChangeState']=$stateRights;
            $current=$repo->get($id);if(($wpdb->last_error??'')!=='')throw new \RuntimeException();
            $fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            if(!$current || !Policy::canRead($before['role'],$current))return self::error('NOT_FOUND',404);
            if($current!==$row)return self::error('CONFLICT',409);
            if(class_exists(DomainAnimalStateMutation::class)&&DomainAnimalStateMutation::editable($current)!==$stateRights)return self::error('FORBIDDEN',403);
            $fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            return$out+['sex'=>$row['sex'],'notes'=>$notes];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    /** Version-bound state history; internal event IDs and actor references remain native. */
    public static function history(string $id,mixed $version): array|\WP_Error
    {
        try{
            $session=self::session();if($session instanceof \WP_Error)return$session;$before=self::authority($session);
            if(!self::uuid($id) || (!is_int($version) && (!is_string($version) || !preg_match('/^[1-9][0-9]{0,15}$/D',$version))) || (int)$version<1 || (int)$version>9007199254740991)return self::error('INVALID_REQUEST',400);
            global $wpdb;$repo=new Repository($wpdb);$row=$repo->get($id);if(!empty($wpdb->last_error))throw new \RuntimeException();
            $fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            if(!$row || !Policy::canRead($before['role'],$row))return self::error('NOT_FOUND',404);
            $owner=self::summary($row);if($owner['id']!==$id)throw new \RuntimeException();if($owner['version']!==(int)$version)return self::error('CONFLICT',409);
            $events=$repo->stateHistory($row,$before['role']);$fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            // The owner can change while history is read. Bind the result to the open detail.
            $current=$repo->get($id);if(!empty($wpdb->last_error))throw new \RuntimeException();
            $fence=self::fence($before);if($fence instanceof \WP_Error)return$fence;
            if(!$current || !Policy::canRead($before['role'],$current))return self::error('NOT_FOUND',404);
            $now=self::summary($current);if($now['id']!==$id)throw new \RuntimeException();if($now['version']!==$owner['version'])return self::error('CONFLICT',409);
            if(count($events)>50)throw new \RuntimeException();$items=[];$previous=null;
            foreach($events as$event){
                if(!is_array($event))throw new \RuntimeException();$axis=$event['axis']??null;$values=is_string($axis)?(Animal::AXES[$axis.'_status']??null):null;
                if(!$values || !in_array($event['old_value']??null,$values,true) || !in_array($event['new_value']??null,$values,true) || $event['old_value']===$event['new_value'])throw new \RuntimeException();
                $reason=self::text($event['reason']??null,2000);if(mb_strlen($reason)>500 || trim($reason)==='')throw new \RuntimeException();
                $raw=$event['occurred_at']??null;if(!is_string($raw) || !preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}$/D',$raw))throw new \RuntimeException();
                $date=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u',$raw,new \DateTimeZone('UTC'));if(!$date || $date->format('Y-m-d H:i:s.u')!==$raw || ($previous!==null && strcmp($raw,$previous)>0))throw new \RuntimeException();$previous=$raw;
                $items[]=['axis'=>$axis,'from'=>$event['old_value'],'to'=>$event['new_value'],'reason'=>$reason,'occurredAt'=>$date->format('Y-m-d\TH:i:s.u\Z')];
            }
            return ['id'=>$id,'version'=>$owner['version'],'items'=>$items];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }

}
