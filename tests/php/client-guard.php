<?php
declare(strict_types=1);
namespace Weact {
    final class Cms { public const TYPES=['weact_page','weact_story']; }
    final class CmsCategory {
        public const TABS=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고'];
        public static function category($post):string { return $post->scope; }
        public static function kind(string $tab):string { return in_array($tab,['notice','report'],true)?$tab:'story'; }
    }
    final class ClientPolicy {
        public static bool $client=true;
        public static array $permissions=[];
        public static function isClient():bool { return self::$client; }
        public static function allows(string $resource,string $operation):bool { return (self::$permissions[$resource][$operation]??false)===true; }
        public static function canPost($post,string $operation):bool {
            if(!$post instanceof \WP_Post)return false;
            if(in_array($post->post_type,['revision','attachment'],true))return self::canPost(\get_post($post->post_parent),$operation);
            $resource=$post->post_type==='weact_story'?'stories.'.$post->scope:($post->post_type==='weact_page'?$post->scope:'unknown');
            return self::allows($resource,$operation);
        }
    }
}
namespace {
    final class WP_Post {
        public function __construct(public int $ID=0,public string $post_type='weact_story',public string $scope='rescue',
            public int $post_author=7,public string $post_status='draft',public string $post_name='fixture',public int $post_parent=0){}
    }
    final class WP_Error {
        public function __construct(public string $code,public string $message,public array $data){}
    }
    final class GuardRequest {
        public function __construct(private string $route,private string $method='GET',private array $params=[],private mixed $body=[]){}
        public function get_route():string{return $this->route;}
        public function get_method():string{return $this->method;}
        public function get_param(string $key){return $this->params[$key]??null;}
        public function get_json_params(){return $this->body;}
    }
    final class GuardDie extends RuntimeException {}
    final class GuardDb {
        public string $posts='offline_posts';public string $last_error='';public string $sql='';public array $ids=[16];
        public function prepare(string $sql,int $author):string{return str_replace('%d',(string)$author,$sql);}
        public function get_col(string $sql):array{$this->sql=$sql;return $this->ids;}
    }
    final class GuardQuery {
        public function __construct(public array $args){}
        public function get(string $key){return $this->args[$key]??null;}
        public function set(string $key,$value):void{$this->args[$key]=$value;}
    }
    $wpdb=new GuardDb();
    $posts=[11=>new WP_Post(11),12=>new WP_Post(12,'weact_story','press'),13=>new WP_Post(13,'weact_page','about'),
        14=>new WP_Post(14,'weact_page','unknown'),15=>new WP_Post(15,'revision','',7,'inherit','fixture',11),
        16=>new WP_Post(16,'attachment','',7,'inherit','fixture',11),17=>new WP_Post(17,'attachment','',8,'inherit','fixture',12)];
    $caps=[];$disabled='';$meta=[];$filters=[];$writes=[];$assertions=0;$failures=[];
    function get_post(int $id){global $posts;return $posts[$id]??null;}
    function get_posts(array $args):array{global $posts;return array_values(array_filter($posts,fn($post)=>in_array($post->post_type,(array)$args['post_type'],true)));}
    function get_current_user_id():int{return 7;}
    function get_user_meta($id,$key,$single=true){global $disabled;return $key==='_weact_client_disabled'?$disabled:'';}
    function get_post_meta($id,$key,$single=true){global $meta;return $meta[$id][$key]??'';}
    function update_post_meta($id,$key,$value){global $meta,$writes;$meta[$id][$key]=$value;$writes[]=[$id,$key,$value];return true;}
    function current_user_can(string $cap,...$args):bool{global $caps;return ($caps[$cap.(isset($args[0])?':'.$args[0]:'')]??false)===true;}
    function add_filter($hook,$callback,$priority=10,$accepted=1){global $filters;$filters[$hook][]=$callback;}
    function remove_filter($hook,$callback,$priority=10){}
    function is_admin():bool{return true;}
    function nocache_headers(){}
    function wp_clear_auth_cookie(){}
    function wp_die($message,$status=500):never{throw new GuardDie((string)$status);}
    function check(bool $condition,string $label):void {global $assertions,$failures;++$assertions;if(!$condition)$failures[]=$label;}
    function refused($value,string $label):void {check($value instanceof WP_Error && $value->code==='weact_scope_forbidden' && $value->data===['status'=>403],$label);}
    function route(string $path,string $method='GET',array $params=[],mixed $body=[]){return \Weact\ClientGuard::rest('unchanged',null,new GuardRequest($path,$method,$params,$body));}
    require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientGuard.php';
    use Weact\ClientGuard;use Weact\ClientPolicy;
    foreach(['/wp/v2/weact-stories/11','/wp/v2/weact-pages/13','/wp/v2/weact-pages/14','/weact/v1/manage/animals']as$path)refused(route($path),'Default-deny existing resource '.$path);
    foreach([[],['meta'=>'rescue'],['meta'=>null],['meta'=>['_weact_board_tab'=>'rescue']],['meta'=>['_weact_board_tab'=>'unknown']],['meta'=>['_weact_board_tab'=>['rescue']]]]as$body)
        refused(route('/wp/v2/weact-stories','POST',[],$body),'New story requires exact explicit target create');
    ClientPolicy::$permissions=['stories.rescue'=>['view'=>true,'create'=>true,'edit'=>false],'about'=>['view'=>true],'adopt'=>['view'=>true]];
    $create=['meta'=>['_weact_board_tab'=>'rescue'],'status'=>'draft'];
    check(route('/wp/v2/weact-stories','POST',[],$create)==='unchanged','Explicit create permits draft');
    refused(route('/wp/v2/weact-stories','POST',[],array_replace($create,['status'=>'publish'])),'Create alone cannot publish');
    refused(route('/wp/v2/weact-pages','POST',[],$create),'Fixed pages cannot be newly created');
    foreach(['GET','POST','DELETE']as$method){
        $result=route('/wp/v2/weact-stories/11',$method);
        if($method==='GET')check($result==='unchanged','View-only native read');else refused($result,'View-only cannot mutate');
    }
    ClientPolicy::$permissions['stories.rescue']['edit']=true;
    foreach(['/wp/v2/weact-stories/11','/wp/v2/weact-stories/11/autosaves','/wp/v2/weact-stories/11/revisions/15']as$path){
        check(route($path,'POST')==='unchanged','Owned resource native editor/autosave/revision');
    }
    foreach(['/wp/v2/weact-stories/12','/wp/v2/weact-stories/12/autosaves','/wp/v2/weact-stories/12/revisions/18']as$path)
        foreach(['GET','POST']as$method)refused(route($path,$method),'Foreign scope revisions denied');
    check(route('/weact/v1/manage/cms/11/preview')==='unchanged','CMS preview uses CMS scope not adopt edit');
    refused(route('/weact/v1/manage/cms/12/preview'),'Foreign preview denied');
    refused(route('/weact/v1/manage/cms/11/preview','POST'),'Preview endpoint GET only');
    $old=get_post(11);$request=new GuardRequest('/unused','POST',[],['meta'=>['_weact_board_tab'=>'press']]);
    refused(ClientGuard::save(clone $old,$request),'Move denied without new scope');
    ClientPolicy::$permissions=['stories.press'=>['view'=>true,'edit'=>true]];
    refused(ClientGuard::save(clone $old,$request),'Move denied without old scope');
    ClientPolicy::$permissions['stories.rescue']=['view'=>true,'create'=>true,'edit'=>true];
    check(ClientGuard::save(clone $old,$request) instanceof WP_Post,'Move requires both old and new scope');
    foreach([['_weact_menu_resource'=>'about'],['_weact_public_id'=>'forged'],['unknown'=>'value'],['_weact_content_kind'=>'notice']]as$bad)
        refused(ClientGuard::save(clone $old,new GuardRequest('/unused','POST',[],['meta'=>$bad])),'Protected or inconsistent metadata denied');
    $changed=clone $old;$changed->post_author=8;refused(ClientGuard::save($changed,new GuardRequest('/unused','POST')),'Author impersonation denied');
    $page=clone get_post(13);ClientPolicy::$permissions['about']=['view'=>true,'edit'=>true];$page->post_name='other';
    refused(ClientGuard::save($page,new GuardRequest('/unused','POST')),'Fixed page slug move denied');
    check(ClientGuard::metadata(null,13,'_weact_menu_resource','press')===false,'Scope marker always protected');
    $meta[11]['_weact_public_id']='11111111-1111-4111-8111-111111111111';
    check(ClientGuard::metadata(null,11,'_weact_public_id','22222222-2222-4222-8222-222222222222')===false,'Public ID remains immutable');
    ClientPolicy::$permissions['stories.press']=[];
    check(ClientGuard::metadata(null,11,'_weact_board_tab','press')===false,'Metadata path cannot bypass target scope');
    $caps=['upload_files'=>true,'read_post:16'=>true,'edit_post:16'=>true];
    check(route('/wp/v2/media','POST',['post'=>11])==='unchanged','Upload permitted for editable parent');
    refused(route('/wp/v2/media','POST',['post'=>12]),'Upload forbidden foreign parent');
    check(route('/wp/v2/media/16')==='unchanged','Scoped media read permitted');
    refused(route('/wp/v2/media/17'),'Foreign media denied');
    refused(route('/wp/v2/media/16','DELETE'),'Media deletion denied');
    $caps=[];refused(route('/wp/v2/media','POST',['post'=>11]),'Revoked upload_files denied');
    foreach(['users','settings','plugins','themes','templates','template-parts','posts','pages','blocks','menus']as$system)
        foreach(['GET','POST','DELETE']as$method)refused(route('/wp/v2/'.$system,$method),'System REST protected '.$system);
    check(route('/wp/v2/users/me')==='unchanged','Current profile read exception');refused(route('/wp/v2/users/me','POST'),'Profile role mutation denied');
    ClientPolicy::$permissions['adopt']=['view'=>true,'edit'=>false,'create'=>false];
    check(route('/weact/v1/manage/animals')==='unchanged','Animal view-only allowed');
    refused(route('/weact/v1/manage/animals','POST'),'Animal create independent');
    refused(route('/weact/v1/manage/animals/11111111-1111-4111-8111-111111111111','POST'),'Animal edit independent');
    $args=ClientGuard::query(['post__in'=>[11,12,14]],null);check($args['post__in']===[11],'Collection intersects permitted IDs');
    $query=new GuardQuery(['post_type'=>'weact_story']);ClientGuard::adminQuery($query);
    check($query->args['post__in']===[11],'Native admin collection excludes foreign scopes');
    $unscoped=new GuardQuery(['post_type'=>'weact_story','_weact_client_unscoped'=>true]);ClientGuard::adminQuery($unscoped);
    check(!isset($unscoped->args['post__in']),'Explicit internal enumeration avoids recursion');
    $attachments=ClientGuard::attachments([]);
    check($attachments['post__in']===[16],'Media collection returns scoped attachment IDs');
    check(str_contains($wpdb->sql,'post_parent IN (11,13)') && str_contains($wpdb->sql,'post_parent=0 AND post_author=7'),
        'Media SQL restricts allowed parents or own orphan uploads');
    $wpdb->last_error='synthetic DB refusal';check(ClientGuard::attachments([])['post__in']===[0],'Media query DB errors fail closed');$wpdb->last_error='';
    $pagenow='post.php';$_REQUEST=['post'=>12,'action'=>'edit'];
    try{ClientGuard::admin();check(false,'Foreign native editor denied');}catch(GuardDie $expected){check($expected->getMessage()==='403','Foreign native editor denied 403');}
    $_REQUEST=['post'=>11,'action'=>'edit'];ClientGuard::admin();check(true,'Scoped native editor allowed');
    foreach(['delete','untrash','trash']as$action){$_REQUEST=['post'=>11,'action'=>$action];
        try{ClientGuard::admin();check(false,'Disallowed native delete');}catch(GuardDie $expected){check($expected->getMessage()==='403','Disallowed native delete 403');}}
    $pagenow='post-new.php';
    foreach([[],['post_type'=>'weact_page','weact_resource'=>'about'],['post_type'=>'weact_story','weact_resource'=>'stories.press']]as$params){
        $_GET=$params;try{ClientGuard::admin();check(false,'New native editor requires create');}catch(GuardDie $expected){check($expected->getMessage()==='403','New native editor create denial 403');}}
    $_GET=['post_type'=>'weact_story','weact_resource'=>'stories.rescue'];ClientGuard::admin();check(true,'Explicit scoped native new story allowed');
    $auto=new WP_Post(20,'weact_story','',7,'auto-draft');$posts[20]=$auto;$writes=[];
    ClientGuard::initialize(20,$auto,false);check($writes===[[20,'_weact_board_tab','rescue'],[20,'_weact_content_kind','story']],'New native draft initializes exact permitted category');
    $writes=[];$_GET['weact_resource']='stories.press';ClientGuard::initialize(20,$auto,false);check($writes===[],'New native draft cannot initialize ungranted category');
    ClientPolicy::$permissions=[];check(ClientGuard::query([],null)['post__in']===[0],'Empty scope never requests all posts');
    ClientPolicy::$permissions=['stories.rescue'=>['view'=>true,'edit'=>true]];$disabled='1';
    foreach(['/wp/v2/weact-stories/11','/wp/v2/media/16','/weact/v1/manage/workspace','/wp/v2/users/me']as$path)refused(route($path),'Disabled client denies every native/manage route');
    $disabled='';ClientPolicy::$client=false;
    foreach(['/wp/v2/plugins','/wp/v2/weact-stories/12','/wp/v2/media/17']as$path)check(route($path,'POST')==='unchanged','Developer bypass remains native WordPress');
    check(ClientGuard::save($old,new GuardRequest('/unused','POST',[],['meta'=>['_weact_menu_resource'=>'about']]))===$old,'Developer metadata save unaffected');
    if($failures){foreach($failures as$failure)fwrite(STDERR,$failure."\n");exit(1);}
    echo 'Client guard assertions passed: '.$assertions."\n";
}
