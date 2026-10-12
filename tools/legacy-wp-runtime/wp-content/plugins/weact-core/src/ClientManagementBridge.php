<?php
declare(strict_types=1);
namespace Weact;

/** Read-only account/policy snapshots. No role inference and no policy writes. */
final class ClientManagementBridge
{
    private const OPS=['view','create','edit','delete'];
    private const MAX_CLIENTS=1000;
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.','INVALID_REQUEST'=>'요청 형식을 확인해 주세요.',default=>'자료를 불러올 수 없습니다.'},['status'=>$status]);
    }
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        foreach(['admin_post_','admin_post_nopriv_']as$prefix)add_action($prefix.'weact_cms_client_management_session',[self::class,'bootstrap']);
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/next-cms/client-management',['methods'=>'GET','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($request){
                    if($request->get_method()!=='GET')return self::error('INVALID_REQUEST',405);
                    $query=$request->get_query_params();
                    if(!is_array($query) || array_keys($query)!==['mode'] || !is_string($query['mode']))return self::error('INVALID_REQUEST',400);
                    return self::snapshot($query['mode']);
                }]);
        });
        add_filter('rest_post_dispatch',static function($response,$server,$request){
            if($response instanceof \WP_REST_Response && $request->get_route()==='/weact/v1/next-cms/client-management'){
                foreach(['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff']as$key=>$value)$response->header($key,$value);
            }return $response;
        },20,3);
    }
    public static function isBootstrapRequest(): bool
    {
        global $pagenow;
        return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && $pagenow==='admin-post.php'
            && ($_SERVER['REQUEST_METHOD']??'')==='GET' && ($_GET['action']??null)==='weact_cms_client_management_session';
    }
    public static function bootstrap(): void
    {
        nocache_headers();header('Cache-Control: private, no-store');header('Vary: Cookie');header('X-Content-Type-Options: nosniff');
        try {
            $query=$_GET;
            $result=($_SERVER['REQUEST_METHOD']??'')!=='GET'?self::error('INVALID_REQUEST',405):
                (count($query)!==2 || array_diff(array_keys($query),['action','mode']) || !is_string($query['mode']??null)?self::error('INVALID_REQUEST',400):self::session($query['mode']));
        }catch(\Throwable $e){$result=self::error('SOURCE_UNAVAILABLE',503);}
        if($result instanceof \WP_Error)wp_send_json(['code'=>$result->get_error_code()],$result->get_error_data()['status']);
        wp_send_json($result);
    }
    public static function permission($request): true|\WP_Error
    {
        try {
            $query=$request->get_query_params();
            if(!is_array($query) || array_keys($query)!==['mode'] || !is_string($query['mode']))return self::error('INVALID_REQUEST',400);
            $session=self::session($query['mode']);if($session instanceof \WP_Error)return $session;
            $nonce=$request->get_header('x_wp_nonce');
            return is_string($nonce) && wp_verify_nonce($nonce,'wp_rest')?true:self::error('AUTH_REQUIRED',401);
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    private static function fresh(int $id): ?\WP_User
    {
        clean_user_cache($id);wp_cache_delete($id,'user_meta');$user=get_userdata($id);
        return $user instanceof \WP_User && $user->ID===$id?$user:null;
    }
    private static function metadata(int $id,string $key)
    {
        global $wpdb;
        if(isset($wpdb))$wpdb->last_error='';
        $rows=get_user_meta($id,$key,false);
        if(isset($wpdb) && $wpdb->last_error!=='')throw new \RuntimeException('Source read failed');
        if(!is_array($rows) || count($rows)>1 || ($rows!==[] && !array_is_list($rows)))throw new \RuntimeException('Ambiguous policy');
        return $rows[0]??null;
    }
    private static function disabled(int $id): bool
    {
        $value=self::metadata($id,'_weact_client_disabled');
        if(!in_array($value,[null,'','0','1'],true))throw new \RuntimeException('Invalid status');
        return $value==='1';
    }
    private static function plainTree(mixed $value,int $depth,int &$nodes): void
    {
        if($depth>16 || ++$nodes>10000)throw new \RuntimeException('Invalid policy tree');
        if(is_array($value)){
            if(count($value)>1000)throw new \RuntimeException('Policy bound exceeded');
            foreach($value as$key=>$child){if(\ReflectionReference::fromArrayElement($value,$key)!==null || (!is_int($key) && (!is_string($key) || !preg_match('//u',$key))))throw new \RuntimeException('Invalid policy key');self::plainTree($child,$depth+1,$nodes);}return;
        }
        if(!($value===null || is_bool($value) || is_int($value) || (is_float($value) && is_finite($value)) || (is_string($value) && preg_match('//u',$value))))throw new \RuntimeException('Invalid policy leaf');
    }
    private static function policy(int $id): ?array
    {
        $raw=self::metadata($id,'_weact_client_permissions');
        if($raw===null || $raw==='')return null;
        if(!is_array($raw) || ($raw['version']??null)!==1 || !is_array($raw['resources']??[]) || !is_array($raw['accounts']??[])
            || count($raw)>16 || count($raw['resources']??[])>100)throw new \RuntimeException('Invalid policy');
        $nodes=0;self::plainTree($raw,0,$nodes);if(strlen(serialize($raw))>65536)throw new \RuntimeException('Policy byte bound exceeded');
        $resources=$raw['resources']??[];foreach(self::catalog()as$resource){$id=$resource['id'];if(!array_key_exists($id,$resources))continue;$row=$resources[$id];if(!is_array($row))throw new \RuntimeException('Invalid policy row');foreach([...self::OPS,'publish']as$op)if(array_key_exists($op,$row) && !is_bool($row[$op]))throw new \RuntimeException('Invalid policy flag');}
        foreach(['create','delete']as$op)if(array_key_exists($op,$raw['accounts']??[]) && !is_bool($raw['accounts'][$op]))throw new \RuntimeException('Invalid delegation');
        return $raw;
    }
    private static function developer(\WP_User $user): bool
    {
        // This explicit capability is provisioned separately; administrator and
        // manage_options alone do not imply developer authority.
        return !in_array('weact_client',$user->roles,true) && ($user->allcaps['weact_manage_client_policies']??null)===true;
    }
    private static function delegation(?array $policy): array
    {
        return ['create'=>($policy['accounts']['create']??null)===true,'delete'=>($policy['accounts']['delete']??null)===true];
    }
    private static function session(string $mode): array|\WP_Error
    {
        if(!in_array($mode,['permissions','accounts'],true))return self::error('INVALID_REQUEST',400);
        $id=get_current_user_id();if($id>0)self::fresh($id);wp_set_current_user(0);
        $session=CmsLogout::session();if($session instanceof \WP_Error)return $session;
        $user=self::fresh($session['actor']['id']);
        if(!$user || self::disabled($user->ID))return self::error('AUTH_REQUIRED',401);
        if(!user_can($user,'read'))return self::error('FORBIDDEN',403);
        $nodes=0;self::plainTree($user->roles,0,$nodes);self::plainTree($user->allcaps,0,$nodes);if(strlen(serialize([$user->roles,$user->allcaps]))>65536)throw new \RuntimeException('Invalid authority tree');
        $developer=self::developer($user);$delegation=self::delegation(self::policy($user->ID));
        if($mode==='permissions'?!$developer:!($developer || ($user->roles===['weact_client'] && ($delegation['create'] || $delegation['delete']))))return self::error('FORBIDDEN',403);
        self::label($user->display_name);return $session;
    }
    private static function label($value): string
    {
        if(!is_string($value) || strlen($value)>1000 || !preg_match('//u',$value) || preg_match('/[\x00-\x1f\x7f]/u',$value)
            || preg_match_all('/./us',$value)>250)throw new \RuntimeException('Invalid label');
        return $value;
    }
    private static function catalog(): array
    {
        $out=[];
        foreach(['about'=>'위액트 소개','volunteer'=>'함께하기','donate'=>'후원하기','stories.intro'=>'활동 소식 안내']as$id=>$label)$out[]=['id'=>$id,'label'=>$label,'type'=>'page','operations'=>self::operations(null,$id,'page')];
        foreach(CmsCategory::TABS as$tab=>$label){$id='stories.'.$tab;$out[]=['id'=>$id,'label'=>$label,'type'=>'stories','operations'=>self::operations(null,$id,'stories')];}
        foreach(['adopt'=>['개체 관리','animals'],'popups'=>['팝업 관리','management'],'schedules'=>['일정 관리','management']]as$id=>[$label,$type])$out[]=['id'=>$id,'label'=>$label,'type'=>$type,'operations'=>self::operations(null,$id,$type)];
        return $out;
    }
    private static function operations(?array $policy,string $id,string $type): array
    {
        $raw=$policy['resources'][$id]??[];
        if(!is_array($raw))throw new \RuntimeException('Invalid operations');
        $ops=[];
        foreach(self::OPS as$op){
            if(array_key_exists($op,$raw) && !is_bool($raw[$op]))throw new \RuntimeException('Invalid operation');
            $ops[$op]=$type==='page' && in_array($op,['create','delete'],true)?'na':
                (array_key_exists($op,$raw)?($raw[$op]?'allow':'deny'):'unset');
        }return $ops;
    }
    private static function read(string $mode,array $session): array
    {
        global $wpdb;
        $actor=self::fresh($session['actor']['id']);if(!$actor)throw new \RuntimeException('Missing actor');
        $catalog=self::catalog();$clients=[];$ids=[];$managers=0;
        if(isset($wpdb))$wpdb->last_error='';
        $users=get_users(['role__in'=>['weact_client'],'number'=>self::MAX_CLIENTS+1,'orderby'=>'ID','order'=>'ASC','count_total'=>false,'cache_results'=>false]);
        if(isset($wpdb) && $wpdb->last_error!=='')throw new \RuntimeException('Source read failed');
        if(!is_array($users) || count($users)>self::MAX_CLIENTS)throw new \RuntimeException('Bound exceeded');
        foreach($users as$user){
            if(!$user instanceof \WP_User || !is_int($user->ID) || $user->ID<1 || $user->ID>9007199254740991 || isset($ids[$user->ID]))throw new \RuntimeException('Invalid identity');
            $ids[$user->ID]=true;$user=self::fresh($user->ID);if(!$user)throw new \RuntimeException('Changed cohort');
            if($user->roles!==['weact_client'])continue;
            $policy=self::policy($user->ID);$disabled=self::disabled($user->ID);$delegation=self::delegation($policy);
            if(!$disabled && ($delegation['create'] || $delegation['delete']))$managers++;
            $row=['id'=>$user->ID,'label'=>self::label($user->display_name),'disabled'=>$disabled];
            if($mode==='permissions'){
                $row['resources']=array_map(static fn($r)=>['id'=>$r['id'],'operations'=>self::operations($policy,$r['id'],$r['type'])],$catalog);
                $row['accounts']=$delegation;
            }else{$row['delegation']=$delegation;$row['protectedReasons']=[];}
            $clients[]=$row;
        }
        usort($clients,static fn($a,$b)=>$a['id']<=>$b['id']);
        $out=['actor'=>['id'=>$actor->ID,'label'=>self::label($actor->display_name)],'canEdit'=>false];
        if($mode==='permissions')$out['resources']=$catalog;
        else {
            $out['delegation']=self::developer($actor)?['create'=>true,'delete'=>true]:self::delegation(self::policy($actor->ID));
            foreach($clients as&$row){if($row['id']===$actor->ID)$row['protectedReasons'][]='self';if(!$row['disabled'] && $managers===1 && ($row['delegation']['create'] || $row['delegation']['delete']))$row['protectedReasons'][]='last_account_manager';}unset($row);
        }
        $out['clients']=$clients;return $out;
    }
    public static function snapshot(string $mode,array $extra=[]): array|\WP_Error
    {
        if($extra!==[])return self::error('INVALID_REQUEST',400);
        try {
            $session=self::session($mode);if($session instanceof \WP_Error)return $session;
            $cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;$first=self::read($mode,$session);
            $fresh=self::session($mode);if($fresh instanceof \WP_Error)return $fresh;
            if($fresh['actor']!==$session['actor'] || ($_COOKIE[LOGGED_IN_COOKIE]??null)!==$cookie)return self::error('FORBIDDEN',403);
            $second=self::read($mode,$fresh);$last=self::session($mode);if($last instanceof \WP_Error)return $last;
            if($last['actor']!==$session['actor'] || ($_COOKIE[LOGGED_IN_COOKIE]??null)!==$cookie || $second!==$first)return self::error('FORBIDDEN',403);
            $encoded=json_encode($first,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
            if(strlen($encoded)>4*1024*1024)throw new \RuntimeException('Response bound exceeded');
            return ['actor'=>$first['actor'],'version'=>'sha256:'.hash('sha256',$encoded),'canEdit'=>false]+array_diff_key($first,['actor'=>true,'canEdit'=>true]);
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
}
