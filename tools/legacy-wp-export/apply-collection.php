<?php
global $wpdb,$prefix,$checkedVersions,$checkedReceipts;
/** Explicit user-directed staging import, separate from the synthetic dry-run CLI.
 * Originals/old fixtures are retained. Facts, media and final publication are separate
 * resumable phases; this is not a production atomic DB/S3 rollback mechanism. */
if(wp_get_environment_type()!=='staging' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $wpdb->prefix!=='weactnew_' || getenv('WEACT_COLLECTION_APPLY')!=='1')throw new RuntimeException('Explicit scoped staging import only');
require_once '/workspace/wp-content/plugins/weact-core/src/CollectionPlan.php';
require_once '/workspace/wp-content/plugins/weact-core/src/CollectionGuard.php';
use Weact\CollectionPlan;
use Weact\CollectionGuard;
use Weact\Repository;
use Weact\Media;
use Weact\Storage;
$wpdb->suppress_errors(true);
const WEACT_COLLECTION_ACTOR='weact-public-import-2026-10-09';
function collection_check($value){global $wpdb;if($value===false || $wpdb->last_error)throw new RuntimeException('Collection database operation failed');return $value;}
function collection_rows(string $sql):array {global $wpdb;$rows=$wpdb->get_results($sql,ARRAY_A);if($rows===null || $wpdb->last_error)throw new RuntimeException('Collection query failed');return $rows;}
function collection_digest(array $value):string {
    $ordered=static function(array $v)use(&$ordered):array {if(!array_is_list($v))ksort($v,SORT_STRING);foreach($v as&$item)if(is_array($item))$item=$ordered($item);return $v;};
    return hash('sha256',json_encode($ordered($value),JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));
}
function collection_json(string $path):array {
    if(!is_file($path) || is_link($path) || filesize($path)>8388608)throw new RuntimeException('Collection input unavailable');
    $doc=json_decode(file_get_contents($path),true,64,JSON_THROW_ON_ERROR);
    if(!is_array($doc))throw new RuntimeException('Collection JSON object required');return $doc;
}
$path='/workspace/collection/prepared-animals.json';$doc=collection_json($path);$plan=CollectionPlan::validate($doc);
if(count($plan)!==155)throw new RuntimeException('Expected canonical collection of 155 animals');
$hash=hash_file('sha256',$path);$prefix=$wpdb->prefix.'weact_';$repo=new Repository($wpdb);$media=new Media($wpdb,new Storage());
$phase=getenv('WEACT_COLLECTION_PHASE')?:'facts';
if(!in_array($phase,['check','facts','media','publish','verify'],true))throw new RuntimeException('Unknown collection phase');
$batchRows=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}import_batches WHERE manifest_sha256=%s",$hash));
if(!$batchRows && $phase!=='check' && $phase!=='verify'){
    collection_check($wpdb->insert($prefix.'import_batches',['public_id'=>wp_generate_uuid4(),'manifest_sha256'=>$hash,'state'=>'running','started_at'=>gmdate('Y-m-d H:i:s'),'report_key'=>'collection-user-directed-2026-10-09']));
    $batchRows=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}import_batches WHERE manifest_sha256=%s",$hash));
}
$batch=$batchRows[0]??null;
$checkedVersions=[];$checkedReceipts=[];
$stats=['phase'=>$phase,'planned'=>count($plan),'created'=>0,'existing'=>0,'photos'=>0,'galleries'=>0,'published'=>0,'hidden_synthetic'=>0];
function collection_receipt(array $record,array $row,int $batchId,string $status,array $photos=[],array $provenance=[],array $unavailable=[]):void {
    global $wpdb,$prefix,$checkedVersions,$checkedReceipts;
    $raw=['observation'=>$record['observation'],'mapping_notes'=>$record['mapping_notes'],'import'=>['projection_sha256'=>Weact\CollectionPlan::fingerprint($record['animal']),'version'=>$row['version'],'photo_assets'=>array_column($photos,'public_id'),'gallery_snapshot'=>$photos,'photo_provenance'=>$provenance,'unavailable_photos'=>$unavailable,'actor'=>WEACT_COLLECTION_ACTOR]];
    $fields=['source_system'=>'weact_public','source_key'=>$record['source_key'],'source_url'=>$record['observation']['source_url'],'observed_at'=>$record['observed_at'],'entity_kind'=>'animal','animal_id'=>$row['id'],'batch_id'=>$batchId,'mapping_status'=>$status,'raw_fields'=>json_encode($raw,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)];
    $old=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s FOR UPDATE",$record['source_key']));
    if($old){
        if(!isset($checkedReceipts[$record['source_key']]))throw new RuntimeException('Unexpected source receipt');
        CollectionGuard::assertReceipt($old[0],$checkedReceipts[$record['source_key']]);
        if((int)$old[0]['animal_id']!==$row['id'] || (int)$old[0]['batch_id']!==$batchId)throw new RuntimeException('Source receipt ownership changed');
        collection_check($wpdb->update($prefix.'source_records',$fields,['id'=>$old[0]['id']]));
    }else{
        if(isset($checkedReceipts[$record['source_key']]))throw new RuntimeException('Source receipt disappeared');
        collection_check($wpdb->insert($prefix.'source_records',$fields));
    }
    $checkedReceipts[$record['source_key']]=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s",$record['source_key']))[0];
    $checkedVersions[$record['animal']['public_id']]=$row['version'];
}
function collection_option(string $key,array $value):void {
    global $wpdb;
    CollectionGuard::persistedOption($key,$value,
        function($name,$data)use($wpdb){$result=update_option($name,$data,false);if($wpdb->last_error)throw new RuntimeException('Option write failed');return $result;},
        function($name)use($wpdb){$result=get_option($name,new stdClass());if($wpdb->last_error)throw new RuntimeException('Option read failed');return $result;});
}

