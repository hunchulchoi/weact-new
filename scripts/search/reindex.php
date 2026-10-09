<?php
declare(strict_types=1);
if(!defined('ABSPATH'))exit(1);
global $wpdb;
if(getenv('WEACT_SEARCH_REINDEX_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || wp_get_environment_type()!=='staging' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Search reindex scope required');
if(!function_exists('relevanssi_index_doc'))throw new RuntimeException('Activate Relevanssi before reindex');
$ids=get_posts(['post_type'=>\Weact\Cms::TYPES,'post_status'=>'publish','fields'=>'ids','numberposts'=>-1,'orderby'=>'ID','order'=>'ASC','suppress_filters'=>true]);
$ok=0;$failed=[];$search=\Weact\CmsSearch::service();
foreach($ids as$id){try{if($search->index((int)$id))++$ok;elseif(\Weact\Cms::isPublicPost(get_post($id)))$failed[]=(int)$id;}catch(Throwable $e){$failed[]=(int)$id;}}
echo wp_json_encode(['public_candidates'=>count($ids),'indexed_or_current'=>$ok,'failed_ids'=>$failed],JSON_UNESCAPED_UNICODE)."\n";
if($failed)throw new RuntimeException('Search reindex incomplete');
