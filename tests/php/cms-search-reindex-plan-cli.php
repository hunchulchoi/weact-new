<?php
declare(strict_types=1);
const ABSPATH='/fixture/';const ARRAY_A='ARRAY_A';
$case=$argv[1]??'valid';
foreach(['WEACT_SEARCH_AUDIT_ALLOW'=>'1','WEACT_DATA_SCOPE'=>'weact-new','WEACT_NEXT_CMS_WRITE_SCOPE'=>'disabled','WEACT_WORKER_ENABLED'=>'0']as$key=>$value)putenv($key.'='.$value);
if($case==='scope')putenv('WEACT_SEARCH_AUDIT_ALLOW=0');
if($case==='repair-enabled')putenv('WEACT_SEARCH_REINDEX_ALLOW=1');
if($case==='worker-enabled')putenv('WEACT_WORKER_ENABLED=1');
function wp_using_ext_object_cache():bool{global $case;return $case==='external-cache';}
function wp_get_environment_type():string{global $case;return $case==='production'?'production':'staging';}
class WP_Post {
 public int $ID=1,$post_author=7;
 public string $post_type='weact_story',$post_status='publish',$post_password='',
 $post_date_gmt='2020-01-01 00:00:00',$post_modified_gmt='2020-01-01 00:00:00',
 $post_name='PRIVATE',$post_title='PRIVATE',$post_excerpt='PRIVATE',$post_content='<p>PRIVATE</p>';
}
class AuditDb {
 public string $prefix='weactnew_',$last_error='';public int $reads=0;private bool $suppressed=false;
 public function suppress_errors(bool $value):bool{$old=$this->suppressed;$this->suppressed=$value;return $old;}
 public function get_row(string $sql,string $format):array{
  global $case;++$this->reads;
  if(!str_starts_with($sql,'SELECT COUNT(*)')||$format!==ARRAY_A)throw new RuntimeException('PRIVATE SQL');
  if($case==='sql-error'||$case==='printed-error')$this->last_error='PRIVATE ERROR';if($case==='printed-error')echo 'PRIVATE SQL';
  return ['n'=>$case==='cohort-bound'?1001:($case==='count-race'?3:2),'largest'=>($case==='body-bound'&&$this->reads===1)||($case==='meta-bound'&&$this->reads===2)?1048577:($case==='negative-bound'?-1:($case==='malformed-bound'?'PRIVATE':64)),'bytes'=>128];
 }
}
$wpdb=new AuditDb();if($case==='prefix')$wpdb->prefix='wrong_';
function get_posts(array $query):array{
 if($query['fields']!=='ids'||$query['numberposts']!==1001||$query['cache_results']!==false||$query['update_post_meta_cache']!==false)throw new RuntimeException('Bounded IDs required');
 global $case;return $case==='string-id'?['1',2]:($case==='duplicate-id'?[1,1]:[1,2]);
}
function get_post(int $id):WP_Post{$p=new WP_Post();$p->ID=$id;global $case;if($case==='status-race')$p->post_status='draft';return $p;}
function clean_post_cache(int $id):void{}
function wp_cache_delete(...$args):void{}
function get_post_meta(int $id,string $key,bool $single=true):mixed{
 global $case;
 if($key==='_weact_search_digest')return $case==='duplicate-marker'?[str_repeat('b',64),str_repeat('a',64)]:[$id===1?Weact\CmsSearch::digest(get_post($id)):str_repeat('b',64)];
 if($key==='_weact_public_id')return '11111111-1111-4111-8111-111111111111';
 return '';
}
function wp_json_encode(mixed $v):string{return json_encode($v,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsSearch.php';
// No write/analyze functions are supplied: an accidental call fails this receipt.
require __DIR__.'/../../scripts/search/reindex-plan.php';
