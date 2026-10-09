<?php
declare(strict_types=1);
// No WordPress bootstrap, database, HTTP, credentials, or stage services.
final class WP_Post
{
    public int $ID=1;
    public string $post_type='weact_story';
    public string $post_status='publish';
    public string $post_password='';
    public string $post_date_gmt='2020-01-01 00:00:00';
    public string $post_name='about';
    public string $post_title='Synthetic CMS title';
    public string $post_content='<!-- wp:paragraph --><p>Synthetic paragraph</p><!-- /wp:paragraph -->';
    public string $post_excerpt='Synthetic excerpt';
    public int $post_author=17;
    public function __construct(array $fields=[]){foreach($fields as$key=>$value)$this->$key=$value;}
}
final class CmsRole
{
    public array $capabilities=[];
    public function add_cap(string $cap,bool $grant=true): void{$this->capabilities[$cap]=$grant;}
    public function has_cap(string $cap): bool{return $this->capabilities[$cap]??false;}
}
$types=[];$metas=[];$actions=[];$filters=[];$caps=[];$capCalls=[];
$queryResults=[];$postQueries=[];$postMeta=[];$autosaves=[];$nonceValid=false;$restNonceValid=false;$options=[];
$roles=['administrator'=>new CmsRole(),'weact_operator'=>new CmsRole(),'editor'=>new CmsRole()];
function register_post_type(string $name,array $args){global$types;$types[$name]=$args;return(object)$args;}
function register_post_meta(string $type,string $key,array $args): bool{global$metas;$metas[$type][$key]=$args;return true;}
function register_meta(string $object,string $key,array $args): bool{global$metas;$metas[$args['object_subtype']??$object][$key]=$args;return true;}
function add_action(string $name,$callback,int $priority=10,int $accepted=1): void{global$actions;$actions[$name][]=[$callback,$priority,$accepted];}
function add_filter(string $name,$callback,int $priority=10,int $accepted=1): void{global$filters;$filters[$name][]=[$callback,$priority,$accepted];}
function current_user_can(string $cap,...$args): bool{global$caps,$capCalls;$capCalls[]=[$cap,$args];return$caps[$cap]??false;}
function get_role(string $name){global$roles;return$roles[$name]??null;}
function is_admin(): bool{return false;}
function __(string $text,string $domain='default'): string{return$text;}
function esc_html__(string $text,string $domain='default'): string{return$text;}
function sanitize_text_field($value): string{return trim(strip_tags((string)$value));}
function sanitize_key($value): string{return preg_replace('/[^a-z0-9_\-]/','',strtolower((string)$value));}
function sanitize_title($value): string{return strtolower(trim((string)$value));}
function absint($value): int{return abs((int)$value);}
function wp_parse_args($args,array $defaults=[]): array{return array_replace($defaults,(array)$args);}
function wp_is_post_revision($post){return false;}
function wp_is_post_autosave($post){return false;}
function get_current_user_id(): int{return 0;}
function is_preview(): bool{return false;}
function wp_verify_nonce($nonce,$action){global$nonceValid,$restNonceValid;return($nonceValid && $nonce==='synthetic-cms-nonce' && $action==='weact_cms_preview_1') || ($restNonceValid && $nonce==='synthetic-rest-nonce' && $action==='wp_rest');}
function wp_get_post_autosave($id,$user){global$autosaves;return$autosaves[$id]??false;}
function get_posts(array $args): array{global$queryResults,$postQueries;$postQueries[]=$args;return$queryResults;}
function get_post_meta($id,$key,$single=true){global$postMeta;return$postMeta[$id][$key]??'';}
function update_post_meta($id,$key,$value){global$postMeta;$postMeta[$id][$key]=$value;return true;}
function wp_generate_uuid4(): string{return'77777777-7777-4777-8777-777777777777';}
function wp_kses_post($html): string{return(string)$html;}
function wp_strip_all_tags($html): string{return strip_tags((string)$html);}
function update_option($key,$value,$autoload=null): bool{global$options;$options[$key]=$value;return true;}
function delete_option($key): bool{global$options;unset($options[$key]);return true;}
function post_password_required($post): bool{return$post->post_password!=='';}
function get_post($post=null){return$post instanceof WP_Post?$post:null;}

require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
$path=__DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';
require $path;
$assertions=0;
function check(bool $ok,string $message): void{global$assertions;++$assertions;if(!$ok)throw new RuntimeException($message);}

