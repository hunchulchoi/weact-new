<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsOrder.php';
use Weact\CmsOrder as O;
function check($ok,$message){if(!$ok)throw new RuntimeException($message);}
class Query {public function __construct(private array$v){}public function get($k){return$this->v[$k]??null;}}
class Db {public string$prefix='synthetic_';function prepare($sql,...$args){foreach($args as$v)$sql=preg_replace('/%s/',"'".str_replace("'","''",$v)."'",$sql,1);return$sql;}}
$wpdb=new Db();$original=['join'=>' EXISTING_JOIN','orderby'=>'EXISTING_ORDER','where'=>'PRIVATE_FENCES'];
foreach([[],['post_type'=>'post','weact_cms_public_order'=>'source-v1'],['post_type'=>'weact_story'],['post_type'=>'weact_story','weact_cms_public_order'=>'invalid']]as$v)check(O::clauses($original,new Query($v))===$original,'Unrelated query ordering changed');
$out=O::clauses($original,new Query(['post_type'=>'weact_story','weact_cms_public_order'=>'source-v1']));
check($out['where']==='PRIVATE_FENCES' && str_starts_with($out['join'],' EXISTING_JOIN'),'Publication constraints must remain unchanged');
foreach(['synthetic_postmeta','GROUP BY post_id','_weact_cms_import_source_url','_weact_source_url','_weact_cms_imported','_weact_source_published_at']as$s)check(str_contains($out['join'],$s),'Missing source ordering input '.$s);
foreach(['IS NULL','DESC','com_board_idx=','com_board_id=','REGEXP','UTC_TIMESTAMP','post_date_gmt']as$s)check(str_contains($out['orderby'],$s),'Missing deterministic source sort '.$s);
check(str_ends_with($out['orderby'],'synthetic_posts.ID DESC'),'Unique final tie-break required');
check(!str_contains($out['orderby'],'CURRENT_DATE') && !str_contains($out['orderby'],'created_at'),'Unknown dates must not sort by import time');
$wpdb->prefix='unsafe;';try{O::clauses($original,new Query(['post_type'=>'weact_story','weact_cms_public_order'=>'source-v1']));throw new RuntimeException('Unsafe prefix allowed');}catch(DomainException $expected){}
echo "CMS source ordering assertions passed\n";
