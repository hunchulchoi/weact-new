<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Storage.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/SigV4.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';
$environment='staging';$seen='';
function wp_get_environment_type(){global $environment;return $environment;}
function wp_remote_request($url,$args){global $seen;$seen=$url;return ['response'=>['code'=>200],'body'=>'synthetic'];}
function is_wp_error($result){return false;}
function wp_remote_retrieve_response_code($result){return $result['response']['code'];}
function wp_remote_retrieve_body($result){return $result['body'];}
foreach(['WEACT_S3_ENDPOINT'=>'http://stage.devfor.link:19000','WEACT_S3_ACCESS_KEY'=>'synthetic-access','WEACT_S3_SECRET_KEY'=>'synthetic-secret','WEACT_S3_REGION'=>'us-east-1','WEACT_S3_BUCKET_STAGING'=>'weact','WEACT_S3_BUCKET_ORIGINALS'=>'weact','WEACT_S3_BUCKET_DERIVATIVES'=>'weact','WEACT_ALLOW_STAGE_HTTP'=>'1','WEACT_DATA_SCOPE'=>'weact-new','WEACT_S3_KEY_PREFIX'=>'weact-new/']as$key=>$value)putenv("$key=$value");
$s=new \Weact\Storage();$s->get('originals','originals/synthetic/v1/source.png');
if($seen!=='http://stage.devfor.link:19000/weact/weact-new/originals/synthetic/v1/source.png')throw new RuntimeException('Stage object namespace missing');
foreach(['http://minio:9000','http://localhost:9000'] as $disallowed){
    putenv('WEACT_S3_ENDPOINT='.$disallowed);
    try{new \Weact\Storage();throw new LogicException('Unscoped HTTP endpoint accepted');}
    catch(RuntimeException $expected){if($expected->getMessage()!=='Storage requires HTTPS or explicit stage configuration')throw $expected;}
}
putenv('WEACT_S3_ENDPOINT=http://stage.devfor.link:19000');
// Deployment explicitly trusts the existing stage Docker service, with the same scope fences.
putenv('WEACT_S3_ENDPOINT=http://minio:9000');putenv('WEACT_ALLOW_STAGE_INTERNAL_S3=1');
$s=new \Weact\Storage();$s->get('originals','originals/synthetic/v1/source.png');
if($seen!=='http://minio:9000/weact/weact-new/originals/synthetic/v1/source.png')throw new RuntimeException('Internal stage storage namespace missing');
foreach(['http://minio:9001','http://minio','http://localhost:9000','http://other-minio:9000'] as $disallowed){
    putenv('WEACT_S3_ENDPOINT='.$disallowed);
    try{new \Weact\Storage();throw new LogicException('Unexpected internal endpoint accepted');}
    catch(RuntimeException $expected){if($expected->getMessage()!=='Storage requires HTTPS or explicit stage configuration')throw $expected;}
}
putenv('WEACT_S3_ENDPOINT=http://minio:9000');
foreach(['production','development'] as $disallowedEnvironment){
    $environment=$disallowedEnvironment;
    try{new \Weact\Storage();throw new LogicException('Internal HTTP accepted outside staging');}
    catch(RuntimeException $expected){if($expected->getMessage()!=='Storage requires HTTPS or explicit stage configuration')throw $expected;}
}
$environment='staging';putenv('WEACT_ALLOW_STAGE_HTTP=0');
try{new \Weact\Storage();throw new LogicException('Internal HTTP accepted without transport opt-in');}catch(RuntimeException $expected){}
putenv('WEACT_ALLOW_STAGE_HTTP=1');putenv('WEACT_DATA_SCOPE=other-app');
try{new \Weact\Storage();throw new LogicException('Internal HTTP accepted for another app');}catch(DomainException $expected){}
putenv('WEACT_DATA_SCOPE=weact-new');putenv('WEACT_S3_KEY_PREFIX=other-app/');
try{new \Weact\Storage();throw new LogicException('Internal HTTP accepted for another prefix');}catch(DomainException $expected){}
putenv('WEACT_S3_KEY_PREFIX=weact-new/');putenv('WEACT_ALLOW_STAGE_INTERNAL_S3=0');
try{new \Weact\Storage();throw new LogicException('Internal HTTP accepted without internal opt-in');}catch(RuntimeException $expected){}
putenv('WEACT_S3_ENDPOINT=http://stage.devfor.link:19000');
$environment='production';try{new \Weact\Storage();throw new RuntimeException('Production HTTP accepted');}catch(RuntimeException $e){if($e->getMessage()==='Production HTTP accepted')throw $e;}
$environment='staging';putenv('WEACT_ALLOW_STAGE_HTTP=0');try{new \Weact\Storage();throw new RuntimeException('Unapproved HTTP accepted');}catch(RuntimeException $e){if($e->getMessage()==='Unapproved HTTP accepted')throw $e;}
putenv('WEACT_ALLOW_STAGE_HTTP=1');putenv('WEACT_S3_KEY_PREFIX=../');try{new \Weact\Storage();throw new RuntimeException('Unsafe namespace accepted');}catch(DomainException $expected){}
echo "stage storage configuration assertions passed\n";