\Weact\Cms::register();
foreach($actions['init']??[]as[$callback])call_user_func($callback);
foreach(['weact_page','weact_story']as$type){
    check(isset($types[$type]),'Native CMS post type must be registered');
    $args=$types[$type];
    check(($args['show_in_rest']??false)===true,'Gutenberg requires REST-enabled post type');
    foreach(['title','editor','excerpt','thumbnail','revisions','custom-fields']as$support){
        check(in_array($support,$args['supports']??[],true),'Missing native CMS editor support: '.$support);
    }
    check(($args['show_ui']??true)===true,'CMS must expose native admin editor');
    $capability=$args['capabilities']['edit_posts']??null;
    if($capability===null){
        $base=$args['capability_type']??null;
        $capability=is_array($base)?'edit_'.$base[1]:'edit_'.$base.'s';
    }
    check($capability==='edit_weact_contents','Native editor must use dedicated content capability');
}
foreach(['_weact_public_id','_weact_content_kind','_weact_board_tab']as$key){
    check(isset($metas['weact_story'][$key]),'Story identity metadata must be registered');
    $args=$metas['weact_story'][$key];
    check(($args['single']??false)===true && ($args['type']??null)==='string','Story metadata must be single string');
    check(isset($args['auth_callback']) && is_callable($args['auth_callback']),'Story metadata needs explicit edit authorization');
    $caps=[];
    check(call_user_func($args['auth_callback'],false,$key,1,0,'edit_post_meta',[])===false,'Anonymous metadata editing must be denied');
}

foreach([[],['manage_options'=>true],['edit_posts'=>true]]as$capabilities){
    $caps=$capabilities;$capCalls=[];
    check(\Weact\Cms::canManage()===false,'CMS management must require its dedicated capability');
    check(in_array(['edit_weact_contents',[]],$capCalls,true),'CMS permission must check edit_weact_contents');
}
$caps=['edit_weact_contents'=>true];
check(\Weact\Cms::canManage()===true,'Authorized operator must be able to manage CMS content');

foreach(['weact_page','weact_story']as$type){
    $post=new WP_Post(['post_type'=>$type]);
    check(\Weact\Cms::isPublicPost($post)===true,'Published unprotected past CMS post must be public');
    foreach(['draft','pending','private','future','trash','auto-draft','inherit']as$status){
        check(\Weact\Cms::isPublicPost(new WP_Post(['post_type'=>$type,'post_status'=>$status]))===false,'Nonpublished native CMS post leaked');
    }
    check(\Weact\Cms::isPublicPost(new WP_Post(['post_type'=>$type,'post_password'=>'synthetic-password']))===false,'Password-protected CMS post leaked');
    check(\Weact\Cms::isPublicPost(new WP_Post(['post_type'=>$type,'post_date_gmt'=>'2999-01-01 00:00:00']))===false,'Future CMS publication leaked');
    check(\Weact\Cms::isPublicPost(new WP_Post(['post_type'=>$type,'post_date_gmt'=>'0000-00-00 00:00:00']))===false,'Unknown native publication date leaked');
}
foreach(['post','page','attachment','revision','unknown']as$type){
    check(\Weact\Cms::isPublicPost(new WP_Post(['post_type'=>$type]))===false,'Unsupported post type must not enter CMS routes');
}
check(\Weact\Cms::isPublicPost(null)===false,'Missing native CMS post must remain unavailable');

