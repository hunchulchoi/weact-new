<?php
// Read-only CMS migration report; no credentials, tokens or private media keys.
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('CMS stage scope required');
$counts=[];foreach(\Weact\Cms::TYPES as$type)$counts[$type]=(int)wp_count_posts($type)->publish;
$identities=$wpdb->get_results("SELECT DISTINCT c.public_id FROM {$wpdb->prefix}weact_contents c JOIN {$wpdb->prefix}weact_source_records sr ON sr.content_id=c.id WHERE sr.source_system='weact_public' AND sr.mapping_status='mapped' AND c.deleted_at IS NULL",ARRAY_A);
$preserved=0;foreach($identities as$row)if(\Weact\Cms::findStory($row['public_id']))$preserved++;
$media=(int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}postmeta WHERE meta_key=%s",\Weact\CmsMedia::META));
$fixtures=(int)$wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}options WHERE option_name LIKE 'weact_fixture_cms-test-%'");
$animals=(int)$wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}weact_animals WHERE publication_status='published' AND protection_status='in_care' AND deleted_at IS NULL");
$aggregate=static function(string $key)use($wpdb):array{
    $rows=$wpdb->get_results($wpdb->prepare("SELECT m.meta_value label,COUNT(DISTINCT p.ID) total FROM {$wpdb->prefix}posts p JOIN {$wpdb->prefix}postmeta m ON m.post_id=p.ID AND m.meta_key=%s WHERE p.post_type='weact_story' AND p.post_status='publish' GROUP BY m.meta_value",$key),ARRAY_A);
    if($rows===null || $wpdb->last_error)throw new RuntimeException('CMS report query failed');
    $out=[];foreach($rows as$row)$out[$row['label']]=(int)$row['total'];return $out;
};
$pending=(int)$wpdb->get_var("SELECT COUNT(DISTINCT p.ID) FROM {$wpdb->prefix}posts p JOIN {$wpdb->prefix}postmeta m ON m.post_id=p.ID AND m.meta_key='_weact_cms_import_state' AND m.meta_value='pending' WHERE p.post_type IN ('weact_page','weact_story') AND p.post_status<>'trash'");
$duplicates=(int)$wpdb->get_var("SELECT COUNT(*) FROM (SELECT m.meta_value FROM {$wpdb->prefix}posts p JOIN {$wpdb->prefix}postmeta m ON m.post_id=p.ID AND m.meta_key='_weact_cms_import_source_url' WHERE p.post_type='weact_story' GROUP BY m.meta_value HAVING COUNT(DISTINCT p.ID)>1) duplicated");
echo wp_json_encode(['published'=>$counts,'legacy_source_identities'=>count($identities),'legacy_identities_preserved'=>$preserved,
    'cms_attachments'=>$media,'remaining_cms_test_fixtures'=>$fixtures,'sync_error'=>(bool)get_option('weact_cms_sync_error'),
    'public_animals'=>$animals,'story_kinds'=>$aggregate('_weact_content_kind'),'content_quality'=>$aggregate('_weact_cms_content_quality'),
    'incomplete_imports'=>$pending,'duplicate_import_sources'=>$duplicates])."\n";
