<?php
// Execute with wp eval-file inside the LOCAL test stack. No production credentials.
// WP CLI eval-file wraps the file inside eval; strict_types cannot be declared here.
if (wp_get_environment_type() !== 'local') { throw new RuntimeException('Integration suite requires local environment'); }
$assertions = 0;
function weact_assert($actual,$expected,$message) {
    global $assertions;
    $assertions++;
    if ($actual !== $expected) { throw new RuntimeException($message.': '.json_encode([$actual,$expected])); }
}
if (!class_exists('Weact\Repository')) { throw new RuntimeException('Repository not implemented'); }
global $wpdb;
$repo = new \Weact\Repository($wpdb);
$user = get_user_by('login','weact-test-operator');
$id = $user ? $user->ID : wp_insert_user(['user_login'=>'weact-test-operator','user_pass'=>wp_generate_password(32),'role'=>'weact_operator']);
if (is_wp_error($id)) { throw new RuntimeException('Test user creation failed'); }
wp_set_current_user($id);
$uuid = wp_generate_uuid4();
$animal = $repo->save(['name'=>'합성 통합 테스트','species_code'=>'dog','public_id'=>$uuid,
    'slug'=>'integration-'.substr($uuid,0,8)],'operator','wp:'.$id,null);
try {
    weact_assert($animal['publication_status'],'draft','Draft default');
    $request = new WP_REST_Request('GET','/weact/v1/animals/'.$uuid);
    wp_set_current_user(0);
    weact_assert(rest_do_request($request)->get_status(),404,'Draft public access denied');
    $request = new WP_REST_Request('POST','/weact/v1/manage/animals');
    $request->set_body_params(['name'=>'forbidden','species_code'=>'dog']);
    weact_assert(rest_do_request($request)->get_status(),401,'Anonymous mutation denied');
    wp_set_current_user($id);
    $request = new WP_REST_Request('POST','/weact/v1/manage/animals/'.$uuid);
    $request->set_header('Content-Type','application/json');
    $request->set_body(wp_json_encode(['expected_version'=>1,'animal'=>['name'=>'합성 수정 테스트'],'reason'=>'필드 수정']));
    weact_assert(rest_do_request($request)->get_status(),200,'Operator can update own domain record');
    $request = new WP_REST_Request('POST','/weact/v1/manage/animals/'.$uuid);
    $request->set_header('Content-Type','application/json');
    $request->set_body(wp_json_encode(['expected_version'=>1,'animal'=>['name'=>'stale'],'reason'=>'stale']));
    weact_assert(rest_do_request($request)->get_status(),409,'Stale version rejected');
    $current=$repo->get($uuid);
    $repo->save(array_replace($current,['publication_status'=>'published','application_status'=>'open']), 'operator','wp:'.$id,$current['version'],'공개 통합 테스트');
    wp_set_current_user(0);
    $request=new WP_REST_Request('GET','/weact/v1/animals');
    $request->set_param('q','합성 수정 테스트');
    $listing=rest_do_request($request)->get_data();
    weact_assert(isset($listing['items']),true,'Frontend API uses items collection');
    weact_assert(isset($listing['items'][0]['version']),false,'Internal version excluded');
    wp_set_current_user($id);
    $before = $repo->get($uuid);
    try { $repo->save(array_replace($before,['protection_status'=>'deceased']), 'operator','wp:'.$id,$before['version'],'unauthorized'); }
    catch (DomainException $expected) {}
    weact_assert($repo->get($uuid)['protection_status'],'in_care','Unauthorized state unchanged');
    $changed = $repo->save(array_replace($before,['protection_status'=>'deceased']),'admin','local-test-admin',$before['version'],'사망 테스트');
    weact_assert($changed['publication_status'],'hidden','Death hidden in DB');
    weact_assert((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_animal_state_events WHERE animal_id=%d AND reason=%s",$changed['id'],'사망 테스트')),3,'Death and hide events committed');
    weact_assert($repo->get($uuid)['name'],'합성 수정 테스트','Stale transaction left record intact');
} finally {
    $row=$repo->get($uuid);
    if ($row) {
        $wpdb->delete($wpdb->prefix.'weact_animal_state_events',['animal_id'=>$row['id']]);
        $wpdb->delete($wpdb->prefix.'weact_animals',['id'=>$row['id']]);
    }
    wp_set_current_user(0);
}
echo "$assertions WordPress integration assertions passed\n";