// Restrict the block editor to the supported blog content vocabulary.
check(isset($filters['allowed_block_types_all']),'Native CMS editor must register its allowed-block filter');
$context=(object)['post'=>new WP_Post()];$allowed=true;
foreach($filters['allowed_block_types_all']as[$callback])$allowed=call_user_func($callback,$allowed,$context);
check(is_array($allowed),'CMS editor must return an explicit block allowlist');
foreach(['core/paragraph','core/heading','core/image','core/gallery','core/table','core/list','core/quote','core/buttons','core/separator']as$block){
    check(in_array($block,$allowed,true),'Required blog block missing: '.$block);
}
foreach(['core/html','core/shortcode','core/embed']as$block){
    check(!in_array($block,$allowed,true),'Unsafe or unsupported arbitrary block enabled');
}
// Native query routes retain a second publication fence after WordPress filters.
foreach(['about','volunteer','donate','stories']as$slug){
    $post=new WP_Post(['post_type'=>'weact_page','post_name'=>$slug]);$queryResults=[$post];
    check(\Weact\Cms::page($slug)===$post,'Known CMS navigation page did not resolve');
    $last=end($postQueries);
    check($last['post_type']==='weact_page' && $last['name']===$slug && $last['post_status']==='publish','CMS page query scope changed');
}
$postQueries=[];
check(\Weact\Cms::page('unknown')===null && $postQueries===[],'Unknown CMS navigation slug must not query');
$queryResults=[new WP_Post(['post_type'=>'weact_page','post_status'=>'draft'])];
check(\Weact\Cms::page('about')===null,'Draft returned by WP query filter must remain hidden');
$uuid='22222222-2222-4222-8222-222222222222';$post=new WP_Post();$queryResults=[$post];
check(\Weact\Cms::story($uuid)===$post,'Legacy content UUID must resolve its native story');
$last=end($postQueries);
check($last['post_type']==='weact_story' && $last['meta_key']==='_weact_public_id' && $last['meta_value']===$uuid,'CMS story UUID lookup changed');
$postQueries=[];
check(\Weact\Cms::story('malformed')===null && $postQueries===[],'Invalid story UUID must not query');
foreach([new WP_Post(['post_status'=>'draft']),new WP_Post(['post_password'=>'protected']),new WP_Post(['post_date_gmt'=>'2999-01-01 00:00:00'])]as$unsafe){
    $queryResults=[$unsafe];check(\Weact\Cms::story($uuid)===null,'Unsafe WordPress story projection leaked');
}
$public=new WP_Post(['ID'=>3]);
$queryResults=[$public,new WP_Post(['post_status'=>'draft']),new WP_Post(['post_password'=>'protected']),new WP_Post(['post_type'=>'page'])];
check(\Weact\Cms::publicStories(4,2)===[$public],'Public stories need native publication/type/password fences');
$last=end($postQueries);
check($last['numberposts']===4 && $last['offset']===2 && $last['post_type']==='weact_story','Story pagination query changed');
foreach([[0,0],[101,0],[1,-1]]as[$limit,$offset]){
    $postQueries=[];$rejected=false;
    try{\Weact\Cms::publicStories($limit,$offset);}catch(DomainException $expected){$rejected=true;}
    check($rejected && $postQueries===[],'Invalid CMS pagination must refuse before query');
}

// Preview requires the content capability, per-post permission, exact ID and nonce.
$queryResults=[new WP_Post(['post_status'=>'draft'])];
$_GET=['weact_preview'=>'1','weact_preview_nonce'=>'synthetic-cms-nonce'];$nonceValid=true;
foreach([[],['edit_post'=>true],['edit_weact_contents'=>true]]as$permissions){
    $caps=$permissions;check(\Weact\Cms::story($uuid,true)===null,'Unauthorized CMS draft preview leaked');
}
$caps=['edit_weact_contents'=>true,'edit_post'=>true];
$nonceValid=false;check(\Weact\Cms::story($uuid,true)===null,'Invalid CMS preview nonce accepted');
$nonceValid=true;$_GET['weact_preview']='2';check(\Weact\Cms::story($uuid,true)===null,'Preview nonce must be bound to the requested post');
$_GET['weact_preview']='1';
check(\Weact\Cms::story($uuid,true)===$queryResults[0],'Authorized signed draft preview unavailable');
$autosaves[1]=new WP_Post(['post_title'=>'Synthetic autosaved title','post_content'=>'Synthetic autosaved body','post_excerpt'=>'Synthetic autosaved excerpt']);
$preview=\Weact\Cms::story($uuid,true);
check($preview->post_title==='Synthetic autosaved title' && $preview->post_content==='Synthetic autosaved body','Authorized preview must show latest own autosave');
check($queryResults[0]->post_title==='Synthetic CMS title','Preview must not mutate canonical native post');
$autosaves=[];$_GET=[];
check(\Weact\Cms::story($uuid,true)===null,'CMS preview must not rely on login alone');
$immutable=$metas['weact_story']['_weact_public_id'];
check(($immutable['show_in_rest']??true)===false,'Public UUID must not be an editable native REST field');
check(call_user_func($immutable['auth_callback'],false,'_weact_public_id',1,17,'edit_post_meta',[])===false,'Even authorized editors cannot rewrite the legacy UUID');
$kind=$metas['weact_story']['_weact_content_kind'];
check($kind['show_in_rest']['schema']['enum']===['story','notice','report'],'Native content kind vocabulary changed');
check(call_user_func($kind['auth_callback'],false,'_weact_content_kind',1,17,'edit_post_meta',[])===true,'Authorized operator content metadata must be editable');
foreach(['administrator','weact_operator']as$role){
    check($roles[$role]->has_cap('edit_weact_contents') && $roles[$role]->has_cap('publish_weact_contents'),'Native CMS roles need content edit and publish caps');
}
check(!$roles['editor']->has_cap('edit_weact_contents'),'Unrelated roles must not gain CMS permissions');

