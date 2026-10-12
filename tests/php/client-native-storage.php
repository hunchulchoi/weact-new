<?php
declare(strict_types=1);
namespace Weact {
    final class Cms { public const TYPES=['weact_page','weact_story']; }
    final class ClientAssetGuard {
        public static bool $valid=true,$throw=false;public static array $calls=[];
        public static function validate($old,array $data):bool{self::$calls[]=['validate',$old?->ID,$data];if(self::$throw)throw new RuntimeException('Offline validator failure');return self::$valid;}
        public static function thumbnail(int $id,$value):bool{self::$calls[]=['thumbnail',$id,$value];return self::$valid;}
    }
}
namespace {
    final class WP_User {public array $roles=['weact_client'];public int $ID=7;}
    final class WP_Post {
        public function __construct(public int $ID=0,public string $post_type='weact_story',public string $post_status='draft',
            public int $post_author=7,public string $post_name='fixture',public int $post_parent=0){}
    }
    final class WP_Error {public function __construct(public string $code,public string $message,public array $data=[]){} }
    final class NativeRequest {
        public function __construct(private array $body=[],private string $route='/wp/v2/weact-stories',private string $method='POST'){}
        public function get_json_params():array{return $this->body;}
        public function get_route():string{return $this->route;}
        public function get_method():string{return $this->method;}
        public function get_param($key){return null;}
    }
    $current=new WP_User();$posts=[];$postmeta=[];$usermeta=[];$hooks=[];$writes=[];$midmeta=[];$assertions=0;
    function wp_get_current_user(){global $current;return $current;}
    function get_userdata($id){global $current;return $id===$current->ID?$current:null;}
    function get_current_user_id():int{return 7;}
    function get_user_meta($id,$key,$single=true){global $usermeta;return $usermeta[$id][$key]??'';}
    function user_can($user,$cap,...$args):bool{return $cap==='read';}
    function home_url($path=''):string{return 'https://site.test'.$path;}
    function get_post($id){global $posts;return $posts[(int)$id]??null;}
    function get_post_type($id){return get_post($id)?->post_type??false;}
    function get_post_meta($id,$key,$single=true){global $postmeta;return $postmeta[$id][$key]??'';}
    function metadata_exists($type,$id,$key):bool{global $postmeta;return array_key_exists($key,$postmeta[$id]??[]);}
    function get_metadata_by_mid($type,$mid){global $midmeta;return $midmeta[$mid]??false;}
    function wp_unslash($value){return is_string($value)?stripslashes($value):$value;}
    function add_filter($hook,$callback,$priority=10,$args=1):void{global $hooks;$hooks[$hook][$priority][]=$callback;}
    function add_action($hook,$callback,$priority=10,$args=1):void{add_filter($hook,$callback,$priority,$args);}
    function remove_filter($hook,$callback,$priority=10):void{global $hooks;foreach($hooks[$hook][$priority]??[]as$i=>$fn)if($fn===$callback)unset($hooks[$hook][$priority][$i]);}
    function apply_filters($hook,$value,...$args){global $hooks;$priorities=$hooks[$hook]??[];ksort($priorities);foreach($priorities as$callbacks)foreach($callbacks as$fn)$value=$fn($value,...$args);return $value;}
    function do_action($hook,...$args):void{global $hooks;$priorities=$hooks[$hook]??[];ksort($priorities);foreach($priorities as$callbacks)foreach($callbacks as$fn)$fn(...$args);}
    function current_user_can($cap,...$args):bool{
        return !in_array('do_not_allow',\Weact\ClientPolicy::mappedCaps(['read'],$cap,7,$args),true);
    }
    function update_post_meta($id,$key,$value){global $postmeta,$writes;
        $hook=metadata_exists('post',$id,$key)?'update_post_metadata':'add_post_metadata';
        $check=apply_filters($hook,null,$id,$key,$value,null);if($check!==null)return $check;
        $postmeta[$id][$key]=$value;$writes[]=[$id,$key,$value];return true;
    }
    function check(bool $condition,string $message):void{global $assertions;++$assertions;if(!$condition)throw new RuntimeException($message);}
    function native(array $data):bool{return apply_filters('wp_insert_post_empty_content',false,$data)===false;}
    function permissions(array $rows):void{global $usermeta;$usermeta[7][\Weact\ClientPolicy::META]=['version'=>1,'resources'=>$rows];}
    require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
    require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientGuard.php';
    require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientPolicy.php';
    use Weact\ClientGuard;use Weact\ClientPolicy;
    ClientPolicy::register();
    $usermeta[7][ClientPolicy::META]=['version'=>1,'resources'=>['stories.press'=>['view'=>true,'create'=>true,'edit'=>true,'delete'=>false]]];
    $posts[11]=new WP_Post(11);$postmeta[11]['_weact_board_tab']='press';
    $postmeta[11]['_weact_cms_import_source_url']='https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=999901&com_board_id=16';
    $case=$argv[1]??'';
    if($case==='null-category'){
        foreach(['_weact_board_tab','_weact_content_kind']as$key){
            $result=ClientGuard::save(clone $posts[11],new NativeRequest(['meta'=>[$key=>null]]));
            check($result instanceof WP_Error && ($result->data['status']??null)===403,'Explicit null category/kind must refuse before native deletion');
        }
    }elseif($case==='null-meta'){
        $result=ClientGuard::save(clone $posts[11],new NativeRequest(['meta'=>null]));
        check($result instanceof WP_Error && ($result->data['status']??null)===403,'Explicit null metadata envelope must refuse');
    }elseif($case==='protected-delete'){
        foreach(['_weact_board_tab','_weact_content_kind','_weact_public_id','_weact_menu_resource']as$key)
            check(apply_filters('delete_post_metadata',null,11,$key,'',false)===false,'Direct native metadata delete cannot remove scope/public identity');
    }elseif($case==='press-initialize'){
        $_GET=[];
        $result=ClientGuard::rest('unchanged',null,new NativeRequest(['status'=>'draft','meta'=>['_weact_board_tab'=>'press','_weact_content_kind'=>'story']]));
        check($result==='unchanged','Exact press creation request authorized');
        $usermeta[7][ClientPolicy::META]['resources']['stories.rescue']=['view'=>true,'create'=>true,'edit'=>true];
        check(!native(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>7,'meta_input'=>['_weact_board_tab'=>'rescue']]),'Trusted create plan cannot initialize a different input category even with both permissions');
        $posts[40]=new WP_Post(40);
        ClientGuard::initialize(40,$posts[40],false);
        check(get_post_meta(40,'_weact_board_tab',true)==='press' && get_post_meta(40,'_weact_content_kind',true)==='story','Trusted REST create category bound before sync, without rescue permissions');
        $posts[41]=new WP_Post(41);ClientGuard::initialize(41,$posts[41],false);
        check(get_post_meta(41,'_weact_board_tab',true)==='','Creation category consumed only once');
    }elseif($case==='native-scope'){
        $posts[12]=new WP_Post(12);$postmeta[12]['_weact_board_tab']='rescue';
        check(!native(['ID'=>12,'post_type'=>'weact_story','post_author'=>7,'post_status'=>'draft']),'Intrinsic storage denies inaccessible CMS object');
        check(native(['ID'=>11,'post_type'=>'weact_story','post_author'=>7,'post_status'=>'draft']),'Intrinsic storage permits authorized current scope');
        foreach([['post_author'=>8],['post_type'=>'post'],['post_type'=>'weact_page'],['post_status'=>'unknown'],['post_status'=>'auto-draft'],['meta_input'=>['_weact_board_tab'=>'rescue']],['meta_input'=>['_weact_board_tab'=>null]],['meta_input'=>['_weact_public_id'=>'forged']]]as$changed)
            check(!native(array_replace(['ID'=>11,'post_type'=>'weact_story','post_author'=>7,'post_status'=>'draft'],$changed)),'Native identity or target scope drift refused');
        $posts[13]=new WP_Post(13,'weact_page','draft',7,'about');permissions(['about'=>['view'=>true,'edit'=>true]]);
        check(!native(['ID'=>13,'post_type'=>'weact_page','post_name'=>'donate','post_author'=>7,'post_status'=>'draft']),'Native fixed page slug cannot change scope');
        check(!native(['post_type'=>'weact_story','post_author'=>7,'post_status'=>'draft']),'New native story requires explicit authorized creation scope');
        check(!native(['post_type'=>'post','post_author'=>7,'post_status'=>'publish']),'Unknown native side-effect post cannot be created by client');
        $current->roles=['administrator'];check(native(['ID'=>11,'post_type'=>'post','post_author'=>8]),'Nonclient native writes unchanged');
    }elseif($case==='native-revision'){
        $posts[12]=new WP_Post(12);$postmeta[12]['_weact_board_tab']='rescue';
        check(native(['post_type'=>'revision','post_parent'=>11,'post_author'=>7,'post_status'=>'inherit']),'Authorized parent revision allowed');
        check(!native(['post_type'=>'revision','post_parent'=>12,'post_author'=>7,'post_status'=>'inherit']),'Foreign parent autosave denied intrinsically');
        $posts[30]=new WP_Post(30,'revision','inherit',7,'fixture',11);
        check(!native(['ID'=>30,'post_type'=>'revision','post_parent'=>12,'post_author'=>7,'post_status'=>'inherit']),'Existing revision cannot reparent');
        check(!native(['ID'=>11,'post_type'=>'revision','post_parent'=>11,'post_author'=>7,'post_status'=>'inherit']),'Existing CMS record cannot become its own revision');
    }elseif($case==='native-delete'){
        permissions(['stories.press'=>['view'=>true,'edit'=>true,'delete'=>false]]);
        check(apply_filters('pre_trash_post',null,$posts[11],'draft')===false,'Intrinsic trash requires delete permission');
        permissions(['stories.press'=>['view'=>true,'delete'=>true]]);
        check(apply_filters('pre_trash_post',null,$posts[11],'draft')===null,'Authorized soft trash remains native');
        check(apply_filters('pre_delete_post',null,$posts[11],true)===false,'Client permanent delete forbidden even with delete permission');
        check(apply_filters('pre_delete_attachment',null,new WP_Post(31,'attachment','inherit',7,'fixture',11),true)===false,'Native attachment deletion also forbidden');
        check(apply_filters('pre_untrash_post',null,$posts[11],'draft')===false,'Client untrash forbidden');
        check(native(['ID'=>11,'post_type'=>'weact_story','post_status'=>'trash','post_author'=>7]),'Authorized status-only soft trash permitted');
        permissions(['stories.press'=>['view'=>true,'edit'=>true,'delete'=>false]]);
        check(!native(['ID'=>11,'post_type'=>'weact_story','post_status'=>'trash','post_author'=>7]),'Direct storage cannot bypass denied trash policy');
        $current->roles=['administrator'];check(apply_filters('pre_delete_post',null,$posts[11],true)===null,'Developer delete native unchanged');
    }elseif($case==='native-mid'){
        $midmeta[100]=(object)['post_id'=>11,'meta_key'=>'_weact_board_tab','meta_value'=>'press'];
        check(apply_filters('delete_post_metadata_by_mid',null,100)===false,'Metadata by-mid cannot delete category');
        check(apply_filters('update_post_metadata_by_mid',null,100,'rescue',false)===false,'Metadata by-mid cannot move into forbidden category');
        check(apply_filters('update_post_metadata_by_mid',null,100,'press',false)===null,'Permitted same category by-mid retained');
        check(apply_filters('update_post_metadata_by_mid',null,100,'press','harmless')===false,'Protected key cannot be renamed away');
        $midmeta[101]=(object)['post_id'=>11,'meta_key'=>'harmless','meta_value'=>'old'];
        check(apply_filters('update_post_metadata_by_mid',null,101,'new','_weact_public_id')===false,'Ordinary key cannot be renamed into protected identity');
        check(apply_filters('update_post_metadata_by_mid',null,999,'new',false)===false,'Unknown mid fails closed for clients');
        $posts[12]=new WP_Post(12);$postmeta[12]['_weact_board_tab']='rescue';
        $midmeta[102]=(object)['post_id'=>12,'meta_key'=>'harmless','meta_value'=>'old'];
        check(apply_filters('update_post_metadata_by_mid',null,102,'new',false)===false,'Foreign object arbitrary metadata blocked');
    }elseif($case==='create-once'){
        permissions(['stories.press'=>['view'=>true,'create'=>true,'edit'=>false]]);
        $posts[40]=new WP_Post(40,'weact_story','auto-draft');$postmeta[40]['_weact_board_tab']='press';
        check(current_user_can('edit_post',40),'Own auto-draft edit capability allowed through create');
        check(ClientGuard::rest('unchanged',null,new NativeRequest(['status'=>'draft'],'/wp/v2/weact-stories/40'))==='unchanged','First draft item REST save allowed');
        check(ClientGuard::save(clone $posts[40],new NativeRequest(['meta'=>['_weact_board_tab'=>'press','_weact_content_kind'=>'story']])) instanceof WP_Post,'First draft preparation uses create permission');
        foreach(['publish','future','pending','private','trash']as$status)
            check(!native(['ID'=>40,'post_type'=>'weact_story','post_status'=>$status,'post_author'=>7]),'Create-only cannot publish or change visibility/status');
        check(native(['ID'=>40,'post_type'=>'weact_story','post_status'=>'draft','post_author'=>7]),'Own auto-draft can become stored draft once');
        $posts[40]->post_status='draft';
        check(update_post_meta(40,'_weact_content_kind','story')!==false,'Narrow first-save completion permits native metadata after DML');
        do_action('wp_after_insert_post',40,$posts[40],true,new WP_Post(40,'weact_story','auto-draft'));
        check(!current_user_can('edit_post',40),'Stored draft no longer receives create-only edit capability');
        check(!native(['ID'=>40,'post_type'=>'weact_story','post_status'=>'draft','post_author'=>7]),'Second native draft save denied');
        check(update_post_meta(40,'arbitrary','value')===false,'Completion permit cleared after first save');
        $posts[41]=new WP_Post(41,'weact_story','auto-draft',8);$postmeta[41]['_weact_board_tab']='press';
        check(!current_user_can('edit_post',41),'Another author auto-draft denied');
        check(ClientGuard::rest('unchanged',null,new NativeRequest(['status'=>'draft','meta'=>['_weact_board_tab'=>'press']]))==='unchanged','Direct create-only REST collection request allowed');
        $posts[42]=new WP_Post(42);ClientGuard::initialize(42,$posts[42],false);
        check(current_user_can('edit_post',42),'New direct REST draft has narrow metadata-completion capability');
        check(update_post_meta(42,'_weact_content_kind','story')!==false,'Direct REST creation native meta completes');
        apply_filters('rest_request_after_callbacks','response',null,new NativeRequest());
        check(!current_user_can('edit_post',42),'REST completion permit cleared');
    }elseif($case==='native-assets'){
        \Weact\ClientAssetGuard::$valid=false;
        check(ClientGuard::save(clone $posts[11],new NativeRequest(['featured_media'=>88])) instanceof WP_Error,'REST asset reference validator enforced');
        check(!native(['ID'=>11,'post_type'=>'weact_story','post_author'=>7,'post_status'=>'draft','post_content'=>'photo']),'Native content asset validator enforced');
        check(update_post_meta(11,'_thumbnail_id',88)===false,'Native thumbnail write validates asset ownership');
        check(count(\Weact\ClientAssetGuard::$calls)>=3,'All storage/REST/metadata image gateways exercised');
        \Weact\ClientAssetGuard::$valid=true;\Weact\ClientAssetGuard::$throw=true;
        check(!native(['ID'=>11,'post_type'=>'weact_story','post_author'=>7,'post_status'=>'draft']),'Native validator error refuses without exception or DML');
    }elseif($case==='native-move'){
        permissions(['stories.press'=>['view'=>true,'edit'=>true],'stories.notice'=>['view'=>true,'edit'=>true]]);
        $request=new NativeRequest(['meta'=>['_weact_board_tab'=>'notice','_weact_content_kind'=>'notice']]);
        check(ClientGuard::save(clone $posts[11],$request) instanceof WP_Post,'Authorized move prepared');
        check(update_post_meta(11,'_weact_content_kind','notice')!==false,'Native REST writes kind before board: prepared move remains valid');
        check(update_post_meta(11,'_weact_board_tab','notice')!==false,'Prepared target category write allowed');
        do_action('wp_after_insert_post',11,$posts[11],true,null);
        check(update_post_meta(11,'_weact_content_kind','story')===false,'Unplanned inconsistent kind change denied');
        unset($postmeta[11]['_weact_board_tab'],$postmeta[11]['_weact_cms_import_source_url']);$postmeta[11]['_weact_content_kind']='story';
        permissions(['stories.rescue'=>['view'=>true,'edit'=>true]]);
        $press='https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=999901&com_board_id=19';
        check(update_post_meta(11,'_weact_source_url',$press)===false,'Source-only fallback category move cannot bypass target permission');
        check(!native(['ID'=>11,'post_type'=>'weact_story','post_status'=>'draft','post_author'=>7,'meta_input'=>['_weact_source_url'=>$press]]),'Native source metadata aggregate cannot move into forbidden fallback category');
    }elseif($case==='native-attachment-parent'){
        permissions(['stories.press'=>['view'=>true,'create'=>true,'edit'=>false]]);
        $posts[40]=new WP_Post(40,'weact_story','auto-draft');$postmeta[40]['_weact_board_tab']='press';
        $posts[31]=new WP_Post(31,'attachment','inherit',7,'fixture',40);
        check(current_user_can('edit_post',31),'Create-only author can edit newly uploaded own auto-draft attachment metadata');
        $posts[33]=new WP_Post(33,'attachment','inherit',7,'fixture',0);
        check(native(['ID'=>33,'post_type'=>'attachment','post_author'=>7,'post_status'=>'inherit','post_parent'=>40]),'Own orphan can attach to editable own auto-draft');
        $posts[12]=new WP_Post(12);$postmeta[12]['_weact_board_tab']='rescue';
        check(!native(['ID'=>33,'post_type'=>'attachment','post_author'=>7,'post_status'=>'inherit','post_parent'=>12]),'Attachment reparent into forbidden scope denied');
        $posts[40]->post_status='draft';
        check(!current_user_can('edit_post',31),'Attachment edit expires with one-shot parent draft save');
    }else throw new RuntimeException('Unknown offline scenario');
    echo 'Client native storage scenario passed: '.$case.' ('.$assertions.' assertions)' ."\n";
}
