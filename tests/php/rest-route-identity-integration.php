<?php
global $wpdb;
if(wp_get_environment_type()!=='staging'||getenv('WEACT_STAGE_TEST_ALLOW')!=='1'||$wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit route identity test scope required');
$run=wp_generate_uuid4();$p=$wpdb->prefix.'weact_';$oldUser=get_current_user_id();$createdSlug='route-new-'.$run;
putenv('WEACT_TEST_RUN_ID='.$run);putenv('WEACT_TEST_MODE=setup');
function route_identity_check($condition,$message){if(!$condition)throw new RuntimeException($message);}
function route_identity_request($method,$path,$query=[],$body=null){
    $request=new WP_REST_Request($method,'/weact/v1'.$path);$request->set_query_params($query);
    if($body!==null){$request->set_header('Content-Type','application/json');$request->set_body(wp_json_encode($body));}
    return rest_do_request($request);
}
try{
    ob_start();require '/workspace/tests/php/html-cache-gallery.php';$out=ob_get_clean();
    preg_match('/WEACT_TEST_ANIMAL=([a-f0-9-]{36})/',$out,$a);preg_match('/WEACT_TEST_ASSET=([a-f0-9-]{36})/',$out,$m);
    route_identity_check(isset($a[1],$m[1]),'Owned fixture markers required');
    $uuid=$a[1];$asset=$m[1];$wrong=wp_generate_uuid4();
    $repo=new \Weact\Repository($wpdb);$media=new \Weact\Media($wpdb,new \Weact\Storage());
    $response=route_identity_request('GET','/animals/'.$uuid,['uuid'=>$wrong]);
    route_identity_check($response->get_status()===200 && $response->get_data()['public_id']===$uuid,'public GET uses path uuid');
    $admins=get_users(['role'=>'administrator','number'=>1,'fields'=>'ID']);
    route_identity_check(count($admins)===1,'Existing admin required');wp_set_current_user((int)$admins[0]);
    foreach(['/manage/animals/'.$uuid,'/manage/animals/'.$uuid.'/preview']as$path){
        $response=route_identity_request('GET',$path,['uuid'=>$wrong]);
        route_identity_check($response->get_status()===200 && $response->get_data()['public_id']===$uuid,'manage GET uses path uuid');
    }
    $response=route_identity_request('GET','/manage/animals/'.$uuid.'/history',['owner'=>$wrong]);
    route_identity_check($response->get_status()===200,'history uses path owner');
    $response=route_identity_request('POST','/manage/media/'.$asset.'/process',['asset'=>$wrong]);
    route_identity_check($response->get_status()===200 && $response->get_data()['public_id']===$asset,'processing uses path asset');
    $response=route_identity_request('POST','/manage/media/'.$asset.'/rights',[],['asset'=>$wrong,'status'=>'self_created','evidence'=>'Synthetic route identity verification']);
    route_identity_check($response->get_status()===200 && $response->get_data()['public_id']===$asset,'rights JSON cannot override path asset');
    $row=$repo->get($uuid);
    $response=route_identity_request('PUT','/manage/animals/'.$uuid.'/gallery',['owner'=>$wrong],['photos'=>[['public_id'=>$asset,'alt'=>'합성캐시사진']],'expected_version'=>$row['version']]);
    route_identity_check($response->get_status()===200 && $response->get_data()['public_id']===$uuid,'gallery uses path owner');
    $row=$repo->get($uuid);$tail='/'.$asset.'/v1/card_640.webp';
    $response=route_identity_request('GET','/manage/preview-media/'.$uuid.'/'.$row['version'].$tail,['owner'=>$wrong,'asset'=>$wrong,'variant'=>'detail_1600','version'=>'9']);
    route_identity_check($response->get_status()===200 && is_string($response->get_data()) && substr($response->get_data(),8,4)==='WEBP','preview uses all path captures');
    $response=route_identity_request('GET','/manage/preview-media/'.$uuid.'/'.($row['version']+1).$tail,['revision'=>(string)$row['version']]);
    route_identity_check($response->get_status()===404,'stale preview revision cannot be overridden');
    $response=route_identity_request('POST','/manage/animals/'.$uuid,[],['uuid'=>$wrong,'animal'=>['name'=>$row['name'],'species_code'=>'dog','weight_kg'=>'9.100','weight_measured_on'=>gmdate('Y-m-d')],'expected_version'=>$row['version']]);
    route_identity_check($response->get_status()===200 && $response->get_data()['public_id']===$uuid,'update JSON cannot redirect target');
    $row=$repo->get($uuid);
    $response=route_identity_request('POST','/manage/animals',['uuid'=>$uuid],['animal'=>['name'=>'합성경로-'.$run,'slug'=>$createdSlug,'species_code'=>'dog']]);
    route_identity_check($response->get_status()===200 && $response->get_data()['public_id']!==$uuid,'create route ignores injected update uuid');
    route_identity_check($repo->get($uuid)['name']===$row['name'],'create did not modify existing target');
    echo "route identity stage assertions passed\n";
}finally{
    wp_set_current_user($oldUser);
    try{
        $created=$wpdb->get_row($wpdb->prepare("SELECT id,public_id,name FROM {$p}animals WHERE slug=%s",$createdSlug),ARRAY_A);
        if($wpdb->last_error)throw new RuntimeException('Route fixture cleanup query failed');
        if($created){
            route_identity_check($created['name']==='합성경로-'.$run && $created['public_id']!==($a[1]??null),'Created route fixture ownership required');
            foreach(['animal_media','animal_content','external_links','upload_sessions']as$table){
                $field=$table==='upload_sessions'?'owner_animal_id':'animal_id';
                route_identity_check((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$p}{$table} WHERE {$field}=%d",$created['id']))===0 && !$wpdb->last_error,'Referenced route fixture protected');
            }
            route_identity_check($wpdb->delete($p.'animal_state_events',['animal_id'=>$created['id']])!==false,'Route events cleanup');
            route_identity_check($wpdb->delete($p.'animals',['id'=>$created['id'],'slug'=>$createdSlug])===1,'Route animal cleanup');
        }
    }finally{
    if(function_exists('gallery_cache_cleanup'))gallery_cache_cleanup($wpdb,$p,$run,new \Weact\Storage(),new \Weact\Repository($wpdb));
    }
}
