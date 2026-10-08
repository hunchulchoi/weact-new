<?php
// Delete only this browser run's synthetic rows and object keys.
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID');
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1' || $wpdb->prefix!=='weactnew_' || !preg_match('/^[0-9a-f-]{36}$/D',$run ?: ''))throw new RuntimeException('Explicit synthetic browser cleanup scope required');
$prefix=$wpdb->prefix.'weact_';$storage=new \Weact\Storage();
$assets=$wpdb->get_results($wpdb->prepare("SELECT id,original_key FROM {$prefix}media_assets WHERE original_filename LIKE %s",$wpdb->esc_like('ui-'.$run.'-').'%'),ARRAY_A);
foreach($assets as$asset){
    foreach($wpdb->get_results($wpdb->prepare("SELECT object_key FROM {$prefix}media_variants WHERE asset_id=%d",$asset['id']),ARRAY_A)as$variant)$storage->delete('derivatives',$variant['object_key']);
    $storage->delete('originals',$asset['original_key']);
    foreach(['animal_media','media_jobs','media_variants','upload_sessions']as$table)$wpdb->delete($prefix.$table,['asset_id'=>$asset['id']]);
    $wpdb->delete($prefix.'media_assets',['id'=>$asset['id']]);
}
$rows=$wpdb->get_results($wpdb->prepare("SELECT id FROM {$prefix}animals WHERE name=%s",'합성 UI-'.$run),ARRAY_A);
foreach($rows as$row){foreach(['animal_media','animal_state_events','external_links','animals']as$table){
    if($wpdb->delete($prefix.$table,[$table==='animals'?'id':'animal_id'=>$row['id']])===false)throw new RuntimeException('Synthetic browser row cleanup failed');
}}
echo "Synthetic browser run cleaned\n";
