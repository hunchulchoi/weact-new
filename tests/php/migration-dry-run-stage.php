<?php
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1' || $wpdb->prefix!=='weactnew_'){
    throw new RuntimeException('Explicit WEACT stage scope required');
}
if(!class_exists('Weact\\MigrationDryRun'))throw new RuntimeException('Migration dry-run unavailable');
$prefix=$wpdb->prefix.'weact_';
// Use actual schema table list so this also catches a future ledger mutation.
preg_match_all('/CREATE TABLE ([a-z_]+) \(/',file_get_contents('/workspace/db/schema.sql'),$matches);
$tables=$matches[1];
$snapshot=function()use($wpdb,$prefix,$tables){$result=[];foreach($tables as $name){
    $rows=$wpdb->get_results("SELECT * FROM {$prefix}{$name}",ARRAY_A);
    if($wpdb->last_error)throw new RuntimeException('Snapshot query failed');
    $encoded=array_map('wp_json_encode',$rows);sort($encoded,SORT_STRING);
    $result[$name]=hash('sha256',wp_json_encode($encoded));
}return $result;};
$before=$snapshot();$old=get_current_user_id();$assertions=0;
$check=function($ok,$message)use(&$assertions){$assertions++;if(!$ok)throw new RuntimeException($message);};
$queries=[];
$readonly=function($sql)use(&$queries){$queries[]=$sql;if(!str_starts_with(ltrim($sql),'SELECT '))throw new RuntimeException('Dry-run attempted non-SELECT');return $sql;};
$network=function(){throw new RuntimeException('Dry-run attempted HTTP request');};
try {
    $runner=new Weact\MigrationDryRun($wpdb,'/workspace/fixtures/migration');
    add_filter('query',$readonly,PHP_INT_MAX);add_filter('pre_http_request',$network,PHP_INT_MAX,3);
    $padding=$wpdb->get_var("SELECT CONVERT('synthetic:one' USING utf8mb4) COLLATE utf8mb4_bin = CONVERT('synthetic:one ' USING utf8mb4) COLLATE utf8mb4_bin");
    $check((int)$padding===1,'Configured binary collation ignores trailing ASCII spaces');
    $first=$runner->run('/workspace/fixtures/migration/trial-v1.json','admin',new DateTimeImmutable('2026-10-09T00:00:00Z'));
    $second=$runner->run('/workspace/fixtures/migration/trial-v1.json','admin',new DateTimeImmutable('2026-10-09T00:00:00Z'));
    $check($first===$second,'Repeated read-only report stable');
    $check($first['counts']['total']===25 && $first['counts']['rejected']===0,'25 valid synthetic inputs');
    $check($first['counts']['ready']+$first['counts']['needs_review']===25,'Existing targets counted explicitly');
    $check($first['read_only']===true && $first['can_apply']===false,'Apply remains unavailable');
    $check(count($queries)>0,'Real stage collision SELECTs executed');
} finally {
    remove_filter('query',$readonly,PHP_INT_MAX);remove_filter('pre_http_request',$network,PHP_INT_MAX);
    wp_set_current_user($old);
}
$check($snapshot()===$before,'All domain table bytes unchanged');
echo 'migration stage read-only assertions passed: '.$assertions.'; counts='.wp_json_encode($first['counts'])."\n";
