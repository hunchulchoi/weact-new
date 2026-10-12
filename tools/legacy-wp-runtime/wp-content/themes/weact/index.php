<?php
declare(strict_types=1);
if (!defined('ABSPATH')) { exit; }
require_once __DIR__.'/asset-versions.php';
global $wpdb;
$view = isset($_GET['view']) && is_string($_GET['view']) ? sanitize_key(wp_unslash($_GET['view'])) : (isset($_GET['view'])?'missing':'home');
nocache_headers();
if ($view==='donation') { $view='donate'; }
if (!in_array($view,['home','adopt','about','stories','volunteer','donate','search'],true)) {
    status_header(404); $view='missing';
}
$animal = null;
$content=null;$news=[];
if (isset($_GET['animal'])) {
    $view = 'detail';
    if (is_string($_GET['animal']) && class_exists('Weact\Repository')) {
        global $wpdb;
        $row = (new \Weact\Repository($wpdb))->get(sanitize_text_field(wp_unslash($_GET['animal'])));
        if ($row && \Weact\Policy::isPublic($row)) {
            $animal = (new \Weact\Repository($wpdb))->publicAnimal($row);
        }
    }
    if (!$animal) { status_header(404); nocache_headers(); $view='missing'; }
}
if(isset($_GET['content'])){
    $view='content';$animal=null;
    if(!isset($_GET['animal']) && is_string($_GET['content']) && class_exists('Weact\Contents')){
        global $wpdb;$content=(new \Weact\Contents($wpdb))->publicGet(wp_unslash($_GET['content']));
    }
    if(!$content){status_header(404);$view='missing';}
}
if($view==='home' && class_exists('Weact\Contents')){
    global $wpdb;$news=(new \Weact\Contents($wpdb))->publicList(3)['items'];
}
$cms=null;$cmsStories=[];$cmsPage=1;$cmsHasNext=false;$cmsTab='rescue';$cmsLayout='gallery';$cmsPreview=isset($_GET['weact_preview']);
if(class_exists('Weact\\Cms')){
    if(isset($_GET['content']) && is_string($_GET['content']) && !isset($_GET['animal'])){
        $native=\Weact\Cms::findStory(wp_unslash($_GET['content']));
        if($native){
            $native=\Weact\Cms::resolve($native,$cmsPreview);
            $content=$native?\Weact\Cms::projection($native):null;
            $view=$native?'content':'missing';status_header($native?200:404);
        }
    }
    if(in_array($view,\Weact\Cms::PAGE_KEYS,true)){
        $post=\Weact\Cms::page($view,$cmsPreview);
        if($post)$cms=\Weact\Cms::projection($post);
        elseif($cmsPreview){status_header(404);$view='missing';}
    }
    if(isset($_GET['cms_page'])){
        $id=is_string($_GET['cms_page']) && ctype_digit($_GET['cms_page'])?(int)$_GET['cms_page']:0;
        $post=$id?get_post($id):null;
        $post=$post && $post->post_type==='weact_page'?\Weact\Cms::resolve($post,$cmsPreview):null;
        if($post){$cms=\Weact\Cms::projection($post);$view='cms-page';status_header(200);}
        else{status_header(404);$view='missing';}
    }
    if($view==='stories'){
        $rawPage=$_GET['page']??'1';$rawTab=$_GET['tab']??'';
        if(!is_string($rawPage) || !ctype_digit($rawPage) || (int)$rawPage<1 || (int)$rawPage>10000
            || !is_string($rawTab) || (!array_key_exists($rawTab,\Weact\CmsCategory::TABS) && !in_array($rawTab,['','all','story'],true))){
            status_header(404);$view='missing';
        }else{
            $cmsPage=(int)$rawPage;$cmsTab=\Weact\CmsCategory::normalizeTab(in_array($rawTab,['','all'],true)?'rescue':$rawTab);
            $cmsLayout=\Weact\CmsBoard::layout($cmsTab);
            $posts=\Weact\Cms::publicStories(25,($cmsPage-1)*24,$cmsTab);$cmsHasNext=count($posts)>24;
            $cmsStories=array_map(static fn($p)=>\Weact\Cms::projection($p,false)+['image'=>$cmsLayout==='board'?null:\Weact\Cms::storyImage($p,$cmsLayout==='gallery'?'card_640':'detail_960')],array_slice($posts,0,24));
            if(!$cmsStories && $cmsPage>1){status_header(404);$view='missing';}
        }
    }
    if($view==='home'){
        $nativeNews=\Weact\Cms::publicStories(3);
        if($nativeNews)$news=array_map(static fn($p)=>\Weact\Cms::projection($p,false),$nativeNews);
    }
}
$search=null;$searchError='';$searchQuery='';$searchPage=1;
if($view==='search' && isset($_GET['q'])){
    try{
        $searchQuery=\Weact\SearchText::query(is_string($_GET['q'])?wp_unslash($_GET['q']):$_GET['q']);
        $rawPage=$_GET['page']??'1';
        if(!is_string($rawPage) || !preg_match('/^[1-9][0-9]{0,3}$/D',$rawPage))throw new \DomainException('Invalid page');
        $searchPage=(int)$rawPage;$search=\Weact\CmsSearch::service()->search($searchQuery,$searchPage,'results');
    }catch(\DomainException $error){status_header(400);$searchError='120자 이내의 검색어와 페이지를 확인해 주세요.';}
    catch(\Throwable $error){status_header(503);$searchError='검색을 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.';}
}
$filterBounds=null;
if($view==='adopt'){
    $today=(new \DateTimeImmutable('now',new \DateTimeZone('Asia/Seoul')))->format('Y-m-d');
    $b=$wpdb->get_row($wpdb->prepare("SELECT MIN(t.age) amin, MAX(t.age) amax, MIN(t.w) wmin, MAX(t.w) wmax FROM (SELECT CASE WHEN a.birth_date IS NOT NULL THEN TIMESTAMPDIFF(MONTH,a.birth_date,%s) WHEN a.age_observed_on IS NOT NULL THEN a.age_observed_months+TIMESTAMPDIFF(MONTH,a.age_observed_on,%s) ELSE NULL END AS age, a.weight_kg AS w FROM {$wpdb->prefix}weact_animals a WHERE a.publication_status='published' AND a.protection_status='in_care' AND a.deleted_at IS NULL) t",$today,$today),ARRAY_A);
    if($b){
        $amin=$b['amin']!==null?(int)floor((float)$b['amin']):0; $amax=$b['amax']!==null?(int)ceil((float)$b['amax']):240;
        $wmin=$b['wmin']!==null?floor((float)$b['wmin']*2)/2:0.0; $wmax=$b['wmax']!==null?ceil((float)$b['wmax']*2)/2:50.0;
        $filterBounds=['age'=>[max(0,$amin),max($amin+1,$amax)],'weight'=>[max(0.0,$wmin),max($wmin+0.5,$wmax)]];
    }
}
$heroImage=$view==='home' && class_exists('Weact\\PublicHero')?\Weact\PublicHero::image($wpdb):null;
$config = ['view'=>$view,'asset_url'=>get_template_directory_uri().'/assets',
           'asset_versions'=>weact_asset_versions(__DIR__),
           'hero_image'=>$heroImage,'home_url'=>home_url('/'),'api_url'=>rest_url('weact/v1/animals'),
           'is_demo'=>getenv('WEACT_DEMO')!=='0' && !get_option('weact_collection_live'), 'real_data'=>(bool)get_option('weact_collection_live'),'animal'=>$animal,'intro'=>null,'content'=>$content,'news'=>$news,'cms'=>$cms,'cms_stories'=>$cmsStories,'cms_preview'=>$cmsPreview,'cms_page'=>$cmsPage,'cms_has_next'=>$cmsHasNext,'cms_tab'=>$cmsTab,'cms_layout'=>$cmsLayout,'filter_bounds'=>$filterBounds,'search'=>$search,'search_error'=>$searchError,'search_query'=>$searchQuery,'search_page'=>$searchPage,'search_api_url'=>rest_url('weact/v1/search')];
