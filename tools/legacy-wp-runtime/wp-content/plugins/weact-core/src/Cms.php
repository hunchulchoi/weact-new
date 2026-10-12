<?php
declare(strict_types=1);
namespace Weact;

/** Native WordPress content is canonical; domain contents remain a public read model. */
final class Cms
{
    public const TYPES=['weact_page','weact_story'];
    public const PAGE_KEYS=['about','volunteer','donate','stories'];
    public const BLOCKS=['core/paragraph','core/heading','core/image','core/gallery','core/table',
        'core/list','core/list-item','core/quote','core/pullquote','core/buttons','core/button',
        'core/separator','core/spacer','core/group','core/columns','core/column','core/cover','core/media-text'];

    public static function register(): void
    {
        add_action('init',[self::class,'registerTypes']);
        add_action('init',[self::class,'grantRoles'],20);
        add_action('save_post',[self::class,'syncPost'],30,3);
        add_action('before_delete_post',[self::class,'removeProjection'],10,2);
        add_filter('post_type_link',static fn($url,$post)=>in_array($post->post_type,self::TYPES,true)?self::link($post):$url,10,2);
        add_filter('preview_post_link',[self::class,'previewLink'],10,2);
        add_filter('allowed_block_types_all',static function($allowed,$context){
            return isset($context->post) && in_array($context->post->post_type,self::TYPES,true)?self::BLOCKS:$allowed;
        },10,2);
        foreach(self::TYPES as$type){
            add_filter('rest_pre_insert_'.$type,[self::class,'validateBlocks'],10,2);
            add_filter('rest_prepare_'.$type,static function($response,$post,$request){
                if(!class_exists(CmsMedia::class))return $response;
                $data=$response->get_data();
                if($post->post_type==='weact_story' && isset($data['meta']))$data['meta']['_weact_board_tab']=CmsCategory::category($post);
                if(self::isPublicPost($post) && isset($data['content']['rendered']) && is_string($data['content']['rendered'])){
                    $data['content']['rendered']=CmsMedia::renderBody($data['content']['rendered'],$post->ID,false);
                }
                $nonce=$request->get_header('x_wp_nonce')?:$request->get_param('_wpnonce');
                if($request->get_param('context')==='edit' && self::canManage() && current_user_can('edit_post',$post->ID)
                    && is_string($nonce) && wp_verify_nonce($nonce,'wp_rest')){
                    if(isset($data['content']['raw']))$data['content']['raw']=CmsMedia::editorContent($data['content']['raw'],$post->ID);
                }
                $response->set_data($data);
                return $response;
            },20,3);
            add_action('rest_after_insert_'.$type,static fn($post,$request,$creating)=>self::syncPost($post->ID,$post,!$creating),30,3);
            add_filter('rest_'.$type.'_query',static function($args,$request){
                if(!self::canManage())$args['has_password']=false;return $args;
            },10,2);
        }
        add_filter('rest_pre_dispatch',static function($result,$server,$request){
            if($request->get_method()!=='GET' || !preg_match('#^/wp/v2/weact-(?:pages|stories)/([1-9][0-9]*)$#D',$request->get_route(),$match))return $result;
            $post=get_post((int)$match[1]);
            if(!self::isPublicPost($post) && !(self::canManage() && current_user_can('edit_post',(int)$match[1])))
                return new \WP_Error('weact_cms_missing','찾을 수 없습니다.',['status'=>404]);
            return $result;
        },10,3);
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/manage/cms/(?P<id>[1-9][0-9]*)/preview',[
                'methods'=>'GET','permission_callback'=>static fn($r)=>self::canManage() && current_user_can('edit_post',(int)$r->get_url_params()['id']),
                'callback'=>static function($r){
                    $post=get_post((int)$r->get_url_params()['id']);
                    if(!$post || !in_array($post->post_type,self::TYPES,true))return new \WP_Error('weact_cms_missing','찾을 수 없습니다.',['status'=>404]);
                    return ['url'=>get_preview_post_link($post)];
                }]);
        });
        // Core's internal preload requests have no REST nonce. Fetch only the
        // editable CMS document over the authenticated REST channel so its
        // transient private image URLs are present when reopening Gutenberg.
        add_filter('block_editor_rest_api_preload_paths',static function($paths,$context){
            if(!isset($context->post) || !in_array($context->post->post_type,self::TYPES,true))return $paths;
            return array_values(array_filter($paths,static function($path){
                $url=is_array($path)?($path[0]??''):$path;
                return !is_string($url) || !preg_match('#^/wp/v2/weact-(?:pages|stories)/[1-9][0-9]*(?:\?|$)#',$url);
            }));
        },10,2);
        add_action('enqueue_block_editor_assets',[self::class,'editorAssets']);
        add_action('admin_notices',static function(){
            if(get_option('weact_cms_sync_error') && self::canManage())echo '<div class="notice notice-error"><p>소식의 공개 화면 반영에 실패했습니다. 글을 다시 저장해 주세요.</p></div>';
        });
    }
    public static function registerTypes(): void
    {
        foreach(['weact_page'=>['페이지 관리','페이지','dashicons-admin-page','weact-pages'],
                 'weact_story'=>['소식·활동 관리','소식','dashicons-megaphone','weact-stories']] as$type=>$labels){
            register_post_type($type,[
                'labels'=>['name'=>$labels[0],'singular_name'=>$labels[1],'add_new_item'=>$labels[1].' 작성',
                    'edit_item'=>$labels[1].' 수정','all_items'=>$labels[0],'not_found'=>'등록된 글이 없습니다.'],
                'public'=>true,'publicly_queryable'=>false,'exclude_from_search'=>false,'show_ui'=>true,
                'show_in_rest'=>true,'rest_base'=>$labels[3],'rewrite'=>false,'has_archive'=>false,
                'menu_icon'=>$labels[2],'menu_position'=>4,'map_meta_cap'=>true,
                'capability_type'=>['weact_content','weact_contents'],
                'supports'=>['title','editor','excerpt','thumbnail','revisions','custom-fields'],
            ]);
            $auth=static fn($allowed,$key,$id)=>self::canManage() && current_user_can('edit_post',(int)$id);
            register_post_meta($type,'_weact_public_id',['type'=>'string','single'=>true,'show_in_rest'=>false,'auth_callback'=>static fn()=>false]);
            register_post_meta($type,'_weact_source_url',['type'=>'string','single'=>true,'show_in_rest'=>true,'auth_callback'=>$auth,'sanitize_callback'=>[self::class,'sourceUrl']]);
            register_post_meta($type,'_weact_source_observed_at',['type'=>'string','single'=>true,'show_in_rest'=>false,'auth_callback'=>$auth]);
        }
        register_post_meta('weact_story','_weact_content_kind',['type'=>'string','single'=>true,
            'default'=>'story','show_in_rest'=>['schema'=>['type'=>'string','enum'=>['story','notice','report']]],
            'auth_callback'=>static fn($allowed,$key,$id)=>self::canManage() && current_user_can('edit_post',(int)$id),
            'sanitize_callback'=>static fn($value)=>in_array($value,['story','notice','report'],true)?$value:'story']);
        register_post_meta('weact_story','_weact_board_tab',['type'=>'string','single'=>true,'default'=>'',
            'show_in_rest'=>['schema'=>['type'=>'string','enum'=>['','rescue','animal_updates','press','notice','report']]],
            'auth_callback'=>static fn($allowed,$key,$id)=>self::canManage() && current_user_can('edit_post',(int)$id),
            'sanitize_callback'=>static fn($value)=>is_string($value) && isset(CmsCategory::TABS[$value]) && $value!=='all'?$value:'']);
    }
    public static function grantRoles(): void
    {
        $caps=['edit_weact_contents','edit_others_weact_contents','edit_private_weact_contents',
            'edit_published_weact_contents','publish_weact_contents','read_private_weact_contents',
            'delete_weact_contents','delete_private_weact_contents','delete_published_weact_contents',
            'delete_others_weact_contents','upload_files'];
        foreach(['administrator','weact_operator'] as$name){
            $role=get_role($name);if(!$role)continue;
            foreach($caps as$cap)if(!$role->has_cap($cap))$role->add_cap($cap);
        }
    }
    public static function canManage(): bool { return current_user_can('edit_weact_contents'); }
    public static function isPublicPost($post): bool
    {
        return $post instanceof \WP_Post && in_array($post->post_type,self::TYPES,true)
            && $post->post_status==='publish' && $post->post_password===''
            && (bool)preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/D',$post->post_date_gmt)
            && $post->post_date_gmt<=gmdate('Y-m-d H:i:s');
    }
    public static function sourceUrl($value): string
    {
        if(!is_string($value) || !filter_var($value,FILTER_VALIDATE_URL))return '';
        $p=parse_url($value);
        return ($p['scheme']??'')==='https' && ($p['host']??'')==='weactkorea.org'
            && !isset($p['user']) && !isset($p['pass']) && !isset($p['port']) && !isset($p['fragment']) ? $value:'';
    }
    public static function validateBlocks($post,$request)
    {
        if(!isset($post->post_content))return $post;
        $valid=static function(array $blocks)use(&$valid): bool{
            foreach($blocks as$block){
                if($block['blockName']!==null && !in_array($block['blockName'],self::BLOCKS,true))return false;
                if(!$valid($block['innerBlocks']??[]))return false;
            }return true;
        };
        if(!$valid(parse_blocks($post->post_content)))return new \WP_Error('weact_cms_blocks','지원되는 글·사진·표 블록으로 작성해 주세요.',['status'=>400]);
        return $post;
    }
    public static function page(string $slug,bool $preview=false): ?\WP_Post
    {
        if(!in_array($slug,self::PAGE_KEYS,true))return null;
        $posts=get_posts(['post_type'=>'weact_page','name'=>$slug,'post_status'=>$preview?'any':'publish','numberposts'=>1,'suppress_filters'=>false]);
        return self::resolve($posts[0]??null,$preview);
    }
    public static function story(string $uuid,bool $preview=false): ?\WP_Post
    {
        if(!preg_match('/^[0-9a-f-]{36}$/D',$uuid))return null;
        $posts=get_posts(['post_type'=>'weact_story','post_status'=>$preview?'any':'publish','numberposts'=>1,
            'meta_key'=>'_weact_public_id','meta_value'=>$uuid,'suppress_filters'=>false]);
        return self::resolve($posts[0]??null,$preview);
    }
    public static function findStory(string $uuid): ?\WP_Post
    {
        if(!preg_match('/^[0-9a-f-]{36}$/D',$uuid))return null;
        $posts=get_posts(['post_type'=>'weact_story','post_status'=>['publish','draft','pending','private','future','trash','auto-draft'],
            'numberposts'=>1,'meta_key'=>'_weact_public_id','meta_value'=>$uuid,'suppress_filters'=>false]);
        return $posts[0]??null;
    }
    public static function projection(\WP_Post $post,bool $includeBody=true): array
    {
        $source=self::sourceUrl(get_post_meta($post->ID,'_weact_source_url',true));
        $published=get_post_meta($post->ID,'_weact_cms_imported',true)?(get_post_meta($post->ID,'_weact_source_published_at',true)?:null):$post->post_date_gmt;
        $row=['public_id'=>(string)get_post_meta($post->ID,'_weact_public_id',true),
            'kind'=>$post->post_type==='weact_story'?CmsCategory::kind(CmsCategory::category($post)):'story','title'=>$post->post_title,
            'summary'=>wp_strip_all_tags($post->post_excerpt),'body_text'=>wp_strip_all_tags($post->post_content),
            'published_at'=>$published,'body_html'=>$includeBody?self::renderBody($post):'',
            'cms_id'=>$post->ID,'modified_at'=>$post->post_modified_gmt??$post->post_date_gmt];
        if($source)$row['source_reference']=['url'=>$source,'observed_at'=>get_post_meta($post->ID,'_weact_source_observed_at',true)?:null];
        if($post->post_type==='weact_story')$row['board_tab']=CmsCategory::category($post);
        return $row;
    }
    /** Optional resolver is internal-only for validated raw bounded snapshots;
     * it must enforce current owner/asset fences. The default public path is unchanged.
     */
    public static function storyImage(\WP_Post $post,string $variant='card_640',?callable $imageResolver=null): ?array
    {
        if(!self::isPublicPost($post) || !class_exists(CmsMedia::class))return null;
        $snapshotResolver=$imageResolver!==null;
        if($snapshotResolver){$post=clone $post;$post->filter='raw';}
        $imageResolver=$imageResolver??static fn(int $id,int $owner,string $name)=>CmsMedia::publicImage($id,$owner,$name);
        $id=(int)get_post_thumbnail_id($snapshotResolver?$post:$post->ID);
        $first=static function(array $blocks)use(&$first):int{
            foreach($blocks as$block){
                $name=$block['blockName']??'';$attrs=$block['attrs']??[];
                if(in_array($name,['core/image','core/cover'],true) && (int)($attrs['id']??0)>0)return (int)$attrs['id'];
                if($name==='core/media-text' && (int)($attrs['mediaId']??0)>0)return (int)$attrs['mediaId'];
                if($name==='core/gallery' && !empty($attrs['ids'][0]))return (int)$attrs['ids'][0];
                $nested=$first($block['innerBlocks']??[]);if($nested)return $nested;
            }
            return 0;
        };
        if($id){$image=$imageResolver($id,(int)$post->ID,$variant);if($image)return $image;}
        $id=$first(parse_blocks($post->post_content));
        return $id?$imageResolver($id,(int)$post->ID,$variant):null;
    }
    public static function publicStories(int $limit=24,int $offset=0,string $kind=''): array
    {
        if($limit<1 || $limit>100 || $offset<0)throw new \DomainException('Invalid CMS pagination');
        $tab=CmsCategory::normalizeTab($kind);
        $args=['post_type'=>'weact_story','post_status'=>'publish','has_password'=>false,
            'date_query'=>[['column'=>'post_date_gmt','after'=>'1000-01-01 00:00:00','before'=>gmdate('Y-m-d H:i:s'),'inclusive'=>true]],
            'numberposts'=>$limit,'offset'=>$offset,'weact_cms_public_order'=>'source-v1','orderby'=>['date'=>'DESC','ID'=>'DESC'],'suppress_filters'=>false];
        if($tab!=='all')$args['post__in']=CmsCategory::matchingIds($tab)?:[0];
        return array_values(array_filter(get_posts($args),[self::class,'isPublicPost']));
    }
    public static function resolve($post,bool $preview=false): ?\WP_Post
    {
        if(!$preview)return self::isPublicPost($post)?$post:null;
        if(!$post instanceof \WP_Post || !in_array($post->post_type,self::TYPES,true) || !self::canManage()
            || !current_user_can('edit_post',$post->ID))return null;
        $id=$_GET['weact_preview']??null;$nonce=$_GET['weact_preview_nonce']??null;
        if(!is_string($id) || !ctype_digit($id) || (int)$id!==$post->ID || !is_string($nonce)
            || !wp_verify_nonce($nonce,'weact_cms_preview_'.$post->ID))return null;
        $autosave=wp_get_post_autosave($post->ID,get_current_user_id());
        if($autosave){$post=clone $post;foreach(['post_title','post_content','post_excerpt']as$key)$post->$key=$autosave->$key;}
        return $post;
    }
    public static function link(\WP_Post $post): string
    {
        if($post->post_type==='weact_page')return in_array($post->post_name,self::PAGE_KEYS,true)
            ? add_query_arg('view',$post->post_name,home_url('/')) : add_query_arg('cms_page',$post->ID,home_url('/'));
        return add_query_arg('content',(string)get_post_meta($post->ID,'_weact_public_id',true),home_url('/'));
    }
    public static function previewLink(string $url,\WP_Post $post): string
    {
        if(!in_array($post->post_type,self::TYPES,true))return $url;
        $params=[];parse_str((string)parse_url($url,PHP_URL_QUERY),$params);
        $params=array_intersect_key($params,array_flip(['preview','preview_id','preview_nonce']));
        return add_query_arg($params+['preview'=>'true','weact_preview'=>$post->ID,
            'weact_preview_nonce'=>wp_create_nonce('weact_cms_preview_'.$post->ID)],self::link($post));
    }
    public static function renderBody(\WP_Post $post): string
    {
        // Do not render arbitrary dynamic plugins, embeds, or shortcode execution.
        $clean=static function(array $blocks)use(&$clean): array{
            $out=[];foreach($blocks as$block){
                if($block['blockName']!==null && !in_array($block['blockName'],self::BLOCKS,true))continue;
                $block['innerBlocks']=$clean($block['innerBlocks']??[]);$out[]=$block;
            }return $out;
        };
        $html=do_blocks(serialize_blocks($clean(parse_blocks($post->post_content))));
        $html=wp_kses_post($html);
        $preview=isset($_GET['weact_preview'],$_GET['weact_preview_nonce'])
            && is_string($_GET['weact_preview']) && (int)$_GET['weact_preview']===$post->ID
            && is_string($_GET['weact_preview_nonce']) && self::canManage() && current_user_can('edit_post',$post->ID)
            && wp_verify_nonce($_GET['weact_preview_nonce'],'weact_cms_preview_'.$post->ID);
        return class_exists(CmsMedia::class)?CmsMedia::renderBody($html,$post->ID,(bool)$preview):$html;
    }
    public static function syncPost(int $id,\WP_Post $post,bool $update,bool $strict=false): void
    {
        if(!in_array($post->post_type,self::TYPES,true) || wp_is_post_revision($id) || wp_is_post_autosave($id))return;
        $uuid=get_post_meta($id,'_weact_public_id',true);
        if(!$uuid){$uuid=wp_generate_uuid4();update_post_meta($id,'_weact_public_id',$uuid);}
        if($post->post_type!=='weact_story' || $post->post_status==='auto-draft')return;
        global $wpdb;
        $table=$wpdb->prefix.'weact_contents';
        $row=$wpdb->get_row($wpdb->prepare("SELECT id,version,slug FROM $table WHERE public_id=%s",$uuid),ARRAY_A);
        $kind=CmsCategory::kind(CmsCategory::category($post));
        $data=['public_id'=>$uuid,'kind'=>in_array($kind,['story','notice','report'],true)?$kind:'story',
            'slug'=>$row['slug']??'cms-'.$uuid,'title'=>$post->post_title,'body_html'=>wp_kses_post($post->post_content),
            'summary'=>wp_strip_all_tags($post->post_excerpt),
            'publication_status'=>self::isPublicPost($post)?'published':($post->post_status==='trash'?'archived':'draft'),
            'source_published_at'=>get_post_meta($id,'_weact_cms_imported',true)?(get_post_meta($id,'_weact_source_published_at',true)?:null):($post->post_date_gmt==='0000-00-00 00:00:00'?null:$post->post_date_gmt),
            'author_ref'=>'wp:'.$post->post_author,'updated_at'=>gmdate('Y-m-d H:i:s'),'deleted_at'=>null,
            'version'=>$row?(int)$row['version']+1:1];
        // Scheduled publishing/REST meta changes are both synchronized again below.
        $result=$row?$wpdb->update($table,$data,['id'=>$row['id']]):$wpdb->insert($table,$data);
        if($result===false){
            if($strict)throw new \RuntimeException('CMS projection write failed');
            // Fail closed: an old public projection must not survive a hiding edit.
            if($row)$wpdb->update($table,['publication_status'=>'hidden'],['id'=>$row['id']]);
            update_option('weact_cms_sync_error',true,false);
        }elseif(!$strict){delete_option('weact_cms_sync_error');}
    }
    public static function removeProjection(int $id,$post): void
    {
        if(!$post instanceof \WP_Post || $post->post_type!=='weact_story')return;
        $uuid=get_post_meta($id,'_weact_public_id',true);if(!$uuid)return;
        global $wpdb;$wpdb->update($wpdb->prefix.'weact_contents',[
            'publication_status'=>'archived','deleted_at'=>gmdate('Y-m-d H:i:s')],['public_id'=>$uuid]);
    }
    public static function editorAssets(): void
    {
        $screen=get_current_screen();if(!$screen || !in_array($screen->post_type,self::TYPES,true))return;
        $file=dirname(__DIR__).'/assets/cms-editor.js';
        wp_enqueue_script('weact-cms-editor',plugins_url('assets/cms-editor.js',dirname(__DIR__).'/weact-core.php'),
            ['wp-plugins','wp-edit-post','wp-element','wp-components','wp-data'],hash_file('sha256',$file),true);
    }
}
