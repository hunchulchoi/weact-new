<?php
declare(strict_types=1);
class WP_Post{public int $ID,$post_author=1;public string $post_type='weact_story',$post_status='publish',$post_password='',$post_date_gmt='2020-01-01 00:00:00',$post_modified_gmt='2020-01-01 00:00:00',$post_title='구조된 강아지',$post_content='구조된 강아지가 입양되었습니다.',$post_excerpt='구조 소식',$post_name='story';function __construct($id){$this->ID=$id;}}
class WP_Query{public array$query_vars=[],$posts=[];public int$found_posts=0;function parse_query($a){$this->query_vars=$a;}function get($k){return$this->query_vars[$k]??null;}}
$posts=[];$meta=[];$filters=[];$removed=[];
function add_filter($n,$c,$p=10,$a=1){global$filters;$filters[$n][]=$c;}
function remove_filter($n,$c,$p=10){global$filters;$filters[$n]=array_values(array_filter($filters[$n]??[],fn($x)=>$x!==$c));}
function apply_filters($n,$v,...$args){global$filters;foreach($filters[$n]??[]as$f)$v=$f($v,...$args);return$v;}
function get_post($id){global$posts;return$posts[$id]??null;}
function get_post_meta($id,$key,$single=true){global$meta;return$meta[$id][$key]??'';}
function update_post_meta($id,$key,$v){global$meta;$meta[$id][$key]=$v;}
function delete_post_meta($id,$key){global$meta;unset($meta[$id][$key]);}
function clean_post_cache($id){}function wp_cache_delete(...$args){}
function wp_strip_all_tags($s){return strip_tags($s);}function strip_shortcodes($s){return$s;}
function wp_json_encode($s){return json_encode($s);}function wp_next_scheduled(...$args){return false;}function wp_schedule_single_event(...$args){return true;}
function relevanssi_do_query($q){
 global$posts;
 check($q->get('post_type')===['weact_page','weact_story'] && $q->get('post_status')==='publish' && $q->get('has_password')===false && $q->get('fields')==='ids','Native public search fences');
 check($q->get('s')==='구조 강아지','Nori morphology feeds actual Relevanssi query');
 $ids=[];foreach($posts as$id=>$p)if(apply_filters('relevanssi_post_ok',true,$id))$ids[]=$id;
 $q->found_posts=count($ids);$q->posts=array_slice($ids,($q->get('paged')-1)*$q->get('posts_per_page'),$q->get('posts_per_page'));
}
function wp_clear_scheduled_hook(...$args){}
function relevanssi_remove_doc($id){global$removed;$removed[]=$id;}
class FakeDb{public string$last_error='';} $wpdb=new FakeDb();
function check($ok,$msg){if(!$ok)throw new RuntimeException($msg);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/SearchText.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Nori.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsSearch.php';
eval('namespace Weact; final class Cms {const TYPES=["weact_page","weact_story"]; public static function isPublicPost($p):bool{return $p instanceof \\WP_Post && in_array($p->post_type,self::TYPES,true) && $p->post_status==="publish" && $p->post_password==="" && $p->post_date_gmt<gmdate("Y-m-d H:i:s");} public static function link($p):string{return "https://site.invalid/?content=11111111-1111-4111-8111-111111111111";} }');
$search=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',fn($body)=>['tokens'=>[['token'=>'구조'],['token'=>'강아지']]]));
foreach(range(1,8)as$id){$posts[$id]=new WP_Post($id);$meta[$id]['_weact_public_id']='11111111-1111-4111-8111-111111111111';$meta[$id]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[$id]);}
$posts[2]->post_status='draft';$posts[3]->post_status='private';$posts[4]->post_password='secret';$posts[5]->post_date_gmt='2999-01-01 00:00:00';$meta[6]['_weact_search_digest']='stale';$posts[7]->post_type='revision';
$r=$search->search('구조된 강아지',1,'suggest');check(count($r['items'])===2 && !$r['has_more'],'Only currently public and current indexed posts');
check($r['items'][0]['title_html']==='<mark>구조</mark>된 <mark>강아지</mark>','Fresh plaintext morphological highlight');
check($search->postOk(false,1)===false,'Earlier denial preserved outside search');
foreach(['',str_repeat('가',121),[]]as$bad){try{$search->search($bad);throw new RuntimeException('Invalid query accepted');}catch(DomainException $e){}}
foreach([0,1001]as$page){try{$search->search('구조된 강아지',$page);throw new RuntimeException('Invalid page accepted');}catch(DomainException $e){}}
$broken=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',fn($body)=>[]));
try{$broken->search('구조');throw new RuntimeException('Analyzer outage accepted');}catch(RuntimeException $e){check($e->getMessage()!=='Analyzer outage accepted','Outage denied');}
$search->enqueue(2,$posts[2],true,null);check(in_array(2,$removed,true) && get_post_meta(2,'_weact_search_digest',true)==='','Private transition removes index marker');
echo "CMS search assertions passed\n";
