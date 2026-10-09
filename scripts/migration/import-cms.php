<?php
// wp eval-file scripts/migration/import-cms.php. Existing stage services only.
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_CMS_IMPORT_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit CMS stage import required');
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/CmsImport.php';
$directory=getenv('WEACT_CMS_COLLECTION_DIR')?:'/workspace/collection';
$postsFile=getenv('WEACT_CMS_POSTS_FILE');$incremental=$postsFile!==false;
$data=['pages'=>[],'posts'=>[]];
if($incremental){
    if($postsFile==='' || $postsFile[0]!=='/' || is_link($postsFile) || !is_file($postsFile)
        || !is_readable($postsFile) || filesize($postsFile)>16777216)throw new RuntimeException('Bounded regular CMS batch file required');
    $bytes=file_get_contents(realpath($postsFile),false,null,0,16777217);
    if($bytes===false || strlen($bytes)>16777216)throw new RuntimeException('CMS batch byte limit');
    $parsed=json_decode($bytes,true,512,JSON_THROW_ON_ERROR);
    $data['posts']=\Weact\CmsImport::postBatch($parsed);
}else foreach(['pages','posts']as$kind){
    $file=$directory.'/cms-'.$kind.'.json';$parsed=json_decode(file_get_contents($file),true,512,JSON_THROW_ON_ERROR);
    $data[$kind]=$parsed['records']??$parsed;
    if(!is_array($data[$kind]) || count($data[$kind])>40)throw new RuntimeException('Bounded CMS collection required');
    foreach($data[$kind]as&$record)$record=\Weact\CmsImport::record($record,$kind==='pages');unset($record);
}
if(!$incremental && (count($data['pages'])!==4 || count(array_unique(array_column($data['pages'],'slug')))!==4))throw new RuntimeException('Four CMS pages required');
$admins=get_users(['role'=>'administrator','number'=>1]);if(!$admins)throw new RuntimeException('CMS import administrator missing');
wp_set_current_user($admins[0]->ID);\Weact\Cms::grantRoles();
require_once ABSPATH.'wp-admin/includes/file.php';require_once ABSPATH.'wp-admin/includes/media.php';require_once ABSPATH.'wp-admin/includes/image.php';
$stats=['pages_created'=>0,'posts_created'=>0,'legacy_migrated'=>0,'preserved'=>0,'images'=>0,'images_skipped'=>0,'resumed'=>0];
$legacy=$wpdb->get_results("SELECT c.*,sr.source_url,sr.observed_at FROM {$wpdb->prefix}weact_contents c JOIN {$wpdb->prefix}weact_source_records sr ON sr.content_id=c.id WHERE sr.source_system='weact_public' AND sr.mapping_status='mapped' AND c.deleted_at IS NULL GROUP BY c.id",ARRAY_A);
$legacyBySource=[];foreach($legacy as$row)$legacyBySource[$row['source_url']]=$row;
$records=[];foreach($data['pages']as$r)$records[]=['type'=>'weact_page','record'=>$r];foreach($data['posts']as$r)$records[]=['type'=>'weact_story','record'=>$r];
$seen=array_column($data['posts'],'source_url');
if(!$incremental)foreach($legacyBySource as$url=>$row)if(!in_array($url,$seen,true)){
    $records[]=['type'=>'weact_story','record'=>['title'=>$row['title'],'summary'=>$row['summary']?:'',
        'body_html'=>\Weact\CmsImport::blocks($row['body_html']?:''),'source_url'=>$url,'observed_at'=>$row['observed_at'],
        'published_at'=>$row['source_published_at'],'kind'=>$row['kind'],'media_urls'=>[]]];
}
foreach($records as$entry){
    $type=$entry['type'];$r=$entry['record'];
    $existing=get_posts(['post_type'=>$type,'post_status'=>['publish','draft','pending','private','future','trash'],
        'numberposts'=>1,'meta_query'=>['relation'=>'OR',
            ['key'=>'_weact_source_url','value'=>$r['source_url']],
            ['key'=>'_weact_cms_import_source_url','value'=>$r['source_url']]]]);
    if(!$existing && $type==='weact_page')$existing=get_posts(['post_type'=>$type,'post_status'=>'any','name'=>$r['slug'],'numberposts'=>1]);
    $fingerprint=hash('sha256',wp_json_encode($r));
    $resume=false;$id=0;
    if($existing){
        $candidate=$existing[0];
        $resume=get_post_meta($candidate->ID,'_weact_cms_import_state',true)==='pending'
            && get_post_meta($candidate->ID,'_weact_cms_import_fingerprint',true)===$fingerprint
            && $candidate->post_status==='draft' && (int)$candidate->post_author===(int)$admins[0]->ID
            && $candidate->post_title===wp_strip_all_tags($r['title']) && $candidate->post_content===$r['body_html']
            && $candidate->post_excerpt===$r['summary']
            && get_post_meta($candidate->ID,'_weact_source_url',true)===$r['source_url']
            && get_post_meta($candidate->ID,'_weact_source_observed_at',true)===$r['observed_at']
            && get_post_meta($candidate->ID,'_weact_source_published_at',true)===($r['published_at']??'')
            && get_post_meta($candidate->ID,'_weact_cms_content_quality',true)===($r['content_quality']??'')
            && ($type!=='weact_story' || get_post_meta($candidate->ID,'_weact_content_kind',true)===$r['kind']);
        if(!$resume){$stats['preserved']++;continue;}
        $id=$candidate->ID;$stats['resumed']++;
    }
    $old=$type==='weact_story'?($legacyBySource[$r['source_url']]??null):null;
    $meta=['_weact_source_url'=>$r['source_url'],'_weact_cms_import_source_url'=>$r['source_url'],'_weact_source_observed_at'=>$r['observed_at'],'_weact_cms_imported'=>true,'_weact_source_published_at'=>$r['published_at']??'','_weact_cms_import_state'=>'pending','_weact_cms_import_fingerprint'=>$fingerprint];
    if($type==='weact_story')$meta['_weact_content_kind']=$r['kind'];
    if(isset($r['content_quality']))$meta['_weact_cms_content_quality']=$r['content_quality'];
    if($old)$meta['_weact_public_id']=$old['public_id'];
    $post=['post_type'=>$type,'post_status'=>'draft','post_title'=>wp_strip_all_tags($r['title']),
        'post_content'=>$r['body_html'],'post_excerpt'=>$r['summary'],'post_author'=>$admins[0]->ID,'meta_input'=>$meta];
    if($type==='weact_page')$post['post_name']=$r['slug'];
    if(!empty($r['published_at'])){$post['post_date_gmt']=$r['published_at'];$post['post_date']=get_date_from_gmt($r['published_at']);}
    if(!$resume){
        $id=wp_insert_post(wp_slash($post),true);if(is_wp_error($id))throw new RuntimeException('CMS source import failed');
        $stats[$type==='weact_page'?'pages_created':'posts_created']++;if($old)$stats['legacy_migrated']++;
    }
    $images=[];
    // Editorial samples: two photographs per article; no UI icons/partner logos.
    $candidates=$type==='weact_page'?(($r['slug']??'')==='stories'?array_slice($r['media_urls']??[],0,1):[]):array_slice($r['media_urls']??[],0,2);
    foreach($candidates as$media){
        $url=$media['url']??'';$p=parse_url($url);
        if(($p['scheme']??'')!=='https' || ($p['host']??'')!=='weactkorea.org' || isset($p['user']) || isset($p['pass']) || isset($p['port'])
            || !preg_match('#^/base/component/board/board_[0-9]+/u_image/[0-9]+/[^/]+\.(jpg|jpeg|png|webp)$#iD',$p['path']??''))continue;
        $already=get_posts(['post_type'=>'attachment','post_status'=>'inherit','numberposts'=>1,'meta_key'=>'_weact_cms_source_url','meta_value'=>$url]);
        if($already){$attachmentId=$already[0]->ID;}
        else{
            usleep(2200000);
            $response=wp_safe_remote_get($url,['timeout'=>25,'redirection'=>0,'limit_response_size'=>20971521,'user-agent'=>'Mozilla/5.0 WEACT CMS migration']);
            if(is_wp_error($response) || wp_remote_retrieve_response_code($response)!==200){$stats['images_skipped']++;continue;}
            $bytes=wp_remote_retrieve_body($response);if(strlen($bytes)>20971520){$stats['images_skipped']++;continue;}
            $mime=(new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);if(!in_array($mime,['image/jpeg','image/png','image/webp'],true)){$stats['images_skipped']++;continue;}
            $upload=wp_upload_bits('weact-cms-'.wp_generate_uuid4().'.'.['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$mime],null,$bytes);
            if($upload['error'])throw new RuntimeException('CMS source image upload failed');
            $attachmentId=wp_insert_attachment(['post_mime_type'=>$mime,'post_title'=>wp_strip_all_tags($media['alt']??$r['title']),
                'post_parent'=>$id,'post_status'=>'inherit','post_author'=>$admins[0]->ID],$upload['file'],$id,true);
            if(is_wp_error($attachmentId))throw new RuntimeException('CMS source attachment failed');
            update_post_meta($attachmentId,'_weact_cms_source_url',$url);
            wp_update_attachment_metadata($attachmentId,(new \Weact\CmsMedia())->metadata([], $attachmentId));
            update_post_meta($attachmentId,'_wp_attachment_image_alt',wp_strip_all_tags($media['alt']??$r['title']));
            $stats['images']++;
        }
        $src=remove_query_arg('_wpnonce',wp_get_attachment_image_url($attachmentId,'large'));
        $images[]='<!-- wp:image '.wp_json_encode(['id'=>$attachmentId,'sizeSlug'=>'large','linkDestination'=>'none']).' --><figure class="wp-block-image size-large"><img src="'.esc_url($src).'" alt="'.esc_attr($media['alt']??$r['title']).'" class="wp-image-'.$attachmentId.'"/></figure><!-- /wp:image -->';
    }
    $body=$r['body_html'];if($images)$body='<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped">'.implode('',$images).'</figure><!-- /wp:gallery -->'.$body;
    $saved=wp_update_post(wp_slash(['ID'=>$id,'post_content'=>$body,'post_status'=>'publish']),true);
    if(is_wp_error($saved))throw new RuntimeException('CMS source publication failed');
    update_post_meta($id,'_weact_cms_import_state','complete');
}
update_option('weact_cms_live',true,false);
echo wp_json_encode($stats)."\n";
