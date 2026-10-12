<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchQueryPlan.php';
require_once __DIR__.'/NativeNoriTransport.php';
/** Nori prepares Korean stems; Relevanssi stores and ranks native public CMS text. */
final class CmsSearch
{
    private static ?self $singleton=null,$activeIndexer=null,$activeQuery=null;
    private bool $sqlFailed=false;private ?\WP_Post $plan=null;private string $preparedDigest='';
    private ?Nori $nori;private bool $querying=false,$indexing=false;private string $mode='results';private array $verified=[];
    public function __construct(?Nori $nori=null){$this->nori=$nori;}
    public static function service(): self{return self::$singleton??=new self();}
    public static function register(): void
    {
        $self=self::service();
        add_action('plugins_loaded',static function()use($self){
            // Managed indexing preflights the analyzer before Relevanssi deletes old terms.
            remove_action('wp_after_insert_post','relevanssi_insert_edit',99);
            remove_action('wp_insert_post','relevanssi_insert_edit',99);
            remove_action('add_attachment','relevanssi_insert_edit',12);
            remove_action('edit_attachment','relevanssi_insert_edit');
            remove_action('transition_post_status','relevanssi_update_child_posts',99);
            foreach(['comment_post','edit_comment','trashed_comment','deleted_comment']as$hook)remove_action($hook,'relevanssi_index_comment');
        },20);
        add_action('wp_after_insert_post',[$self,'enqueue'],100,4);
        add_action('weact_search_index_post',[$self,'runQueued'],10,2);
        add_filter('relevanssi_do_not_index',[$self,'doNotIndex'],100,3);
        add_filter('relevanssi_post_to_index',[$self,'postToIndex'],100,2);
        add_filter('relevanssi_post_ok',[$self,'postOk'],100,2);
        foreach(self::options()as$name=>$value)add_filter('pre_option_'.$name,static fn($pre)=>$value);
        add_filter('pre_option_relevanssi_fuzzy',static fn($pre)=>self::$activeQuery!==null?(self::$activeQuery->mode==='suggest'?'always':'sometimes'):$pre);
        add_filter('relevanssi_fuzzy_query',static fn($sql)=>self::$activeQuery!==null && self::$activeQuery->mode==='suggest'?"relevanssi.term LIKE '#term#%' ":$sql);
        add_action('rest_api_init',static function()use($self){register_rest_route('weact/v1','/search',['methods'=>'GET','permission_callback'=>'__return_true','callback'=>[$self,'rest']]);});
    }
    public static function options(): array
    {
        return ['relevanssi_index_post_types'=>Cms::TYPES,'relevanssi_min_word_length'=>2,
            'relevanssi_index_comments'=>'none','relevanssi_index_author'=>'off','relevanssi_index_taxonomies_list'=>[],
            'relevanssi_index_fields'=>'','relevanssi_index_excerpt'=>'on','relevanssi_expand_shortcodes'=>'off',
            'relevanssi_title_boost'=>6,'relevanssi_implicit_operator'=>'AND','relevanssi_disable_or_fallback'=>'on',
            'relevanssi_throttle'=>'on','relevanssi_throttle_limit'=>1000,'relevanssi_log_queries'=>'off',
            'relevanssi_excerpts'=>'off','relevanssi_hilite_title'=>'off'];
    }
    private function analyzer(): Nori
    {
        if($this->nori!==null)return $this->nori;
        $endpoint=getenv('WEACT_SEARCH_ENDPOINT')?:'';$origin=$endpoint;
        // Preserve the existing normal HTTPS root '/' configuration while
        // retaining the transport's canonical origin and exact HTTP allowlist.
        if(str_starts_with($endpoint,'https://') && str_ends_with($endpoint,'/') && parse_url($endpoint,PHP_URL_PATH)==='/')$origin=substr($endpoint,0,-1);
        $stageHttp=function_exists('wp_get_environment_type') && wp_get_environment_type()==='staging' && getenv('WEACT_ALLOW_STAGE_HTTP')==='1';
        return $this->nori=new Nori($endpoint,new NativeNoriTransport($origin,null,$stageHttp));
    }
    public static function label(\WP_Post $p): string
    {
        return $p->post_type==='weact_page'?'위액트 안내':(CmsCategory::TABS[CmsCategory::category($p)]??'활동 소식');
    }
    public static function digest(\WP_Post $p): string
    {
        return hash('sha256',wp_json_encode([$p->ID,$p->post_type,$p->post_status,$p->post_password,$p->post_date_gmt,
            $p->post_modified_gmt,$p->post_author,$p->post_name,$p->post_title,$p->post_excerpt,$p->post_content,
            get_post_meta($p->ID,'_weact_public_id',true),self::label($p)]));
    }
    private static function fresh(int $id): ?\WP_Post
    {
        clean_post_cache($id);wp_cache_delete($id,'post_meta');$p=get_post($id);return $p instanceof \WP_Post?$p:null;
    }
    public function doNotIndex($blocked,$id,$post): bool{return (bool)$blocked || self::$activeIndexer===null || !Cms::isPublicPost($post);}
    public function postToIndex($post,$context=null)
    {
        $owner=self::$activeIndexer;
        if($owner===null)return $post;
        if(!$post instanceof \WP_Post || !$owner->plan || $owner->plan->ID!==$post->ID
            || !Cms::isPublicPost($post) || self::digest($post)!==$owner->preparedDigest)throw new \RuntimeException('Search index changed');
        return clone $owner->plan;
    }
    private function current(int $id): ?\WP_Post
    {
        $p=self::fresh($id);if(!Cms::isPublicPost($p))return null;
        $uuid=get_post_meta($id,'_weact_public_id',true);
        if($p->post_type==='weact_story' && (!is_string($uuid) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$uuid)))return null;
        $digest=get_post_meta($id,'_weact_search_digest',true);
        return is_string($digest) && hash_equals(self::digest($p),$digest)?$p:null;
    }
    private function primeCandidates(): void
    {
        if(!function_exists('update_meta_cache'))return; // Minimal offline WordPress model.
        $posts=get_posts(['post_type'=>Cms::TYPES,'post_status'=>'publish','numberposts'=>-1,'orderby'=>'ID',
            'cache_results'=>false,'update_post_meta_cache'=>false,'update_post_term_cache'=>false,'suppress_filters'=>true]);
        global $wpdb,$relevanssi_post_array;if($wpdb->last_error)throw new \RuntimeException('Search index unavailable');
        $ids=array_map(static fn($p)=>(int)$p->ID,$posts);
        foreach($ids as$id)wp_cache_delete($id,'post_meta');
        update_meta_cache('post',$ids);
        if($wpdb->last_error)throw new \RuntimeException('Search index unavailable');
        foreach($posts as$post){
            $id=(int)$post->ID;$relevanssi_post_array[$id]=$post;
            $relevanssi_post_array[get_current_blog_id().'|'.$id]=$post;wp_cache_set($id,$post,'posts');
            $uuid=get_post_meta($id,'_weact_public_id',true);$digest=get_post_meta($id,'_weact_search_digest',true);
            $validUuid=$post->post_type!=='weact_story' || (is_string($uuid) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$uuid));
            $this->verified[$id]=Cms::isPublicPost($post) && $validUuid && is_string($digest) && hash_equals(self::digest($post),$digest);
        }
    }
    public function postOk($allowed,$id): bool
    {
        if(!$allowed)return false;if(!$this->querying)return (bool)$allowed;$id=(int)$id;
        if(!array_key_exists($id,$this->verified))$this->verified[$id]=$this->current($id)!==null;return $this->verified[$id];
    }
    private static function plain(string $text): string
    {
        return trim((string)preg_replace('/\s+/u',' ',html_entity_decode(wp_strip_all_tags(strip_shortcodes($text)),ENT_QUOTES|ENT_HTML5,'UTF-8')));
    }
    private function documentTokens(string $text): string
    {
        $text=self::plain($text);if(strlen($text)>262144)throw new \DomainException('Search document limit');$tokens=[];
        while($text!==''){
            $chunk=mb_strcut($text,0,24000,'UTF-8');$remaining=substr($text,strlen($chunk));
            if($remaining!=='' && ($space=strrpos($chunk,' '))!==false && $space>12000){$remaining=substr($chunk,$space+1).$remaining;$chunk=substr($chunk,0,$space);}
            $tokens=array_merge($tokens,$this->analyzer()->tokens($chunk));$text=$remaining;
        }
        return implode(' ',$tokens);
    }
    public function enqueue($id,$post,$update=null,$previous=null): void
    {
        if(!$post instanceof \WP_Post || !in_array($post->post_type,Cms::TYPES,true))return;$id=(int)$id;
        if(!Cms::isPublicPost($post)){
            delete_post_meta($id,'_weact_search_digest');delete_post_meta($id,'_weact_search_pending');
            wp_clear_scheduled_hook('weact_search_index_post',[$id,0]);
            if(function_exists('relevanssi_remove_doc'))relevanssi_remove_doc($id);return;
        }
        if(get_post_meta($id,'_weact_search_digest',true)===self::digest($post))return;
        update_post_meta($id,'_weact_search_pending','1');
        if(!wp_next_scheduled('weact_search_index_post',[$id,0]))wp_schedule_single_event(time()+1,'weact_search_index_post',[$id,0]);
    }
    public function index(int $id,bool $force=false): bool
    {
        if(!function_exists('relevanssi_index_doc'))throw new \RuntimeException('Search index unavailable');
        $post=self::fresh($id);if(!Cms::isPublicPost($post)){
            if(!function_exists('relevanssi_remove_doc'))throw new \RuntimeException('Search index unavailable');
            $digest=$post instanceof \WP_Post?self::digest($post):null;
            $token=self::acquireLock($id);if($token===null)return false;
            try{
                $latest=self::fresh($id);
                if(Cms::isPublicPost($latest) || ($latest instanceof \WP_Post?self::digest($latest):null)!==$digest)return false;
                $this->sqlFailed=false;add_filter('query',[$this,'observeSql'],PHP_INT_MAX);global $wpdb;$wpdb->last_error='';
                relevanssi_remove_doc($id);
                if($this->sqlFailed || $wpdb->last_error)throw new \RuntimeException('Search index unavailable');
                delete_post_meta($id,'_weact_search_digest');delete_post_meta($id,'_weact_search_pending');
                $latest=self::fresh($id);
                if(Cms::isPublicPost($latest) || ($latest instanceof \WP_Post?self::digest($latest):null)!==$digest)return false;
                if(get_post_meta($id,'_weact_search_digest',true)!=='' || get_post_meta($id,'_weact_search_pending',true)!=='' || $this->sqlFailed || $wpdb->last_error)throw new \RuntimeException('Search index unavailable');
                return true;
            }finally{remove_filter('query',[$this,'observeSql'],PHP_INT_MAX);self::releaseLock($id,$token);}
        }
        $digest=self::digest($post);
        if(!$force && get_post_meta($id,'_weact_search_digest',true)===$digest){
            $token=self::acquireLock($id);if($token===null)return false;
            try{
                $this->sqlFailed=false;add_filter('query',[$this,'observeSql'],PHP_INT_MAX);
                return $this->matchedCompletion($id,$digest);
            }finally{remove_filter('query',[$this,'observeSql'],PHP_INT_MAX);self::releaseLock($id,$token);}
        }
        // Remote analysis completes before the first index DELETE. Stored post text is untouched.
        $plan=clone $post;$plan->post_title=$this->documentTokens($post->post_title);
        $plan->post_excerpt=$this->documentTokens($post->post_excerpt);
        $plan->post_content=$this->documentTokens($post->post_content.' '.self::label($post));
        $latest=self::fresh($id);if(!Cms::isPublicPost($latest) || self::digest($latest)!==$digest)return false;
        $token=self::acquireLock($id);if($token===null)return false;
        try{
            $latest=self::fresh($id);if(!Cms::isPublicPost($latest) || self::digest($latest)!==$digest)return false;
            $this->sqlFailed=false;add_filter('query',[$this,'observeSql'],PHP_INT_MAX);
            // A concurrent normal worker may have completed while we analyzed.
            // Its acknowledged digest must never be destroyed by redundant DML.
            if(!$force && get_post_meta($id,'_weact_search_digest',true)===$digest)return $this->matchedCompletion($id,$digest);
            delete_post_meta($id,'_weact_search_digest');
            if(get_post_meta($id,'_weact_search_digest',true)!=='' || $this->sqlFailed)throw new \RuntimeException('Search index unavailable');
            $this->plan=$plan;$this->preparedDigest=$digest;$this->indexing=true;self::$activeIndexer=$this;global $wpdb;$n=relevanssi_index_doc($plan,true,'',true);
            if(!is_int($n) || $n<0 || $this->sqlFailed || $wpdb->last_error)throw new \RuntimeException('Search index unavailable');
            $latest=self::fresh($id);if(!Cms::isPublicPost($latest) || self::digest($latest)!==$digest)return false;
            update_post_meta($id,'_weact_search_digest',$digest);delete_post_meta($id,'_weact_search_pending');
            if(get_post_meta($id,'_weact_search_digest',true)!==$digest || $this->sqlFailed || $wpdb->last_error)throw new \RuntimeException('Search index unavailable');return true;
        }finally{
            remove_filter('query',[$this,'observeSql'],PHP_INT_MAX);$this->indexing=false;self::$activeIndexer=null;$this->plan=null;$this->preparedDigest='';self::releaseLock($id,$token);
        }
    }
    /** Caller holds the shared lock; even no-op acknowledgement must fence removals. */
    private function matchedCompletion(int $id,string $digest): bool
    {
        $latest=self::fresh($id);
        if(!Cms::isPublicPost($latest) || self::digest($latest)!==$digest || get_post_meta($id,'_weact_search_digest',true)!==$digest)return false;
        delete_post_meta($id,'_weact_search_pending');
        $latest=self::fresh($id);if(!Cms::isPublicPost($latest) || self::digest($latest)!==$digest)return false;
        global $wpdb;
        if(get_post_meta($id,'_weact_search_digest',true)!==$digest || get_post_meta($id,'_weact_search_pending',true)!=='' || $this->sqlFailed || $wpdb->last_error)throw new \RuntimeException('Search index unavailable');
        return true;
    }
    private static function acquireLock(int $id): ?string
    {
        $lock='weact_search_lock_'.$id;$token=wp_generate_uuid4();
        if(!add_option($lock,['token'=>$token,'expires'=>time()+120],'',false)){
            $old=get_option($lock);global $wpdb;
            if(!is_array($old) || !is_int($old['expires']??null) || $old['expires']>=time())return null;
            $changed=$wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE BINARY option_name=%s AND BINARY option_value=%s",$lock,maybe_serialize($old)));
            if($changed!==1)return null;wp_cache_delete($lock,'options');
            if(!add_option($lock,['token'=>$token,'expires'=>time()+120],'',false))return null;
        }
        return $token;
    }
    private static function releaseLock(int $id,string $token): void
    {
        $lock='weact_search_lock_'.$id;$value=get_option($lock);
        if(!is_array($value) || ($value['token']??null)!==$token)return;
        global $wpdb;
        $wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE BINARY option_name=%s AND BINARY option_value=%s",$lock,maybe_serialize($value)));
        wp_cache_delete($lock,'options');
    }
    public function observeSql($query)
    {
        global $wpdb;if($wpdb->last_error)$this->sqlFailed=true;return $query;
    }
    public function runQueued($id,$attempt=0): void
    {
        try{if($this->index((int)$id))return;}catch(\Throwable $e){}
        if(Cms::isPublicPost(self::fresh((int)$id)) && (int)$attempt<3){$args=[(int)$id,(int)$attempt+1];
            if(!wp_next_scheduled('weact_search_index_post',$args))wp_schedule_single_event(time()+[15,60,300][(int)$attempt],'weact_search_index_post',$args);
        }
    }
    public function search($value,int $page=1,string $mode='results'): array
    {
        // Preserve validation-before-configuration/index errors. The planner
        // also validates its standalone callers, but owns all term preparation.
        $value=SearchText::query($value);if($page<1 || $page>1000 || !in_array($mode,['results','suggest'],true))throw new \DomainException('Invalid search page');
        if(!function_exists('relevanssi_do_query'))throw new \RuntimeException('Search index unavailable');
        $plan=(new NativeSearchQueryPlan($this->analyzer()))->prepare($value,$page,$mode);
        $value=$plan['query'];$terms=$plan['terms'];$limit=$plan['limit'];
        $result=['query'=>$value,'items'=>[],'page'=>$page,'has_more'=>false,'terms'=>$terms];if(!$terms)return $result;
        $query=new \WP_Query();$query->parse_query(['s'=>implode(' ',$terms),'post_type'=>Cms::TYPES,'post_status'=>'publish',
            'has_password'=>false,'fields'=>'ids','posts_per_page'=>$limit,'paged'=>intdiv($plan['offset'],$limit)+1,'_weact_public_search'=>true]);
        $this->querying=true;self::$activeQuery=$this;$this->mode=$mode;$this->verified=[];
        // Also install the instance fence for explicitly constructed CLI/test services.
        add_filter('relevanssi_post_ok',[$this,'postOk'],100,2);
        try{$this->primeCandidates();relevanssi_do_query($query);global $wpdb;if($wpdb->last_error)throw new \RuntimeException('Search index unavailable');}
        finally{$this->querying=false;self::$activeQuery=null;remove_filter('relevanssi_post_ok',[$this,'postOk'],100);}
        $result['has_more']=(int)$query->found_posts>$plan['offset']+$limit;
        foreach(array_slice($query->posts,0,$limit)as$hit){$id=$hit instanceof \WP_Post?(int)$hit->ID:(int)$hit;$post=$this->current($id);if(!$post)continue;
            $title=self::plain($post->post_title);$excerpt=SearchText::excerpt(self::plain($post->post_excerpt.' '.$post->post_content),$terms);
            $result['items'][]=['title'=>$title,'excerpt'=>$excerpt,'label'=>self::label($post),'url'=>Cms::link($post),
                'title_html'=>SearchText::highlight($title,$terms),'excerpt_html'=>SearchText::highlight($excerpt,$terms)];
        }
        return $result;
    }
    public function rest($request)
    {
        nocache_headers();$value=$request->get_param('q');$rawPage=$request->get_param('page')??'1';$mode=$request->get_param('mode')??'suggest';
        if(!is_string($rawPage) || !preg_match('/^[1-9][0-9]{0,3}$/D',$rawPage) || !is_string($mode))return new \WP_Error('weact_search_query','검색어와 페이지를 확인해 주세요.',['status'=>400]);
        try{$result=$this->search($value,(int)$rawPage,$mode);$response=new \WP_REST_Response($result);
            $response->header('Cache-Control','private, no-store');$response->header('X-Content-Type-Options','nosniff');return $response;
        }catch(\DomainException $e){return new \WP_Error('weact_search_query','120자 이내의 검색어를 입력해 주세요.',['status'=>400]);}
        catch(\Throwable $e){return new \WP_Error('weact_search_unavailable','검색을 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.',['status'=>503]);}
    }
}
