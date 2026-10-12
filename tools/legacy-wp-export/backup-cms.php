<?php
// Private stdout must be captured into an ignored mode-0600 backup before import.
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_CMS_BACKUP_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit scoped CMS backup required');
$wpdb->suppress_errors(true);
$read=static function(string $query)use($wpdb):array{
    $rows=$wpdb->get_results($query,ARRAY_A);
    if($rows===null || $wpdb->last_error)throw new RuntimeException('CMS backup query failed');
    return $rows;
};
if($wpdb->query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')===false || $wpdb->query('START TRANSACTION WITH CONSISTENT SNAPSHOT')===false)throw new RuntimeException('CMS backup snapshot failed');
try{
    $posts=$wpdb->prefix.'posts';$meta=$wpdb->prefix.'postmeta';
    $scope="p.post_type IN ('weact_page','weact_story') OR (p.post_type='revision' AND p.post_parent IN (SELECT parent.ID FROM $posts parent WHERE parent.post_type IN ('weact_page','weact_story'))) OR (p.post_type='attachment' AND EXISTS(SELECT 1 FROM $meta m WHERE m.post_id=p.ID AND m.meta_key='".\Weact\CmsMedia::META."'))";
    $backup=['scope'=>'weact-new','created_at'=>gmdate('c'),'tables'=>[
        'posts'=>$read("SELECT p.* FROM $posts p WHERE $scope"),
        'postmeta'=>$read("SELECT m.* FROM $meta m JOIN $posts p ON p.ID=m.post_id WHERE $scope"),
        'cms_options'=>$read("SELECT option_name,option_value,autoload FROM {$wpdb->prefix}options WHERE option_name IN ('weact_board_layouts','weact_cms_live','weact_cms_sync_error')"),
        'weact_contents'=>$read("SELECT * FROM {$wpdb->prefix}weact_contents"),
        'weact_animal_content'=>$read("SELECT * FROM {$wpdb->prefix}weact_animal_content"),
        'weact_content_sources'=>$read("SELECT * FROM {$wpdb->prefix}weact_source_records WHERE content_id IS NOT NULL")
    ]];
    if($wpdb->query('COMMIT')===false)throw new RuntimeException('CMS backup commit failed');
}catch(Throwable $e){$wpdb->query('ROLLBACK');throw $e;}
echo wp_json_encode($backup)."\n";