// WordPress saves keep the legacy read-model UUID and slug, then fail closed
// if an attempted hiding update cannot be written.
if(!defined('ARRAY_A'))define('ARRAY_A','ARRAY_A');
final class CmsDb
{
    public string $prefix='cms_test_';
    public string $last_error='';
    public ?array $row=['id'=>'5','version'=>'9','slug'=>'legacy-story-slug'];
    public array $writes=[];
    public bool $failOnce=false;
    public function prepare($sql,...$args){return$sql;}
    public function get_row($sql,$format){return$this->row;}
    public function update($table,$data,$where){
        $this->writes[]=compact('table','data','where');
        if($this->failOnce){$this->failOnce=false;return false;}
        $this->row=array_replace($this->row??[],$data);return 1;
    }
    public function insert($table,$data){$this->writes[]=compact('table','data');$this->row=$data;return 1;}
}
$wpdb=new CmsDb();$postMeta[1]=['_weact_public_id'=>$uuid,'_weact_content_kind'=>'notice'];
$post=new WP_Post(['post_title'=>'Edited native title','post_content'=>'Edited native body','post_excerpt'=>'Edited excerpt']);
\Weact\Cms::syncPost(1,$post,true);$write=$wpdb->writes[0];
check($write['table']==='cms_test_weact_contents' && $write['where']===['id'=>'5'],'Native save must update its domain read model');
check($write['data']['public_id']===$uuid && $write['data']['slug']==='legacy-story-slug','Native edits must preserve legacy UUID and slug');
check($write['data']['title']==='Edited native title' && $write['data']['body_html']==='Edited native body','Native title/body edits must synchronize');
check($write['data']['kind']==='notice' && $write['data']['publication_status']==='published' && $write['data']['version']===10,'Native content kind/publication/version must synchronize');
$wpdb=new CmsDb();$postMeta[1]['_weact_board_tab']='press';
\Weact\Cms::syncPost(1,$post,true);
check($wpdb->writes[0]['data']['kind']==='story','Explicit board category must synchronize its compatible domain kind');
unset($postMeta[1]['_weact_board_tab']);
$wpdb=new CmsDb();$wpdb->failOnce=true;$post->post_status='draft';
\Weact\Cms::syncPost(1,$post,true);
check(count($wpdb->writes)===2 && $wpdb->writes[1]['data']['publication_status']==='hidden','Failed native hiding edit must fail closed');
check(($options['weact_cms_sync_error']??false)===true,'Failed native sync must flag operator-visible error');
$wpdb=new CmsDb();$wpdb->row=null;$postMeta[2]=[];$post=new WP_Post(['ID'=>2]);
\Weact\Cms::syncPost(2,$post,false);
check($postMeta[2]['_weact_public_id']==='77777777-7777-4777-8777-777777777777','New native story needs a stable generated UUID');
check($wpdb->writes[0]['data']['version']===1 && !isset($options['weact_cms_sync_error']),'New native story creates its public read model');
$wpdb=new CmsDb();\Weact\Cms::syncPost(1,new WP_Post(['post_type'=>'post']),true);
check($wpdb->writes===[],'Unrelated WordPress posts must not sync into WEACT content');