// Complete identity/content preflight before changing any existing record.
foreach($plan as$r){
    $a=$r['animal'];$identity=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s",$r['source_key']));
    $current=$repo->get($a['public_id']);if($wpdb->last_error)throw new RuntimeException('Animal query failed');
    $slug=collection_rows($wpdb->prepare("SELECT public_id FROM {$prefix}animals WHERE slug=%s",$a['slug']));
    if($slug && $slug[0]['public_id']!==$a['public_id'])throw new RuntimeException('Collection slug collision');
    if($identity){
        $raw=json_decode($identity[0]['raw_fields']??'',true,64,JSON_THROW_ON_ERROR);
        if(!$current || (int)$identity[0]['animal_id']!==$current['id'] || !$batch || (int)$identity[0]['batch_id']!==(int)$batch['id'] || ($raw['import']['projection_sha256']??null)!==CollectionPlan::fingerprint($a))throw new RuntimeException('Collection receipt mismatch');
        CollectionGuard::assertSource($identity[0],array_replace($r,['animal_id'=>$current['id']]),(int)$batch['id'],$current['publication_status']==='draft'?'needs_review':'mapped');
        $checkedVersions[$a['public_id']]=$current['version'];$checkedReceipts[$r['source_key']]=$identity[0];
        if(($raw['observation']??null)!==$r['observation'] || ($raw['mapping_notes']??null)!==$r['mapping_notes'] || ($raw['import']['version']??null)!==$current['version'] || $current['deleted_at']!==null)throw new RuntimeException('Source record or operator revision changed');
        $gallery=collection_rows($wpdb->prepare("SELECT m.public_id,am.alt_text alt FROM {$prefix}animal_media am JOIN {$prefix}media_assets m ON m.id=am.asset_id WHERE am.animal_id=%d ORDER BY am.position",$current['id']));
        if($gallery!==($raw['import']['gallery_snapshot']??[]))throw new RuntimeException('Operator gallery changed; refusing overwrite');
        if(!CollectionPlan::matches($current,$a) && !CollectionPlan::matches($current,CollectionPlan::draft($a)))throw new RuntimeException('Operator data changed; import refused');
    }elseif($current){throw new RuntimeException('Existing animal without owned receipt');}
}
if($phase==='check'){echo json_encode($stats)."\n";return;}
if(!$batch)throw new RuntimeException('Import facts must run first');
if($phase==='facts'){
    $unknown=collection_rows("SELECT id,label_ko,active FROM {$prefix}species WHERE code='unknown'");
    if(!$unknown)collection_check($wpdb->insert($prefix.'species',['code'=>'unknown','label_ko'=>'종류 확인 중','active'=>1]));
    elseif($unknown[0]['label_ko']!=='종류 확인 중' || (int)$unknown[0]['active']!==1)throw new RuntimeException('Unknown species configuration conflict');
    foreach($plan as$r){
        $a=$r['animal'];$current=$repo->get($a['public_id']);
        if($current){$stats['existing']++;continue;}
        $repo->save(CollectionPlan::draft($a),'admin',WEACT_COLLECTION_ACTOR,null,'Public website collection requested by user',function(array $row)use($r,$batch){collection_receipt($r,$row,(int)$batch['id'],'needs_review');});
        $stats['created']++;
    }
}
if($phase==='media'){
    $manifest=collection_json('/workspace/artifacts/collection-media/manifest.json');$byId=[];
    foreach($manifest['records']??[]as$r)$byId[$r['public_id']]=$r;
    $mediaPlans=[];
    if(count($byId)!==155)throw new RuntimeException('Incomplete photo manifest');
    foreach($plan as$r){if(!isset($byId[$r['animal']['public_id']]))throw new RuntimeException('Missing owner photo results');$mediaPlans[$r['animal']['public_id']]=CollectionPlan::mediaEntries($r,$byId[$r['animal']['public_id']]);}
    foreach($plan as$record){
        $a=$repo->get($record['animal']['public_id']);if(!$a)throw new RuntimeException('Collection owner missing');
        CollectionGuard::assertVersion($a,$checkedVersions[$a['public_id']]);
        $entry=$byId[$a['public_id']];$verified=$mediaPlans[$a['public_id']];
        if(($entry['source_key']??null)!==$record['source_key'])throw new RuntimeException('Photo source identity mismatch');
        $photos=[];$provenance=[];
        foreach($verified['photos']as$p){
            CollectionPlan::photoUrl($p['url']??null);
            if(!in_array($p['url'],$record['gallery_urls'],true))throw new RuntimeException('Unobserved gallery URL');
            if(!preg_match('#^artifacts/collection-media/[a-f0-9]{64}\.(jpg|png|webp)$#D',$p['path']??''))throw new RuntimeException('Untrusted downloaded path');
            $file='/workspace/'.$p['path'];
            if(!is_file($file) || is_link($file) || filesize($file)>20971520 || !hash_equals($p['sha256'],hash_file('sha256',$file)))throw new RuntimeException('Downloaded photo changed');
            $bytes=file_get_contents($file);$mime=(new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
            if($mime!==$p['mime'])throw new RuntimeException('Downloaded photo MIME mismatch');
            $asset=$media->ingest($a['public_id'],$bytes,$mime,rawurldecode(basename(parse_url($p['url'],PHP_URL_PATH))),'admin',WEACT_COLLECTION_ACTOR,hash('sha256',$p['url']));unset($bytes);
            $evidence='User requested import of collected official WEACT site materials on 2026-10-09 for this staging redesign. Source: '.$p['url'].'. This records project authorization, not independent copyright ownership.';
            if($asset['uploaded_by_ref']!==WEACT_COLLECTION_ACTOR || !((($asset['rights_status']==='pending') && ($asset['rights_evidence']===null)) || ($asset['rights_status']==='authorized' && $asset['rights_evidence']===$evidence)))throw new RuntimeException('Operator rights review changed; refusing override');
            $asset=$media->process($asset['public_id'],'admin',WEACT_COLLECTION_ACTOR);
            // Processing returns a fresh state; preserve intervening operator review.
            if($asset['uploaded_by_ref']!==WEACT_COLLECTION_ACTOR || !((($asset['rights_status']==='pending') && ($asset['rights_evidence']===null)) || ($asset['rights_status']==='authorized' && $asset['rights_evidence']===$evidence)))throw new RuntimeException('Operator rights review changed; refusing override');
            if($asset['rights_status']==='pending')$media->approveRights($asset['public_id'],'authorized',$evidence,'admin',WEACT_COLLECTION_ACTOR,array_intersect_key($asset,array_flip(['asset_version','rights_status','rights_evidence','uploaded_by_ref'])));

            $photos[]=['public_id'=>$asset['public_id'],'alt'=>$a['name'].' · 위액트 공식 사이트 사진'];
            $provenance[]=['public_id'=>$asset['public_id'],'url'=>$p['url'],'sha256'=>$p['sha256']];$stats['photos']++;
        }
        // An entirely broken source gallery is retained as explicit unavailable URLs.
        $existing=collection_rows($wpdb->prepare("SELECT m.public_id,m.uploaded_by_ref,am.alt_text FROM {$prefix}animal_media am JOIN {$prefix}media_assets m ON m.id=am.asset_id WHERE am.animal_id=%d ORDER BY am.position",$a['id']));
        foreach($existing as$p)if($p['uploaded_by_ref']!==WEACT_COLLECTION_ACTOR)throw new RuntimeException('Operator gallery changed; refusing overwrite');
        $latestReceipt=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s",$record['source_key']));
        CollectionGuard::assertReceipt($latestReceipt[0]??[],$checkedReceipts[$record['source_key']]);
        if(array_column($existing,'public_id')!==array_column($photos,'public_id')){$a=$media->setGallery($a['public_id'],$photos,'admin',WEACT_COLLECTION_ACTOR,$checkedVersions[$a['public_id']]);$stats['galleries']++;}
        $identity=collection_rows($wpdb->prepare("SELECT mapping_status,raw_fields FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s",$record['source_key']));
        $receipt=json_decode($identity[0]['raw_fields'],true,64,JSON_THROW_ON_ERROR);
        $ids=array_column($photos,'public_id');
        if(($receipt['import']['photo_assets']??null)!==$ids || ($receipt['import']['version']??null)!==$a['version'] || ($receipt['import']['unavailable_photos']??null)!==$verified['unavailable']){
            // Source provenance follows a versioned save; the S3 calls above are outside it.
            $repo->save(['public_id'=>$a['public_id']],'admin',WEACT_COLLECTION_ACTOR,$a['version'],'Record imported photo provenance',function(array $row)use($record,$batch,$identity,$photos,$provenance,$verified){collection_receipt($record,$row,(int)$batch['id'],$identity[0]['mapping_status'],$photos,$provenance,$verified['unavailable']);});
        }
        CollectionGuard::assertVersion($repo->get($a['public_id'])??[],$checkedVersions[$a['public_id']]);
        if($stats['galleries']%10===0)fwrite(STDERR,'Collection media progress: '.$stats['photos']." photos\n");
    }
}
if($phase==='publish'){
    // Every observed URL must be imported or explicitly unavailable at the source.
    foreach($plan as$r){
        $a=$repo->get($r['animal']['public_id']);if(!$a)throw new RuntimeException('Incomplete facts');
        $photos=collection_rows($wpdb->prepare("SELECT m.public_id,m.processing_status,m.rights_status FROM {$prefix}animal_media am JOIN {$prefix}media_assets m ON m.id=am.asset_id WHERE am.animal_id=%d",$a['id']));
        $source=collection_rows($wpdb->prepare("SELECT raw_fields FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s",$r['source_key']));
        $receipt=json_decode($source[0]['raw_fields'],true,64,JSON_THROW_ON_ERROR);
        $provenance=$receipt['import']['photo_provenance']??[];$missing=$receipt['import']['unavailable_photos']??[];
        $covered=array_merge(array_column($provenance,'url'),array_column($missing,'url'));sort($covered,SORT_STRING);$expected=$r['gallery_urls'];sort($expected,SORT_STRING);
        if($covered!==$expected || count($photos)!==count($provenance))throw new RuntimeException('Imported gallery coverage incomplete');
        foreach($photos as$p)if($p['processing_status']!=='ready' || $p['rights_status']!=='authorized')throw new RuntimeException('Photo not ready for publication');
    }
    $fixtures=collection_json('/workspace/fixtures/animals.json');$hide=[];$hideGallery=[];
    $baseline=collection_json('/workspace/artifacts/collection-fixture-baseline.json');$baselineById=[];
    foreach($baseline['animals']as$b)$baselineById[$b['public_id']]=$b;
    $hiddenBaseline=get_option('weact_collection_hidden_baseline',[]);
    foreach($fixtures['animals']as$f){
        $a=$repo->get($f['public_id']);if(!$a)continue;
        if($a['name']!==$f['name'] || $a['slug']!==$f['slug'])throw new RuntimeException('Fixture identity changed; refusing hide');
        $events=collection_rows($wpdb->prepare("SELECT actor_ref FROM {$prefix}animal_state_events WHERE animal_id=%d",$a['id']));
        foreach($events as$event)if(!in_array($event['actor_ref'],['synthetic-fixture-seed',WEACT_COLLECTION_ACTOR],true))throw new RuntimeException('Fixture operator changes; refusing hide');
        $raw=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}animals WHERE public_id=%s",$a['public_id']))[0];
        $gallery=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}animal_media WHERE animal_id=%d ORDER BY position,asset_id",$a['id']));
        $expected=$a['publication_status']==='hidden'?($hiddenBaseline[$a['public_id']]??null):($baselineById[$a['public_id']]??null);
        if(!$expected || !hash_equals($expected['row_sha256'],collection_digest($raw)) || !hash_equals($expected['gallery_sha256'],collection_digest($gallery)))throw new RuntimeException('Synthetic fixture changed since backup; refusing hide');
        $hide[]=$a;$hideGallery[$a['public_id']]=$expected['gallery_sha256'];
    }
    // Complete article ownership preflight before any final publication/hiding.
    $contents=collection_json('/workspace/fixtures/contents.json');
    $contentBaselineById=[];foreach($baseline['contents']??[]as$b)$contentBaselineById[$b['public_id']]=$b;
    $hiddenContentBaseline=get_option('weact_collection_hidden_content_baseline',[]);
    $syntheticContents=[];
    foreach($contents['contents']as$f){
        $rows=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}contents WHERE public_id=%s",$f['public_id']));
        if(!$rows)continue;
        if($rows[0]['title']!==$f['title'] || $rows[0]['author_ref']!=='synthetic-content-seed')throw new RuntimeException('Synthetic article ownership changed');
        $expected=$rows[0]['publication_status']==='hidden'?($hiddenContentBaseline[$f['public_id']]??null):($contentBaselineById[$f['public_id']]??null);
        if(!$expected || !hash_equals($expected['row_sha256'],collection_digest($rows[0])))throw new RuntimeException('Synthetic article changed since backup; refusing hide');
        $syntheticContents[$f['public_id']]=$rows[0];
    }
    foreach($plan as$r){
        $a=$repo->get($r['animal']['public_id']);
        CollectionGuard::assertVersion($a??[],$checkedVersions[$r['animal']['public_id']]);
        $identity=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s",$r['source_key']));
        CollectionGuard::assertReceipt($identity[0]??[],$checkedReceipts[$r['source_key']]);
        $raw=json_decode($identity[0]['raw_fields'],true,64,JSON_THROW_ON_ERROR);
        if(CollectionPlan::matches($a,$r['animal']) && $identity[0]['mapping_status']==='mapped')continue;
        $repo->save($r['animal'],'admin',WEACT_COLLECTION_ACTOR,$checkedVersions[$a['public_id']],'Publish official public-site snapshot requested by user',function(array $row)use($r,$batch,$raw){collection_receipt($r,$row,(int)$batch['id'],'mapped',$raw['import']['gallery_snapshot']??[],$raw['import']['photo_provenance']??[],$raw['import']['unavailable_photos']??[]);});$stats['published']++;
    }
    foreach($hide as$index=>$a)if($a['publication_status']!=='hidden'){$hide[$index]=$repo->save(['public_id'=>$a['public_id'],'publication_status'=>'hidden'],'admin',WEACT_COLLECTION_ACTOR,$a['version'],'Replace synthetic preview with requested real collection');$stats['hidden_synthetic']++;}
    foreach($syntheticContents as$uuid=>$expected){
        collection_check($wpdb->query('START TRANSACTION'));
        try{
            $current=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}contents WHERE public_id=%s FOR UPDATE",$uuid));
            CollectionGuard::assertReceipt($current[0]??[],$expected);
            if($expected['publication_status']!=='hidden')collection_check($wpdb->update($prefix.'contents',['publication_status'=>'hidden'],['public_id'=>$uuid]));
            $syntheticContents[$uuid]=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}contents WHERE public_id=%s",$uuid))[0];
            collection_check($wpdb->query('COMMIT'));
        }catch(Throwable $e){$wpdb->query('ROLLBACK');throw $e;}
    }
    foreach($hide as$a){
        $raw=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}animals WHERE public_id=%s",$a['public_id']))[0];
        $gallery=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}animal_media WHERE animal_id=%d ORDER BY position,asset_id",$a['id']));
        CollectionGuard::assertVersion($raw,$a['version']);
        CollectionGuard::assertReceipt($repo->get($a['public_id'])??[],$a);
        if(!hash_equals($hideGallery[$a['public_id']],collection_digest($gallery)))throw new RuntimeException('Fixture gallery changed while hiding');
        $hiddenBaseline[$a['public_id']]=['row_sha256'=>collection_digest($raw),'gallery_sha256'=>collection_digest($gallery)];
    }
    collection_option('weact_collection_hidden_baseline',$hiddenBaseline);
    foreach($syntheticContents as$uuid=>$expected){$row=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}contents WHERE public_id=%s",$uuid))[0];CollectionGuard::assertReceipt($row,$expected);$hiddenContentBaseline[$uuid]=['row_sha256'=>collection_digest($row)];}
    collection_option('weact_collection_hidden_content_baseline',$hiddenContentBaseline);
    collection_option('weact_collection_live',['manifest_sha256'=>$hash,'animals'=>155,'source_system'=>'weact_public']);
    collection_check($wpdb->update($prefix.'import_batches',['state'=>'validated','completed_at'=>gmdate('Y-m-d H:i:s')],['id'=>$batch['id']]));
}
if($phase==='verify'){
    $stats['verified_photos']=0;$stats['source_404']=0;
    foreach($plan as$r){
        $a=$repo->get($r['animal']['public_id']);
        CollectionGuard::assertVersion($a??[],$checkedVersions[$r['animal']['public_id']]);
        $source=collection_rows($wpdb->prepare("SELECT * FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s",$r['source_key']));
        CollectionGuard::assertReceipt($source[0]??[],$checkedReceipts[$r['source_key']]);
        $receipt=json_decode($source[0]['raw_fields'],true,64,JSON_THROW_ON_ERROR)['import'];
        $photos=collection_rows($wpdb->prepare("SELECT m.public_id,m.original_sha256,m.processing_status,m.rights_status,m.uploaded_by_ref,(SELECT COUNT(*) FROM {$prefix}media_variants v WHERE v.asset_id=m.id AND v.version=m.asset_version) variant_count FROM {$prefix}animal_media am JOIN {$prefix}media_assets m ON m.id=am.asset_id WHERE am.animal_id=%d ORDER BY am.position",$a['id']));
        $provenance=$receipt['photo_provenance'];$missing=$receipt['unavailable_photos'];
        $covered=array_merge(array_column($provenance,'url'),array_column($missing,'url'));sort($covered,SORT_STRING);$expected=$r['gallery_urls'];sort($expected,SORT_STRING);
        if($covered!==$expected || array_column($photos,'public_id')!==array_column($provenance,'public_id'))throw new RuntimeException('Verified gallery coverage/order mismatch');
        foreach($missing as$error)if($error['error']!=='HTTP Error 404: Not Found')throw new RuntimeException('Unverified missing photo');
        foreach($photos as$i=>$photo){
            if($photo['original_sha256']!==$provenance[$i]['sha256'] || $photo['processing_status']!=='ready' || $photo['rights_status']!=='authorized' || $photo['uploaded_by_ref']!==WEACT_COLLECTION_ACTOR || (int)$photo['variant_count']!==4)throw new RuntimeException('Imported original/variant verification failed');
            $stats['verified_photos']++;
        }
        $stats['source_404']+=count($missing);
    }
    if($stats['verified_photos']!==873 || $stats['source_404']!==6)throw new RuntimeException('Unexpected collection photo totals');
    $counts=[];foreach(['available','preparing','adopted','honorary']as$tab)$counts[$tab]=$repo->publicList(['tab'=>$tab,'limit'=>1])['total'];
    $sources=collection_rows($wpdb->prepare("SELECT COUNT(*) n FROM {$prefix}source_records WHERE source_system='weact_public' AND batch_id=%d AND mapping_status='mapped'",$batch['id']));
    $stats['public_counts']=$counts;$stats['mapped']=(int)$sources[0]['n'];
    if($counts!==['available'=>43,'preparing'=>29,'adopted'=>77,'honorary'=>6] || $stats['mapped']!==155)throw new RuntimeException('Collection public verification failed');
}
echo json_encode($stats,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)."\n";
