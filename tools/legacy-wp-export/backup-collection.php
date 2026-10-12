<?php
global $wpdb;
// Run before applying the real collection; stdout redirects to a private ignored backup.
if(wp_get_environment_type()!=='staging' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Scoped staging backup only');
$wpdb->suppress_errors(true);
preg_match_all('/CREATE TABLE\s+([a-z_]+)/i',file_get_contents('/workspace/db/schema.sql'),$matches);
$backup=['scope'=>'weact-new','created_at'=>gmdate('c'),'tables'=>[]];
if($wpdb->query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')===false)throw new RuntimeException('Backup isolation failed');
if($wpdb->query('START TRANSACTION WITH CONSISTENT SNAPSHOT')===false)throw new RuntimeException('Backup snapshot failed');
try{
    foreach($matches[1]as$name){
        $rows=$wpdb->get_results('SELECT * FROM '.$wpdb->prefix.'weact_'.$name,ARRAY_A);
        if($rows===null || $wpdb->last_error)throw new RuntimeException('Backup query failed');
        $backup['tables'][$name]=$rows;
    }
    if($wpdb->query('COMMIT')===false)throw new RuntimeException('Backup commit failed');
}catch(Throwable $e){$wpdb->query('ROLLBACK');throw $e;}
echo json_encode($backup,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)."\n";
