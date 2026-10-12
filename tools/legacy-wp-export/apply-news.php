<?php
/** Import three verified factual source-linked news references, not article bodies. */
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_DATA_SCOPE')!=='weact-new' || $wpdb->prefix!=='weactnew_' || getenv('WEACT_COLLECTION_APPLY')!=='1')throw new RuntimeException('Explicit scoped staging news import only');
require_once '/workspace/wp-content/plugins/weact-core/src/CollectionGuard.php';
$wpdb->suppress_errors(true);$prefix=$wpdb->prefix.'weact_';$actor='weact-public-import-2026-10-09';
$path='/workspace/collection/prepared-news.json';$raw=file_get_contents($path);
if($raw===false || strlen($raw)>2097152)throw new RuntimeException('News input unavailable');
$doc=json_decode($raw,true,64,JSON_THROW_ON_ERROR);$records=$doc['records']??[];
if(count($records)!==3 || ($doc['metadata_only']??null)!==true)throw new RuntimeException('Three verified metadata references required');
function news_check($value){global $wpdb;if($value===false || $wpdb->last_error)throw new RuntimeException('News database operation failed');return $value;}
function news_rows(string $sql):array {global $wpdb;$rows=$wpdb->get_results($sql,ARRAY_A);if($rows===null || $wpdb->last_error)throw new RuntimeException('News query failed');return $rows;}
function news_uuid(string $name):string {
    $h=sha1(hex2bin('6ba7b8119dad11d180b400c04fd430c8').$name);$h[12]='5';$h[16]=dechex((hexdec($h[16])&3)|8);
    return substr($h,0,8).'-'.substr($h,8,4).'-'.substr($h,12,4).'-'.substr($h,16,4).'-'.substr($h,20,12);
}
$planned=[];$seen=[];
foreach($records as$r){
    $key=$r['source_key']??'';$observation=$r['raw_observation']??[];
    if(!preg_match('/^board:(7|16|18):([1-9][0-9]*)$/D',$key,$m) || isset($seen[$key]) || ($r['source_system']??null)!=='weact_public' || ($observation['source_key']??null)!==$key || ($observation['source_system']??null)!=='weact_public' || ($observation['status']??null)!=='ok' || ($r['source_url']??null)!==($observation['source_url']??null))throw new RuntimeException('News source identity mismatch');
    if(!Weact\Contents::sourceReference($r['source_url'],$r['metadata_checked_at']??null))throw new RuntimeException('Unsafe news source');
    parse_str(parse_url($r['source_url'],PHP_URL_QUERY)??'',$q);
    if(($q['com_board_id']??null)!==$m[1] || ($q['com_board_idx']??null)!==$m[2] || ($q['com_board_basic']??null)!=='read_form')throw new RuntimeException('News URL identity mismatch');
    foreach(['title','summary','body_text','title_locator','metadata_checked_at']as$field)if(!is_string($r[$field]??null) || trim($r[$field])==='')throw new RuntimeException('News factual metadata required');
    if(mb_strlen($r['title'])>255 || $r['publication_date']!==null || !in_array($r['kind'],['notice','report','story'],true))throw new RuntimeException('Unsupported news projection');
    $uuid=news_uuid('weact_public:'.$key);$projection=['public_id'=>$uuid,'slug'=>'source-'.str_replace(':','-',$key),'kind'=>$r['kind'],'title'=>$r['title'],'summary'=>$r['summary'],'body_html'=>$r['body_text'],'source_published_at'=>null,'publication_status'=>'published','author_ref'=>$actor];
    $planned[]=['record'=>$r,'projection'=>$projection];$seen[$key]=true;
}
$sha=hash('sha256',$raw);$created=0;$existing=0;
news_check($wpdb->query('START TRANSACTION'));
try{
    $batch=news_rows($wpdb->prepare("SELECT * FROM {$prefix}import_batches WHERE manifest_sha256=%s FOR UPDATE",$sha));
    if(!$batch){news_check($wpdb->insert($prefix.'import_batches',['public_id'=>wp_generate_uuid4(),'manifest_sha256'=>$sha,'state'=>'running','started_at'=>gmdate('Y-m-d H:i:s'),'report_key'=>'source-linked-news-2026-10-09']));$batch=news_rows($wpdb->prepare("SELECT * FROM {$prefix}import_batches WHERE manifest_sha256=%s",$sha));}
    $batchId=(int)$batch[0]['id'];
    foreach($planned as$p){
        $r=$p['record'];$projection=$p['projection'];
        $rows=news_rows($wpdb->prepare("SELECT * FROM {$prefix}contents WHERE public_id=%s OR slug=%s FOR UPDATE",$projection['public_id'],$projection['slug']));
        $sources=news_rows($wpdb->prepare("SELECT * FROM {$prefix}source_records WHERE source_system='weact_public' AND source_key=%s FOR UPDATE",$r['source_key']));
        if($rows){
            if(count($rows)!==1 || count($sources)!==1 || (int)$sources[0]['content_id']!==(int)$rows[0]['id'] || (int)$sources[0]['batch_id']!==$batchId || $rows[0]['deleted_at']!==null || (int)$rows[0]['version']!==1)throw new RuntimeException('Existing news ownership/revision changed');
            foreach($projection as$key=>$value)if($rows[0][$key]!==$value)throw new RuntimeException('Operator article changed; refusing overwrite');
            $source=json_decode($sources[0]['raw_fields'],true,64,JSON_THROW_ON_ERROR);
            $observed=(new DateTimeImmutable($r['metadata_checked_at']))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
            $expected=array_replace($sources[0],['source_system'=>'weact_public','source_key'=>$r['source_key'],'source_url'=>$r['source_url'],'observed_at'=>$observed,'entity_kind'=>'content','animal_id'=>null,'mapping_status'=>'mapped','raw_fields'=>json_encode(['verified_metadata'=>$r,'import'=>['actor'=>$actor,'version'=>1]],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)]);
            Weact\CollectionGuard::assertReceipt($sources[0],$expected);
            if(($source['verified_metadata']??null)!==$r)throw new RuntimeException('News provenance changed');
            $existing++;continue;
        }
        if($sources)throw new RuntimeException('Source news already linked elsewhere');
        news_check($wpdb->insert($prefix.'contents',$projection));$id=(int)$wpdb->insert_id;
        $observed=(new DateTimeImmutable($r['metadata_checked_at']))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
        news_check($wpdb->insert($prefix.'source_records',['source_system'=>'weact_public','source_key'=>$r['source_key'],'source_url'=>$r['source_url'],'observed_at'=>$observed,'entity_kind'=>'content','content_id'=>$id,'batch_id'=>$batchId,'mapping_status'=>'mapped','raw_fields'=>json_encode(['verified_metadata'=>$r,'import'=>['actor'=>$actor,'version'=>1]],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)]));$created++;
    }
    news_check($wpdb->update($prefix.'import_batches',['state'=>'validated','completed_at'=>gmdate('Y-m-d H:i:s')],['id'=>$batchId]));
    news_check($wpdb->query('COMMIT'));
}catch(Throwable $e){$wpdb->query('ROLLBACK');throw $e;}
echo json_encode(['metadata_only'=>true,'created'=>$created,'existing'=>$existing,'publication_dates_known'=>0])."\n";