$render=static function()use($config): string {
    ob_start();
    try{require __DIR__.'/template.php';return (string)ob_get_clean();}
    catch(Throwable $e){ob_end_clean();throw $e;}
};
$cacheStatus='BYPASS';
if(class_exists('Weact\\HtmlCache') && $view!=='missing'
    && !$cmsPreview
    && \Weact\HtmlCache::eligible($_SERVER,$_GET,is_user_logged_in(),http_response_code()?:200)){
    // No permission data is cached. The freshly resolved public projection above fences
    // hidden/deceased records, current application state, photo rights and related stories.
    try{
        $key=\Weact\HtmlCache::key($_GET,$config,hash_file('sha256',__DIR__.'/template.php').hash_file('sha256',__DIR__.'/cms-template.php').hash_file('sha256',__DIR__.'/cms-story-layout.php').hash_file('sha256',__FILE__));
        $directory=sys_get_temp_dir().'/weact-html-'.hash('sha256',ABSPATH.'|'.$wpdb->prefix.'|'.home_url('/'));
        $result=(new \Weact\HtmlCache($directory))->remember($key,$render);
        $html=$result['body'];$cacheStatus=$result['status'];
    }catch(Throwable $e){$html=$render();$cacheStatus='FALLBACK';}
}else{$html=$render();}
header('X-Weact-HTML-Cache: '.$cacheStatus);
echo $html;