// Test native REST response wiring independently from CmsMedia's processor/
// storage suite: the media double binds only the fixture's saved image ID.
eval(<<<'PHP'
namespace Weact;
final class CmsMedia {
    public static array $renderCalls=[];
    public static array $editorCalls=[];
    public static function renderBody(string $html,int $id,bool $preview=false): string {
        self::$renderCalls[]=[$html,$id,$preview];
        return preg_replace_callback('~/cms-media/0/([0-9]+)/~',static fn($m)=>$m[1]==='7'?'/cms-media/'.$id.'/7/':'',$html);
    }
    public static function editorContent(string $raw,int $id): string {
        self::$editorCalls[]=[$raw,$id];return $raw.'<!-- transient editor nonce -->';
    }
}
PHP);
final class CmsRestResponse {
    public function __construct(private array $data){}
    public function get_data(): array{return $this->data;}
    public function set_data(array $data): void{$this->data=$data;}
}
final class CmsRestRequest {
    public function __construct(private string $context='view',private string $nonce='',private bool $queryNonce=false){}
    public function get_header(string $name): string{return $name==='x_wp_nonce' && !$this->queryNonce?$this->nonce:'';}
    public function get_param(string $name){return $name==='context'?$this->context:($name==='_wpnonce' && $this->queryNonce?$this->nonce:null);}
}
$rendered='<figure><img src="https://example.test/wp-json/weact/v1/cms-media/0/7/fixture.webp"></figure>';
$restData=['content'=>['rendered'=>$rendered,'raw'=>'<!-- wp:image {"id":7} -->'.$rendered.'<!-- /wp:image -->'],'title'=>['rendered'=>'unchanged']];
foreach(['weact_page','weact_story']as$type){
    $post=new WP_Post(['ID'=>42,'post_type'=>$type,'post_content'=>$restData['content']['raw']]);$callback=$filters['rest_prepare_'.$type][0][0];
    $caps=[];$restNonceValid=false;\Weact\CmsMedia::$renderCalls=[];\Weact\CmsMedia::$editorCalls=[];
    $result=$callback(new CmsRestResponse($restData),$post,new CmsRestRequest());$data=$result->get_data();
    check(str_contains($data['content']['rendered'],'/cms-media/42/7/') && !str_contains($data['content']['rendered'],'/cms-media/0/'),'Native public REST HTML must bind the authorized saved attachment owner');
    check($data['content']['raw']===$restData['content']['raw'] && $data['title']===$restData['title'],'Public REST normalization must preserve raw content and other fields');
    check(count(\Weact\CmsMedia::$renderCalls)===1 && \Weact\CmsMedia::$renderCalls[0][2]===false && \Weact\CmsMedia::$editorCalls===[],'Public native HTML must use public media binding only');
    foreach(['draft','private','pending','future','trash']as$status){
        $post->post_status=$status;\Weact\CmsMedia::$renderCalls=[];
        $result=$callback(new CmsRestResponse($restData),$post,new CmsRestRequest());
        check(\Weact\CmsMedia::$renderCalls===[] && $result->get_data()===$restData,'REST normalization must not authorize hidden native content');
    }
    $post->post_status='publish';
    foreach([['post_password','protected'],['post_date_gmt','2999-01-01 00:00:00']]as[$key,$value]){
        $old=$post->$key;$post->$key=$value;\Weact\CmsMedia::$renderCalls=[];$callback(new CmsRestResponse($restData),$post,new CmsRestRequest());
        check(\Weact\CmsMedia::$renderCalls===[],'Password/future native HTML must not gain public media URLs');$post->$key=$old;
    }
    $post->post_status='draft';
    foreach([[[],true], [['edit_weact_contents'=>true],true], [['edit_weact_contents'=>true,'edit_post'=>true],false]]as[$permissions,$nonceOK]){
        $caps=$permissions;$restNonceValid=$nonceOK;\Weact\CmsMedia::$editorCalls=[];
        $result=$callback(new CmsRestResponse($restData),$post,new CmsRestRequest('edit','synthetic-rest-nonce'));
        check(\Weact\CmsMedia::$editorCalls===[] && $result->get_data()===$restData,'Editor raw normalization must retain both capabilities and nonce requirements');
    }
    $caps=['edit_weact_contents'=>true,'edit_post'=>true];$restNonceValid=true;
    foreach([false,true]as$queryNonce){\Weact\CmsMedia::$editorCalls=[];\Weact\CmsMedia::$renderCalls=[];
        $result=$callback(new CmsRestResponse($restData),$post,new CmsRestRequest('edit','synthetic-rest-nonce',$queryNonce));
        check(count(\Weact\CmsMedia::$editorCalls)===1 && str_contains($result->get_data()['content']['raw'],'transient editor nonce'),'Authorized editor raw runtime conversion changed');
        check(\Weact\CmsMedia::$renderCalls===[] && $result->get_data()['content']['rendered']===$rendered,'Draft editor rendered HTML must not gain public binding');
    }
    $post->post_status='publish';\Weact\CmsMedia::$editorCalls=[];\Weact\CmsMedia::$renderCalls=[];
    $result=$callback(new CmsRestResponse($restData),$post,new CmsRestRequest('edit','synthetic-rest-nonce'));
    check(count(\Weact\CmsMedia::$editorCalls)===1 && count(\Weact\CmsMedia::$renderCalls)===1 && \Weact\CmsMedia::$renderCalls[0][2]===false,'Published edit response must preserve raw runtime preview and public rendered media');
    $withoutRendered=['content'=>['raw'=>'unchanged']];$result=$callback(new CmsRestResponse($withoutRendered),$post,new CmsRestRequest());
    check($result->get_data()===$withoutRendered,'Sparse REST fields must remain sparse');
}

echo "CMS contract assertions passed: $assertions\n";
