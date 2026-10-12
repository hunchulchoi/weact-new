<?php
declare(strict_types=1);
namespace Weact;
/** Private workspace read models use the same menu policy as native CMS editing. */
final class ClientCms
{
    public static function register(): void
    {
        add_action('rest_api_init',static function(){
            foreach(['workspace'=>[self::class,'workspace'],'cms-items'=>[self::class,'items']]as$route=>$callback)
                register_rest_route('weact/v1','/manage/'.$route,['methods'=>'GET','permission_callback'=>[self::class,'permission'],'callback'=>$callback]);
        });
        add_filter('weact_cms_editor_context',[self::class,'editorContext'],10,2);
    }
    public static function permission()
    {
        return is_user_logged_in() && (ClientPolicy::isClient() || Cms::canManage())?true:new \WP_Error('weact_workspace_forbidden','로그인이 필요합니다.',['status'=>is_user_logged_in()?403:401]);
    }
    public static function visibleResources(): array
    {
        $out=[];
        foreach(ClientPolicy::catalog()as$id=>$resource){
            if(!ClientPolicy::allows($id,'view'))continue;
            $resource['operations']=[];foreach(ClientPolicy::OPS as$op)$resource['operations'][$op]=ClientPolicy::allows($id,$op);
            if($resource['type']==='page'){
                $posts=get_posts(['post_type'=>'weact_page','name'=>$resource['page_key'],'post_status'=>['publish','private','draft','pending','future'],'numberposts'=>1,'suppress_filters'=>true,'_weact_client_unscoped'=>true]);
                $post=$posts[0]??null;
                if($post && ClientPolicy::canPost($post,'edit'))$resource['edit_url']=admin_url('post.php?post='.(int)$post->ID.'&action=edit');
            }
            if($resource['type']==='stories' && $resource['operations']['create'])$resource['create_url']=admin_url('post-new.php?post_type=weact_story&weact_resource='.rawurlencode($id));
            if($resource['type']==='animals' && ($resource['operations']['edit'] || $resource['operations']['create']))$resource['management_url']=admin_url('admin.php?page=weact-animals');
            $out[]=$resource;
        }
        return $out;
    }
    public static function workspace($request)
    {
        nocache_headers();return ['resources'=>self::visibleResources(),'dashboard'=>self::dashboard(),'generated_at'=>gmdate('c'),'timezone'=>'Asia/Seoul'];
    }
    private static function date(string $value): ?string
    {return preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/D',$value)?str_replace(' ','T',$value).'Z':null;}
    private static function string($request,string $key,string $default=''): string
    {
        $value=$request->get_param($key)??$default;if(!is_string($value) || strlen($value)>480 || preg_match('/[\x00-\x1f\x7f]/',$value))throw new \DomainException('Invalid filter');return $value;
    }
    public static function items($request)
    {
        nocache_headers();
        try{
            $resource=self::string($request,'resource');$catalog=ClientPolicy::catalog();
            if(!isset($catalog[$resource]) || !ClientPolicy::allows($resource,'view'))return new \WP_Error('weact_scope_forbidden','이 메뉴의 조회 권한이 없습니다.',['status'=>403]);
            $rawPage=self::string($request,'page','1');if(!preg_match('/^[1-9][0-9]{0,3}$/D',$rawPage))throw new \DomainException('Invalid page');$page=(int)$rawPage;
            $q=self::string($request,'q');if(mb_strlen($q)>120)throw new \DomainException('Invalid search');$status=self::string($request,'status','all')?:'all';$sort=self::string($request,'sort','modified_desc');
            if($catalog[$resource]['type']==='animals')return self::animals($request,$page,$q,$status,$sort);
            if(!in_array($status,['all','publish','draft','private','pending','future','trash'],true) || !in_array($sort,['modified_desc','modified_asc','published_desc','title_asc','title_desc'],true))throw new \DomainException('Invalid filter');
            if($catalog[$resource]['type']!=='stories')return ['items'=>[],'total'=>0,'page'=>$page,'per_page'=>24,'has_more'=>false];
            $ids=CmsCategory::matchingIds($catalog[$resource]['tab']);
            $query=new \WP_Query(['post_type'=>'weact_story','post_status'=>$status==='all'?['publish','draft','private','pending','future']:$status,
                'post__in'=>$ids?:[0],'s'=>$q,'posts_per_page'=>24,'paged'=>$page,'ignore_sticky_posts'=>true,'suppress_filters'=>true,
                'orderby'=>[str_starts_with($sort,'title_')?'title':($sort==='published_desc'?'date':'modified')=>str_ends_with($sort,'_asc')?'ASC':'DESC','ID'=>'DESC']]);
            $items=[];
            foreach($query->posts as$post){
                if(!ClientPolicy::canPost($post,'view'))continue;
                $edit=ClientPolicy::canPost($post,'edit');$items[]=['id'=>(int)$post->ID,'title'=>wp_strip_all_tags($post->post_title),'label'=>CmsSearch::label($post),
                    'status'=>$post->post_status,'modified_at'=>self::date($post->post_modified_gmt),'created_at'=>self::date($post->post_date_gmt),'published_at'=>Cms::isPublicPost($post)?self::date($post->post_date_gmt):null,
                    'author'=>get_the_author_meta('display_name',$post->post_author),'edit_url'=>$edit?admin_url('post.php?post='.$post->ID.'&action=edit'):null,
                    'public_url'=>Cms::isPublicPost($post)?Cms::link($post):get_preview_post_link($post),'actions'=>['view'=>true,'edit'=>$edit,'delete'=>ClientPolicy::canPost($post,'delete')]];
            }
            return ['items'=>$items,'total'=>(int)$query->found_posts,'page'=>$page,'per_page'=>24,'has_more'=>$page<(int)$query->max_num_pages];
        }catch(\DomainException $e){return new \WP_Error('weact_workspace_filter','검색 조건을 확인해 주세요.',['status'=>400]);}
        catch(\Throwable $e){return new \WP_Error('weact_workspace_unavailable','목록을 불러올 수 없습니다. 다시 시도해 주세요.',['status'=>503]);}
    }
    private static function animals($request,int $page,string $q,string $status,string $sort): array
    {
        $publicTab=self::string($request,'public_tab');
        if(!in_array($publicTab,['','all','available','preparing','adopted','honorary'],true))throw new \DomainException('Invalid public tab');
        if(!in_array($status,['all','draft','published','hidden'],true) || $sort!==($publicTab!=='' && $publicTab!=='all'?'title_asc':'modified_desc'))throw new \DomainException('Invalid animal filter');
        $filters=['q'=>$q,'offset'=>($page-1)*24,'public_tab'=>$publicTab];if($status!=='all')$filters['publication_status']=$status;
        foreach(['adoption_status','protection_status','application_status']as$key){$value=self::string($request,$key);if($value!=='')$filters[$key]=$value;}
        global $wpdb;$data=(new Repository($wpdb))->manageList(weact_role(),$filters);$items=[];
        foreach($data['items']as$row){$edit=ClientPolicy::allows('adopt','edit');$items[]=['id'=>$row['public_id'],'title'=>$row['name'],'label'=>['dog'=>'개','cat'=>'고양이','rabbit'=>'토끼','goat'=>'염소'][$row['species_code']??'']??'종류 확인 중','status'=>$row['publication_status'],
            'public_tab'=>Policy::publicTab($row),'protection_status'=>$row['protection_status'],'adoption_status'=>$row['adoption_status'],'application_status'=>$row['application_status'],
            'modified_at'=>isset($row['updated_at'])?self::date($row['updated_at']):null,'author'=>'','edit_url'=>$edit?admin_url('admin.php?page=weact-animals&animal='.$row['public_id']):null,
            'public_url'=>$row['publication_status']==='published' && $row['protection_status']==='in_care'?home_url('/').'?animal='.$row['public_id']:null,'actions'=>['view'=>true,'edit'=>$edit,'delete'=>false]];}
        return ['items'=>$items,'total'=>$data['total'],'page'=>$page,'per_page'=>24,'has_more'=>$data['has_more']];
    }
    public static function editorContext(array $context,$post): array
    {
        $resource=ClientPolicy::resourceForPost($post);$row=ClientPolicy::catalog()[$resource]??null;if(!$row)return $context;
        $context['resource']=$resource;$context['label']=$row['label'];$context['public_url']=$row['public_url'];$context['back_url']=admin_url('admin.php?page=weact-workspace&cw_resource='.rawurlencode($resource));
        $context['operations']=[];foreach(ClientPolicy::OPS as$op)$context['operations'][$op]=ClientPolicy::allows($resource,$op);
        $context['categories']=[];foreach(CmsCategory::TABS as$tab=>$label)if(ClientPolicy::allows('stories.'.$tab,'edit'))$context['categories'][]=['value'=>$tab,'label'=>$label];return $context;
    }
    public static function dashboard(): array
    {
        $cards=[];$base=admin_url('admin.php?page=weact-workspace');
        if(ClientPolicy::allows('adopt','view')){
            try{global $wpdb;$table=$wpdb->prefix.'weact_animals';$values=$wpdb->get_row("SELECT COUNT(*) in_care,SUM(adoption_status='available') available,SUM(adoption_status='adopted') adopted FROM $table WHERE deleted_at IS NULL AND protection_status='in_care'",ARRAY_A);
                if($wpdb->last_error || !$values)throw new \RuntimeException('Dashboard unavailable');
                $cards[]=['id'=>'adopt.in_care','label'=>'보호 중','state'=>'ready','value'=>(int)$values['in_care'],'description'=>'공개·비공개를 포함한 현재 보호 개체','url'=>$base.'&cw_resource=adopt&cw_protection=in_care'];
                foreach(['available'=>'가족을 기다려요','preparing'=>'만남을 준비해요','adopted'=>'가족을 만났어요','honorary'=>'명예의 전당']as$tab=>$label){
                    $where=Policy::publicTabWhere($tab);
                    $count=$wpdb->get_var("SELECT COUNT(*) FROM $table a WHERE $where");
                    if($wpdb->last_error || $count===null)throw new \RuntimeException('Dashboard unavailable');
                    $cards[]=['id'=>'adopt.'.$tab,'label'=>$label,'state'=>'ready','value'=>(int)$count,'description'=>'현재 홈페이지 공개 목록 기준','updated_at'=>gmdate('c'),'url'=>$base.'&cw_resource=adopt&cw_public_tab='.$tab];
                }
            }catch(\Throwable $e){$cards[]=['id'=>'adopt','label'=>'입양 현황','state'=>'unavailable','description'=>'입양 현황을 불러올 수 없습니다.'];}
        }
        $allowed=[];foreach(CmsCategory::TABS as$tab=>$label)if(ClientPolicy::allows('stories.'.$tab,'view'))$allowed=array_merge($allowed,CmsCategory::matchingIds($tab));
        if($allowed){$posts=get_posts(['post_type'=>'weact_story','post_status'=>'publish','post__in'=>array_unique($allowed),'has_password'=>false,'numberposts'=>5,'orderby'=>'modified','order'=>'DESC','suppress_filters'=>true]);
            foreach($posts as$post)if(ClientPolicy::canPost($post,'view'))$cards[]=['id'=>'recent.'.$post->ID,'label'=>wp_strip_all_tags($post->post_title),'state'=>'ready','description'=>CmsSearch::label($post),'updated_at'=>self::date($post->post_modified_gmt),'url'=>ClientPolicy::canPost($post,'edit')?admin_url('post.php?post='.$post->ID.'&action=edit'):Cms::link($post)];}
        if(ClientPolicy::isDeveloper() || ClientPolicy::policy()['donations'])$cards[]=['id'=>'donations','label'=>'후원 현황','state'=>'unconnected','description'=>'후원 내역이 아직 연결되지 않았습니다.'];
        return ['cards'=>$cards];
    }
}
