<?php
declare(strict_types=1);
namespace Weact;

/** Temporary read adapter. Native WP remains the only account and content authority. */
final class CmsBridge
{
    private const STATUSES=['publish','draft','private','pending','future','trash'];
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        foreach(['admin_post_','admin_post_nopriv_']as$prefix)add_action($prefix.'weact_cms_session',[self::class,'bootstrap']);
        add_filter('rest_post_dispatch',static function($response,$server,$request){
            if($response instanceof \WP_REST_Response && in_array($request->get_route(),['/weact/v1/next-cms/media','/weact/v1/next-cms/media-library','/weact/v1/next-cms/media-upload'],true)){
                foreach(['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff']as$key=>$value)$response->header($key,$value);
            }
            return $response;
        },20,3);
        add_action('rest_api_init',static function(){
            foreach(['workspace','items','detail','revisions','revision']as$name)register_rest_route('weact/v1','/next-cms/'.$name,[
                'methods'=>'GET','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r)use($name){
                    try { return $name==='workspace'?self::workspace():self::$name($r->get_query_params()); }
                    catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
                }]);
            register_rest_route('weact/v1','/next-cms/media-library',['methods'=>'GET','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r){try {return (new CmsMedia())->libraryForBridge($r->get_query_params());}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}]);
            register_rest_route('weact/v1','/next-cms/media',['methods'=>'GET','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r){try {return (new CmsMedia())->readForBridge($r->get_query_params());}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}]);
            register_rest_route('weact/v1','/next-cms/media-upload',['methods'=>'POST','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r){try {return (new CmsUpload())->create($r->get_query_params(),(string)$r->get_header('content_type'),$r->get_body());}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}]);
            register_rest_route('weact/v1','/next-cms/save',['methods'=>'POST','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r){try {$input=$r->get_json_params();return is_array($input)?CmsMutation::save($input):self::error('INVALID_REQUEST',400);}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}]);
            register_rest_route('weact/v1','/next-cms/create',['methods'=>'POST','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r){try {$input=$r->get_json_params();return is_array($input)?CmsCreate::create($input):self::error('INVALID_REQUEST',400);}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}]);
            register_rest_route('weact/v1','/next-cms/restore',['methods'=>'POST','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r){try {$input=$r->get_json_params();return is_array($input)?CmsMutation::restore($input):self::error('INVALID_REQUEST',400);}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}]);
            register_rest_route('weact/v1','/next-cms/visibility',['methods'=>'POST','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r){try {$input=$r->get_json_params();return is_array($input)?CmsVisibility::change($input):self::error('INVALID_REQUEST',400);}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}]);
            foreach(['trash','untrash']as$action)register_rest_route('weact/v1','/next-cms/'.$action,['methods'=>'POST','permission_callback'=>[self::class,'permission'],
                'callback'=>static function($r)use($action){try {$input=$r->get_json_params();return is_array($input)?CmsTrash::$action($input):self::error('INVALID_REQUEST',400);}catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}}]);
        });
    }
    public static function isBootstrapRequest(): bool
    {
        global $pagenow;
        return getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1' && $pagenow==='admin-post.php'
            && ($_SERVER['REQUEST_METHOD']??'')==='GET' && ($_GET['action']??null)==='weact_cms_session';
    }
    public static function loginReturn($requested): ?string
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1' || !is_string($requested))return null;
        $allowed=['https://weact-new.devfor.link/admin'];
        if(wp_get_environment_type()==='staging')foreach(['localhost','127.0.0.1']as$host){
            if(home_url('/')==='http://'.$host.':18080/')foreach([18081,18082]as$port)$allowed[]='http://'.$host.':'.$port.'/admin';
        }
        return in_array($requested,$allowed,true)?$requested:null;
    }
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.',
            'NOT_FOUND'=>'자료를 찾을 수 없습니다.','INVALID_REQUEST'=>'요청 형식을 확인해 주세요.',default=>'자료를 불러올 수 없습니다.'},['status'=>$status]);
    }
    /** Explicit logged-in cookie: no application password, claimed actor, or POST expiry grace. */
    public static function session()
    {
        if(class_exists(CmsVisibility::class) && CmsVisibility::workerActive())return CmsVisibility::workerSession();
        $cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
        if(!is_string($cookie) || strlen($cookie)>4096)return self::error('AUTH_REQUIRED',401);
        $id=wp_validate_auth_cookie($cookie,'logged_in');
        if(!$id)return self::error('AUTH_REQUIRED',401);
        $parts=wp_parse_auth_cookie($cookie,'logged_in');$expiry=$parts['expiration']??null;
        if(!is_string($expiry) || !ctype_digit($expiry) || (int)$expiry<=time())return self::error('AUTH_REQUIRED',401);
        $user=get_userdata($id);
        if(!$user instanceof \WP_User)return self::error('AUTH_REQUIRED',401);
        $personal=self::personalAuthority($id);if($personal instanceof \WP_Error)return $personal;
        if($personal['disabled'])return self::error('AUTH_REQUIRED',401);
        if(!user_can($user,'read'))return self::error('FORBIDDEN',403);
        wp_set_current_user($id);
        $hasView=false;foreach(array_keys(self::catalog())as$resource)if(self::allowed($resource)){$hasView=true;break;}
        if(!$hasView)return self::error('FORBIDDEN',403);
        $result=['actor'=>['id'=>(int)$id,'label'=>$user->display_name], 'restNonce'=>wp_create_nonce('wp_rest'),'expiresAt'=>(int)$expiry*1000];
        if(class_exists(CmsDraftPilot::class)){$pilot=CmsDraftPilot::sessionProof();if($pilot instanceof \WP_Error)return $pilot;if($pilot!==null)$result['draftPilot']=$pilot;}
        return $result;
    }
    /** Discard policy and token caches after a potentially slow private object read. */
    public static function refreshSession()
    {
        $actor=get_current_user_id();
        if($actor>0){clean_user_cache($actor);wp_cache_delete($actor,'user_meta');}
        wp_set_current_user(0);
        return self::session();
    }
    public static function bootstrap(): void
    {
        nocache_headers();header('Cache-Control: private, no-store');header('Vary: Cookie');header('X-Content-Type-Options: nosniff');
        // A narrow GET bootstrap does not disable WordPress REST's nonce checks.
        $result=($_SERVER['REQUEST_METHOD']??'')==='GET'?self::session():self::error('INVALID_REQUEST',405);
        if($result instanceof \WP_Error)wp_send_json(['code'=>$result->get_error_code()],$result->get_error_data()['status']);
        wp_send_json($result);
    }
    public static function permission($r)
    {
        if(class_exists(CmsVisibility::class) && CmsVisibility::workerActive())return self::error('AUTH_REQUIRED',401);
        $result=self::session();if($result instanceof \WP_Error)return$result;
        $nonce=$r->get_header('x_wp_nonce');
        return is_string($nonce) && wp_verify_nonce($nonce,'wp_rest')?true:self::error('AUTH_REQUIRED',401);
    }
    private static function catalog(): array
    {
        $out=[];
        foreach(['about'=>'위액트 소개','volunteer'=>'함께하기','donate'=>'후원하기','stories.intro'=>'활동 소식 안내']as$id=>$label){
            $key=$id==='stories.intro'?'stories':$id;
            $out[$id]=['id'=>$id,'label'=>$label,'group'=>'안내 페이지','type'=>'page','placement'=>$label.' 안내 페이지','publicUrl'=>home_url('/').'?view='.$key];
        }
        foreach(CmsCategory::TABS as$tab=>$label){$id='stories.'.$tab;
            $out[$id]=['id'=>$id,'label'=>$label,'group'=>'소식과 활동','type'=>'stories','placement'=>'활동 소식 · '.$label,'publicUrl'=>home_url('/').'?view=stories&tab='.$tab];}
        return$out;
    }
    private static function allowed(string $resource,string $operation='view'): bool
    {
        if(!isset(self::catalog()[$resource]))return false;
        return self::policyAllows($resource,$operation);
    }
    /** Native false-row shape is essential: a first allow row is not authority
     * when duplicate metadata or a source error makes its meaning ambiguous. */
    private static function personalAuthority(int $id): array|\WP_Error
    {
        try{
            global $wpdb;$values=[];
            foreach(['_weact_client_permissions','_weact_client_disabled']as$key){
                if(isset($wpdb))$wpdb->last_error='';$rows=get_user_meta($id,$key,false);
                if((isset($wpdb) && $wpdb->last_error!=='') || !is_array($rows) || !array_is_list($rows) || count($rows)>1)return self::error('SOURCE_UNAVAILABLE',503);
                $values[$key]=$rows[0]??null;
            }
            $disabled=$values['_weact_client_disabled'];if(!in_array($disabled,[null,'','0','1'],true))return self::error('SOURCE_UNAVAILABLE',503);
            $raw=$values['_weact_client_permissions'];
            if($raw!==null && $raw!==''){
                if(!is_array($raw) || count($raw)>16 || ($raw['version']??null)!==1 || !is_array($raw['resources']??null) || count($raw['resources'])>100)return self::error('SOURCE_UNAVAILABLE',503);
                $nodes=0;if(!self::policyTree($raw,0,$nodes) || strlen(serialize($raw))>65536)return self::error('SOURCE_UNAVAILABLE',503);
                foreach($raw['resources']as$key=>$operations){
                    if(!is_string($key) || !is_array($operations))return self::error('SOURCE_UNAVAILABLE',503);
                    foreach(['view','create','edit','delete','publish']as$op)if(array_key_exists($op,$operations) && !is_bool($operations[$op]))return self::error('SOURCE_UNAVAILABLE',503);
                }
                if(array_key_exists('accounts',$raw)){
                    if(!is_array($raw['accounts']))return self::error('SOURCE_UNAVAILABLE',503);
                    foreach(['create','delete']as$op)if(array_key_exists($op,$raw['accounts']) && !is_bool($raw['accounts'][$op]))return self::error('SOURCE_UNAVAILABLE',503);
                }
            }
            return ['policy'=>$raw,'disabled'=>$disabled==='1'];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    private static function policyTree(mixed $value,int $depth,int &$nodes): bool
    {
        if($depth>16 || ++$nodes>10000)return false;
        if(is_array($value)){if(count($value)>1000)return false;foreach($value as$key=>$child){
            if(\ReflectionReference::fromArrayElement($value,$key)!==null || (!is_int($key) && (!is_string($key) || !preg_match('//u',$key))) || !self::policyTree($child,$depth+1,$nodes))return false;
        }return true;}
        return $value===null || is_bool($value) || is_int($value) || (is_float($value) && is_finite($value)) || (is_string($value) && preg_match('//u',$value)===1);
    }
    /** Shared policy predicate. Management menus never enter the content catalog. */
    private static function policyAllows(string $resource,string $operation): bool
    {
        try {
        if(!in_array($operation,['view','create','edit','delete','publish'],true))return false;
        if($operation==='view' && class_exists(CmsDemoScope::class) && !CmsDemoScope::allowsResource($resource))return false;
        $user=get_userdata(get_current_user_id());if(!$user instanceof \WP_User)return false;
        $personal=self::personalAuthority($user->ID);if($personal instanceof \WP_Error || $personal['disabled'])return false;$raw=$personal['policy'];
        if(in_array('weact_client',(array)$user->roles,true) || ($raw!==null && $raw!==''))
            return is_array($raw) && is_array($raw['resources'][$resource]??null) && ($raw['resources'][$resource]['view']??null)===true
                && ($operation==='view' || ($raw['resources'][$resource][$operation]??null)===true);
        return user_can($user,'edit_weact_contents');
        }catch(\Throwable $e){return false;}
    }
    public static function managementSession(string $resource): array|\WP_Error
    {
        if(!in_array($resource,['popups','schedules'],true))return self::error('FORBIDDEN',403);
        $actor=get_current_user_id();if($actor>0){clean_user_cache($actor);wp_cache_delete($actor,'user_meta');}wp_set_current_user(0);
        $session=CmsLogout::session();if($session instanceof \WP_Error)return$session;
        $actor=$session['actor']['id'];clean_user_cache($actor);wp_cache_delete($actor,'user_meta');wp_set_current_user(0);wp_set_current_user($actor);
        $user=get_userdata($actor);if(!$user instanceof \WP_User)return self::error('AUTH_REQUIRED',401);
        $personal=self::personalAuthority($actor);if($personal instanceof \WP_Error)return $personal;
        if($personal['disabled'])return self::error('AUTH_REQUIRED',401);
        if(!user_can($user,'read') || !self::policyAllows($resource,'view'))return self::error('FORBIDDEN',403);return$session;
    }
    public static function managementPermission(string $resource,string $operation='view'): true|\WP_Error
    {
        if(!in_array($resource,['popups','schedules'],true) || !in_array($operation,['view','create','edit','stop'],true))return self::error('FORBIDDEN',403);
        $session=self::managementSession($resource);if($session instanceof \WP_Error)return$session;
        return self::policyAllows($resource,$operation==='stop'?'edit':$operation)?true:self::error('FORBIDDEN',403);
    }
    public static function creationPermission(string $resource): true|\WP_Error
    {
        $session=self::session();if($session instanceof \WP_Error)return$session;
        return isset(self::catalog()[$resource]) && self::catalog()[$resource]['type']==='stories'
            && self::allowed($resource,'create') && self::allowed($resource,'edit') ? true:self::error('FORBIDDEN',403);
    }
    public static function publicationPermission(\WP_Post $post,string $action): true|\WP_Error
    {
        $resource=self::resource($post);
        if($post->post_type!=='weact_story' || !$resource || !in_array($action,['publish','unpublish','editPublished'],true))return self::error('FORBIDDEN',403);
        $owner=self::postFor($resource,$post->ID,'edit');if($owner instanceof \WP_Error)return$owner;
        if($action==='editPublished')return true;
        $user=get_userdata(get_current_user_id());if(!$user instanceof \WP_User)return self::error('AUTH_REQUIRED',401);
        $personal=self::personalAuthority($user->ID);if($personal instanceof \WP_Error)return $personal;if($personal['disabled'])return self::error('AUTH_REQUIRED',401);$policy=$personal['policy'];
        $allowed=in_array('weact_client',(array)$user->roles,true) || ($policy!==null && $policy!=='') ? self::allowed($resource,'publish'):user_can($user,'publish_weact_contents');
        return $allowed?true:self::error('FORBIDDEN',403);
    }
    public static function visibilityPermission(\WP_Post $post,string $action): true|\WP_Error
    {
        $resource=self::resource($post);
        if($post->post_type!=='weact_story' || !$resource || !in_array($action,['private','draft','schedule','cancelSchedule','editPrivate','editScheduled','runSchedule'],true))return self::error('FORBIDDEN',403);
        $owner=self::postFor($resource,$post->ID,'edit');if($owner instanceof \WP_Error)return $owner;
        if(in_array($action,['editPrivate','editScheduled'],true))return true;
        $user=get_userdata(get_current_user_id());if(!$user instanceof \WP_User)return self::error('AUTH_REQUIRED',401);
        $personal=self::personalAuthority($user->ID);if($personal instanceof \WP_Error)return $personal;if($personal['disabled'])return self::error('AUTH_REQUIRED',401);$policy=$personal['policy'];
        return (in_array('weact_client',(array)$user->roles,true) || ($policy!==null && $policy!=='') ? self::allowed($resource,'publish'):user_can($user,'publish_weact_contents'))?true:self::error('FORBIDDEN',403);
    }
    public static function deletionPermission(\WP_Post $post): true|\WP_Error
    {
        $resource=self::resource($post);if($post->post_type!=='weact_story' || !$resource)return self::error('FORBIDDEN',403);
        $owner=self::postFor($resource,$post->ID,'delete');return $owner instanceof \WP_Error?$owner:true;
    }
    private static function ops(?\WP_Post $post=null,?string $resource=null): array
    {
        $trash=$post && class_exists(CmsTrash::class)?CmsTrash::flags($post):['trash'=>false,'untrash'=>false];
        return ['view'=>true,'create'=>!$post && $resource!==null && class_exists(CmsCreate::class) && CmsCreate::canCreate($resource),
            'edit'=>$post && class_exists(CmsMutation::class) && CmsMutation::editable($post) && CmsMutation::supported($post->post_content,$post) && self::allowed((string)self::resource($post),'edit'),
            'delete'=>$trash['trash'] || $trash['untrash']];
    }
    /** Internal authority snapshot only; never included in a browser response. */
    private static function readAuthority(): array
    {
        $id=get_current_user_id();$user=get_userdata($id);$personal=self::personalAuthority($id);
        return ['actor'=>$id,'roles'=>$user instanceof \WP_User?(array)$user->roles:[],
            'caps'=>$user instanceof \WP_User?(array)($user->allcaps??[]):[],
            'policy'=>$personal instanceof \WP_Error?$personal:$personal['policy'],
            'disabled'=>$personal instanceof \WP_Error?$personal:$personal['disabled'],
            'draftPilot'=>class_exists(CmsDraftPilot::class)&&CmsDraftPilot::configured()?CmsDraftPilot::authority():null,
            'demoScope'=>class_exists(CmsDemoScope::class)?CmsDemoScope::authority():null,
            'contentWriteScope'=>class_exists(CmsMutation::class)&&CmsMutation::ordinaryEnabled()?'cms':null];
    }
    private static function workspaceResources(): array
    {
        $resources=[];foreach(self::catalog()as$id=>$row)if(self::allowed($id))$resources[]=$row+['operations'=>self::ops(null,$id)];
        return $resources;
    }
    public static function workspace()
    {
        $session=self::session();if($session instanceof \WP_Error)return$session;
        $authority=self::readAuthority();$resources=self::workspaceResources();
        $session=self::refreshSession();if($session instanceof \WP_Error)return $session;
        $freshResources=self::workspaceResources();
        // Creating resource descriptors can consult native grants. Close the
        // session again after that read, and fail closed on a changed menu/ops.
        $session=self::refreshSession();if($session instanceof \WP_Error)return $session;
        if(self::readAuthority()!==$authority || $freshResources!==$resources)return self::error('FORBIDDEN',403);
        return ['actor'=>$session['actor'],'resources'=>$resources,'writesEnabled'=>(class_exists(CmsMutation::class) && CmsMutation::enabled()) || isset($session['draftPilot'])]
            + (class_exists(CmsMutation::class) && CmsMutation::ordinaryEnabled()?['contentWriteScope'=>'cms']:[]);
    }
    private static function resource(\WP_Post $p): ?string
    {
        if($p->post_type==='weact_story')return 'stories.'.CmsCategory::category($p);
        if($p->post_type==='weact_page'){
            $id=$p->post_name==='stories'?'stories.intro':$p->post_name;
            return isset(self::catalog()[$id]) && self::catalog()[$id]['type']==='page'?$id:null;
        }return null;
    }
    private static function readable(\WP_Post $p,string $resource): bool
    {
        return in_array($p->post_status,self::STATUSES,true) && self::resource($p)===$resource && self::allowed($resource)
            && (!class_exists(CmsDemoScope::class) || CmsDemoScope::allowsPost($p,$resource))
            && (in_array('weact_client',(array)get_userdata(get_current_user_id())->roles,true)
                || user_can(get_userdata(get_current_user_id()),'read_post',$p->ID));
    }
    private static function iso($date): ?string
    {
        if(!is_string($date) || !preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}:[0-9]{2}(?:Z)?$/D',$date))return null;
        $date=str_replace('T',' ',rtrim($date,'Z'));$parsed=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$date,new \DateTimeZone('UTC'));
        return $parsed && $parsed->format('Y-m-d H:i:s')===$date?$parsed->format('Y-m-d\TH:i:s\Z'):null;
    }
    private static function summary(\WP_Post $p): array
    {
        $meta=[];foreach(['_weact_public_id','_weact_board_tab','_weact_content_kind','_weact_source_url','_weact_cms_import_source_url','_weact_source_published_at','_weact_cms_imported']as$key)$meta[$key]=get_post_meta($p->ID,$key,true);
        $uuid=$meta['_weact_public_id'];if(!is_string($uuid) || !preg_match('/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/D',$uuid))$uuid=null;
        $imported=(bool)$meta['_weact_cms_imported'];$published=self::iso($imported?$meta['_weact_source_published_at']:$p->post_date_gmt);
        $isPublic=$p->post_status==='publish' && $p->post_password==='' && self::iso($p->post_date_gmt)!==null && $p->post_date_gmt<=gmdate('Y-m-d H:i:s');
        $resource=self::resource($p);$author=get_userdata((int)$p->post_author);
        $public=$p->post_type==='weact_story'?($uuid?home_url('/').'?content='.$uuid:null):self::catalog()[$resource]['publicUrl'];
        return ['id'=>'wp:'.$p->ID,'source'=>'wordpress','sourceId'=>$p->ID,'publicId'=>$uuid,'resource'=>$resource,'title'=>wp_strip_all_tags($p->post_title),
            'status'=>$p->post_status,'category'=>$p->post_type==='weact_story'?CmsCategory::category($p):null,'author'=>$author instanceof \WP_User?$author->display_name:null,
            'createdAt'=>self::iso($p->post_date_gmt),'modifiedAt'=>self::iso($p->post_modified_gmt),'publishedAt'=>$published,'publicUrl'=>$isPublic?$public:null,
            'version'=>self::version($p),'operations'=>self::ops($p)];
    }
    public static function version(\WP_Post $p): string
    {
        $meta=[];foreach(['_weact_public_id','_weact_board_tab','_weact_content_kind','_weact_source_url','_weact_cms_import_source_url','_weact_source_published_at','_weact_cms_imported','_weact_next_cms_version','_thumbnail_id','_weact_next_cms_trash_state','_weact_next_cms_schedule']as$key)$meta[$key]=get_post_meta($p->ID,$key,true);
        return 'sha256:'.hash('sha256',serialize([$p->ID,$p->post_type,$p->post_name,$p->post_title,$p->post_content,$p->post_excerpt,$p->post_status,$p->post_password,$p->post_author,$p->post_date,$p->post_date_gmt,$p->post_modified_gmt,$meta]));
    }
    public static function postFor(string $resource,int $id,string $operation='view'): \WP_Post|\WP_Error
    {
        if(class_exists(CmsVisibility::class) && !CmsVisibility::workerOwns($resource,$id))return self::error('FORBIDDEN',403);
        $session=self::session();if($session instanceof \WP_Error)return$session;
        if(!in_array($operation,['view','edit','delete'],true) || !self::allowed($resource,$operation)
            || ($operation==='delete' && !self::allowed($resource,'edit')))return self::error('FORBIDDEN',403);
        $post=get_post($id);if(!$post instanceof \WP_Post || !self::readable($post,$resource))return self::error('NOT_FOUND',404);
        if(in_array($operation,['edit','delete'],true) && !in_array('weact_client',(array)get_userdata(get_current_user_id())->roles,true)
            && (!current_user_can('edit_post',$id) || ($operation==='delete' && !current_user_can('delete_post',$id))))return self::error('FORBIDDEN',403);
        return$post;
    }
    public static function items(array $query)
    {
        $session=self::session();if($session instanceof \WP_Error)return$session;
        if(array_diff(array_keys($query),['resource','page','perPage','q','status','sort']))return self::error('INVALID_REQUEST',400);
        $resource=$query['resource']??null;
        if(!is_string($resource) || !self::allowed($resource))return self::error('FORBIDDEN',403);
        $authority=self::readAuthority();
        $page=filter_var($query['page']??1,FILTER_VALIDATE_INT);$perPage=filter_var($query['perPage']??20,FILTER_VALIDATE_INT);
        $q=$query['q']??'';$status=$query['status']??'all';$sort=$query['sort']??'modified_desc';
        if($page===false || $page<1 || $page>100000 || $perPage===false || $perPage<1 || $perPage>50 || !is_string($q) || strlen($q)>400
            || !is_string($status) || !in_array($status,['all',...self::STATUSES],true) || !is_string($sort) || !in_array($sort,['modified_desc','modified_asc','published_desc','title_asc','title_desc'],true))return self::error('INVALID_REQUEST',400);
        // Filter every object before total/pagination; unauthorized counts and drafts never leak.
        $posts=get_posts(['post_type'=>self::catalog()[$resource]['type']==='page'?'weact_page':'weact_story','post_status'=>self::STATUSES,'numberposts'=>5001,'suppress_filters'=>false]);
        if(count($posts)>5000)throw new \RuntimeException('Inventory capacity exceeded');
        $rows=[];foreach($posts as$p)if($p instanceof \WP_Post && self::readable($p,$resource) && ($status==='all' || $p->post_status===$status)
            && ($q==='' || stripos(wp_strip_all_tags($p->post_title),$q)!==false))$rows[]=self::summary($p);
        usort($rows,static function($a,$b)use($sort){
            if(str_starts_with($sort,'title_'))$cmp=strcmp($a['title'],$b['title'])*($sort==='title_desc'?-1:1);
            else { $key=$sort==='published_desc'?'publishedAt':'modifiedAt';$cmp=strcmp($b[$key]??'',$a[$key]??'')*($sort==='modified_asc'?-1:1); }
            if($cmp===0 && $sort==='published_desc'){
                $identity=static function($r){$url=get_post_meta($r['sourceId'],'_weact_cms_import_source_url',true)?:get_post_meta($r['sourceId'],'_weact_source_url',true);return is_string($url)?CmsCategory::sourceIdentity($url):null;};
                $x=$identity($a);$y=$identity($b);$cmp=($y['board']??0)<=>($x['board']??0);if($cmp===0)$cmp=($y['idx']??0)<=>($x['idx']??0);
            }
            return$cmp?:($b['sourceId']<=>$a['sourceId']);
        });
        // The inventory and sort can read many private rows. Do not return its
        // titles, old operation flags or totals after online authority changed.
        $session=self::refreshSession();if($session instanceof \WP_Error)return $session;
        if(!self::allowed($resource) || self::readAuthority()!==$authority)return self::error('FORBIDDEN',403);
        $total=count($rows);$offset=($page-1)*$perPage;
        return ['items'=>array_slice($rows,$offset,$perPage),'total'=>$total,'page'=>$page,'perPage'=>$perPage,'hasMore'=>$offset+$perPage<$total];
    }
    public static function revisions(array $query): array|\WP_Error
    {
        if(array_diff(array_keys($query),['resource','id']))return self::error('INVALID_REQUEST',400);
        $resource=$query['resource']??null;$id=filter_var($query['id']??null,FILTER_VALIDATE_INT);
        if(!is_string($resource) || $id===false || $id<1)return self::error('INVALID_REQUEST',400);
        $scoped=class_exists(CmsDemoScope::class);$authority=$scoped?self::readAuthority():null;
        $post=self::postFor($resource,$id);if($post instanceof \WP_Error)return$post;
        $grant=class_exists(CmsRevision::class)?CmsRevision::authorize($post):null;$controlled=is_array($grant);$version=self::version($post);
        $rows=[];foreach(wp_get_post_revisions($id,['numberposts'=>20])as$revision){
            $rows[]=['id'=>(int)$revision->ID,'parentId'=>$id,'title'=>wp_strip_all_tags($revision->post_title),
                'modifiedAt'=>self::iso($revision->post_modified_gmt)]+($controlled?CmsRevision::summary($post,$revision):[]);
        }
        // Metadata-only history still contains private titles. Close its online
        // session and resource-view gate after the potentially slow revision read.
        $session=self::refreshSession();if($session instanceof \WP_Error)return $session;clean_post_cache($id);wp_cache_delete($id,'post_meta');
        $fresh=self::postFor($resource,$id,$controlled?'edit':'view');if($fresh instanceof \WP_Error)return $fresh;
        if($scoped && self::readAuthority()!==$authority)return self::error('FORBIDDEN',403);
        if($controlled){
            $current=CmsRevision::authorize($fresh);if($current instanceof \WP_Error)return $current;
            if($current!==$grant || self::version($fresh)!==$version)return new \WP_Error('CONFLICT','다른 곳에서 수정된 글입니다.',['status'=>409]);
        }
        return ['contentId'=>'wp:'.$id,'items'=>$rows]+($controlled?['version'=>$version,'canRestore'=>true]:[]);
    }
    public static function revision(array $query): array|\WP_Error {return CmsRevision::detail($query);}
    public static function detail(array $query)
    {
        $session=self::session();if($session instanceof \WP_Error)return$session;
        if(array_diff(array_keys($query),['resource','id','format']))return self::error('INVALID_REQUEST',400);
        $canonical=array_key_exists('format',$query);
        if($canonical && $query['format']!=='canonical')return self::error('INVALID_REQUEST',400);
        $resource=$query['resource']??null;$id=filter_var($query['id']??null,FILTER_VALIDATE_INT);
        if(!is_string($resource) || !self::allowed($resource))return self::error('FORBIDDEN',403);
        if($id===false || $id<1)return self::error('INVALID_REQUEST',400);
        $scoped=class_exists(CmsDemoScope::class);$authority=($scoped || $canonical)?self::readAuthority():null;
        $p=get_post($id);if(!$p instanceof \WP_Post || !self::readable($p,$resource))return self::error('NOT_FOUND',404);
        if($canonical && $p->ID!==$id)return self::error('NOT_FOUND',404);
        $featured=null;
        if($p->post_status!=='trash' && class_exists(CmsMedia::class)){
            $media=new CmsMedia();$version=self::version($p);
            $featured=$media->featuredForBridge($p,$resource);
            $session=self::refreshSession();if($session instanceof \WP_Error)return $session;
            clean_post_cache($id);wp_cache_delete($id,'post_meta');
            $p=self::postFor($resource,$id);if($p instanceof \WP_Error)return $p;
            if(self::version($p)!==$version || $media->featuredForBridge($p,$resource)!==$featured)return self::error('NOT_FOUND',404);
            // Close the actor/owner gate again after the second metadata scan.
            $session=self::refreshSession();if($session instanceof \WP_Error)return $session;
            clean_post_cache($id);wp_cache_delete($id,'post_meta');
            $p=self::postFor($resource,$id);if($p instanceof \WP_Error)return $p;
            if(self::version($p)!==$version)return self::error('NOT_FOUND',404);
        }
        // Rebind public saved image references to their actual CPT owner without rewriting canonical bytes.
        $canonicalVersion=$canonical?self::version($p):null;
        $canonicalBody=$canonical?$p->post_content:null;
        $html=$p->post_content;
        if($p->post_status==='trash')$html='';
        // Editable bridge documents retain native block bytes; public responsive markup is display-only.
        if(!$canonical && class_exists(CmsMedia::class) && Cms::isPublicPost($p) && !(class_exists(CmsMutation::class) && CmsMutation::editable($p)))$html=CmsMedia::renderBody($html,$p->ID,false);
        $lifecycle=class_exists(CmsLifecycle::class)?CmsLifecycle::flags($p):['publish'=>false,'unpublish'=>false];
        $result=self::summary($p)+['html'=>$html,'featuredPhoto'=>$featured,'lifecycle'=>$lifecycle,
            'trash'=>class_exists(CmsTrash::class)?CmsTrash::flags($p):['trash'=>false,'untrash'=>false],
            'visibility'=>class_exists(CmsVisibility::class)?CmsVisibility::flags($p):['private'=>false,'draft'=>false,'schedule'=>false,'cancelSchedule'=>false],
            'scheduledAt'=>class_exists(CmsVisibility::class)?CmsVisibility::scheduledAt($p):null];
        if($scoped || $canonical){
            $session=self::refreshSession();if($session instanceof \WP_Error)return $session;
            clean_post_cache($id);wp_cache_delete($id,'post_meta');
            $fresh=self::postFor($resource,$id);if($fresh instanceof \WP_Error)return $fresh;
            if(self::readAuthority()!==$authority)return self::error('FORBIDDEN',403);
            if($canonical){
                if($fresh->ID!==$id || self::version($fresh)!==$canonicalVersion || $result['version']!==$canonicalVersion || $fresh->post_content!==$canonicalBody)return self::error('NOT_FOUND',404);
                // Version/meta scans may cross an online revocation. Canonical
                // bytes never create an edit grant and cannot outlive view/session.
                $session=self::refreshSession();if($session instanceof \WP_Error)return $session;
                if(self::readAuthority()!==$authority)return self::error('FORBIDDEN',403);
                // Re-read the owner after the version's metadata I/O as well;
                // an earlier post object may no longer represent current bytes.
                clean_post_cache($id);wp_cache_delete($id,'post_meta');
                $current=self::postFor($resource,$id);if($current instanceof \WP_Error)return $current;
                if($current->ID!==$id || $current->post_content!==$canonicalBody || self::version($current)!==$canonicalVersion)return self::error('NOT_FOUND',404);
                $session=self::refreshSession();if($session instanceof \WP_Error)return $session;
                if(self::readAuthority()!==$authority)return self::error('FORBIDDEN',403);
            }
        }
        return $result;
    }
}
