<?php
declare(strict_types=1);
namespace {
class WP_Post {
    public int $ID=10,$post_author=7,$post_parent=0;
    public string $post_type='weact_story',$post_status='draft',$post_password='',$post_content='<p>원문</p>',$post_title='원문';
}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]) {}}
function get_current_user_id(){return $GLOBALS['actor'];}
function wp_get_environment_type(){return 'staging';}
function get_post($id){return $GLOBALS['posts'][$id]??null;}
function get_post_meta($id,$key,$single=true){$value=$GLOBALS['meta'][$id][$key]??null;return $single?($value??''):($value===null?[]:[$value]);}
function update_post_meta($id,$key,$value){if($GLOBALS['wpdb']->failMeta){$GLOBALS['wpdb']->last_error='private SQL';return false;}$GLOBALS['meta'][$id][$key]=$value;return true;}
function clean_post_cache($id){$GLOBALS['cleared'][]=$id;}
function wp_cache_delete($id,$group){$GLOBALS['cleared'][]=$id;}
function wp_cache_set_posts_last_changed(){}
function wp_slash($value){return $value;}
function wp_generate_uuid4(){return 'a1421946-9047-4c01-b648-994433365967';}
function is_wp_error($value){return $value instanceof WP_Error;}
class UploadDb {
    public string $prefix='weactnew_',$posts='weactnew_posts',$postmeta='weactnew_postmeta',$options='weactnew_options',$last_error='';
    public bool $failMeta=false,$failCommit=false,$acceptedCommit=false,$engineInvalid=false;
    public array $queries=[],$snapshot=[];
    public $onLock=null;
    function prepare($sql,...$args){foreach($args as$a)$sql=preg_replace('/%[ds]/',is_int($a)?(string)$a:"'".$a."'",$sql,1);return$sql;}
    function get_var($sql){$this->queries[]=$sql;if(str_contains($sql,'ENGINE'))return $this->engineInvalid?'MyISAM':'InnoDB';if(str_contains($sql,'FOR UPDATE')){if($this->onLock)($this->onLock)();return 10;}return null;}
    function query($sql){$this->queries[]=$sql;if($sql==='START TRANSACTION')$this->snapshot=unserialize(serialize([$GLOBALS['posts'],$GLOBALS['meta']]));if($sql==='ROLLBACK' && !$this->acceptedCommit)[$GLOBALS['posts'],$GLOBALS['meta']]=$this->snapshot;if($sql==='COMMIT' && $this->failCommit){if($this->acceptedCommit)$this->snapshot=unserialize(serialize([$GLOBALS['posts'],$GLOBALS['meta']]));return false;}return 1;}
}
class UploadStore {
    public array $objects=[],$puts=[],$deletes=[],$inventories=[];
    public int $failAt=0;
    public string $inventoryMode='empty';
    public bool $failDelete=false;
    public $onPut=null,$onInventory=null;
    function inventory($kind,$prefix,$limit){$this->inventories[]=[$kind,$prefix,$limit];if($this->onInventory)($this->onInventory)();if($this->inventoryMode==='failure')throw new RuntimeException('private S3 credentials');$result=['items'=>$this->inventoryMode==='occupied'?[['key'=>$prefix.'existing']]:[],'truncated'=>$this->inventoryMode==='truncated','next_token'=>$this->inventoryMode==='truncated'?'next':null];if($this->inventoryMode==='missing')unset($result['next_token']);return$result;}
    function put($kind,$key,$bytes,$mime){$this->puts[]=[$kind,$key];$this->objects[$kind.':'.$key]=$bytes;if($this->onPut)($this->onPut)(count($this->puts));if(count($this->puts)===$this->failAt)throw new RuntimeException('private S3 credentials');}
    function delete($kind,$key){$this->deletes[]=[$kind,$key];if($this->failDelete)throw new RuntimeException('private delete failure');unset($this->objects[$kind.':'.$key]);}
}
$checks=0;
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
function resetFixture(){
    $GLOBALS['posts']=[10=>new WP_Post()];$GLOBALS['meta']=[10=>['_weact_next_cms_fixture_run'=>'b1421946-9047-4c01-b648-994433365967']];
    $GLOBALS['actor']=7;$GLOBALS['allowed']=true;$GLOBALS['sessionValid']=true;$GLOBALS['failInsert']=false;$GLOBALS['failAsset']=false;$GLOBALS['onAsset']=null;$GLOBALS['cleared']=[];
    $GLOBALS['wpdb']=new UploadDb();$GLOBALS['store']=new UploadStore();
    putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');putenv('WEACT_DATA_SCOPE=weact-new');
}
}
namespace Weact {
class CmsBridge {
    static function postFor($resource,$id,$operation='view'){if(!$GLOBALS['sessionValid'])return new \WP_Error('AUTH_REQUIRED','',['status'=>401]);return $GLOBALS['allowed'] && $resource==='stories.rescue'?\get_post($id):new \WP_Error('FORBIDDEN','',['status'=>403]);}
    static function refreshSession(){return $GLOBALS['sessionValid']?['actor'=>['id'=>$GLOBALS['actor']]]:new \WP_Error('AUTH_REQUIRED','',['status'=>401]);}
    static function version($post){return 'sha256:'.hash('sha256',serialize($post));}
}
class CmsMedia {
    const META='_weact_cms_media';
    function storePrepared(string $bytes,string $mime,string $uuid,array $variants,object $store):array {
        $ext=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$mime];$original="cms/originals/$uuid/v1/source.$ext";
        $store->put('originals',$original,$bytes,$mime);$manifest=['uuid'=>$uuid,'version'=>1,'original'=>['key'=>$original,'sha256'=>hash('sha256',$bytes),'mime'=>$mime,'bytes'=>strlen($bytes)],'variants'=>[]];
        foreach(['card_320','card_640','detail_960','detail_1600']as$name){$v=$variants[$name];$key="cms/derivatives/$uuid/v1/".ImageProcessor::VERSION."/$name.webp";$store->put('derivatives',$key,$v['bytes'],'image/webp');$manifest['variants'][$name]=['key'=>$key,'sha256'=>$v['sha256'],'width'=>$v['width'],'height'=>$v['height'],'bytes'=>strlen($v['bytes']),'mime'=>'image/webp'];}return$manifest;
    }
    function insertBridgeAttachment(\WP_Post $owner,string $resource,array $manifest,array $pending,int &$createdId):int {
        $createdId=20;$attachment=new \WP_Post();$attachment->ID=20;$attachment->post_type='attachment';$attachment->post_status='inherit';$attachment->post_parent=$owner->ID;$attachment->post_author=\get_current_user_id();
        $GLOBALS['posts'][20]=$attachment;$GLOBALS['meta'][20]=[self::META=>$manifest,'_weact_next_cms_pending_media'=>$pending];
        if($GLOBALS['failInsert'])throw new \RuntimeException('native hook private error');return 20;
    }
    function bridgeAsset(\WP_Post $owner,string $resource,int $attachment):?array {
        if($GLOBALS['failAsset'])return null;$m=\get_post_meta($attachment,self::META,true);if(!$m)return null;if($GLOBALS['onAsset'])($GLOBALS['onAsset'])();
        $identity=static fn($name)=>['resource'=>$resource,'id'=>'wp:'.$owner->ID,'attachment'=>$attachment,'uuid'=>$m['uuid'],'version'=>1,'sha'=>$m['variants'][$name]['sha256'],'variant'=>$name];
        return ['id'=>$attachment,'alt'=>'','caption'=>'','width'=>$m['variants']['detail_960']['width'],'height'=>$m['variants']['detail_960']['height'],'thumbnail'=>$identity('card_320'),'image'=>$identity('detail_960')];
    }
}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMutation.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsUploadInput.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsUpload.php';
use Weact\CmsUpload as U;use Weact\CmsBridge as B;
resetFixture();$image=imagecreatetruecolor(4,3);ob_start();imagepng($image);$bytes=ob_get_clean();imagedestroy($image);
$query=['resource'=>'stories.rescue','id'=>'10','version'=>B::version($posts[10]),'mutationId'=>'c1421946-9047-4c01-b648-994433365967'];
$create=static fn($q=null,$payload=null,$mime='image/png')=>(new U(static fn()=>$GLOBALS['store']))->create($q??$GLOBALS['query'],$mime,$payload??$GLOBALS['bytes']);
$before=serialize($posts[10]);$beforeVersion=B::version($posts[10]);
$result=$create();check(array_search('SET TRANSACTION ISOLATION LEVEL READ COMMITTED',$wpdb->queries,true)!==false
    && array_search('SET TRANSACTION ISOLATION LEVEL READ COMMITTED',$wpdb->queries,true)<array_search('START TRANSACTION',$wpdb->queries,true),'fresh committed authorization reads inside transaction');check(is_array($result),'valid image upload commits');check($result['id']==='wp:10' && $result['pending']===true && $result['asset']['id']===20,'safe upload response');
check(array_keys($result)===['resource','id','mutationId','expiresAt','pending','asset'],'response contains only approved fields');
check(!str_contains(json_encode($result),'cms/originals') && !str_contains(json_encode($result),'cms/derivatives'),'response excludes object keys');
check($result['expiresAt']>time()*1000 && $result['expiresAt']<=(time()+1800)*1000,'pending expiry bounded to thirty minutes');
check(count($store->puts)===5 && count($store->objects)===5,'original and four derivatives persisted');check(count($store->inventories)===2 && $store->inventories[0][2]===1,'both UUID prefixes inventoried before writes');
check(serialize($posts[10])===$before && B::version($posts[10])===$beforeVersion,'canonical owner content and version untouched');
check(U::mayReadPending($posts[10],20,'stories.rescue'),'own pending attachment view allowed');
$again=$create();check($again===$result && count($store->puts)===5,'same UUID retry returns same attachment without S3 writes');
check(array_keys($meta[10])===['_weact_next_cms_fixture_run','_weact_next_cms_upload_receipts'],'owner metadata only gains upload receipt');
check(count($posts)===2 && $posts[20]->post_type==='attachment','upload creates no revision or domain post');
check($create(null,null,'image/jpeg')->data['status']===409,'same UUID different declared MIME conflicts before decode');
$changed=$query;$changed['version']='sha256:'.str_repeat('a',64);check($create($changed)->data['status']===409,'same UUID changed payload conflict');
$stale=$query;$stale['mutationId']='d1421946-9047-4c01-b648-994433365967';$stale['version']='sha256:'.str_repeat('b',64);check($create($stale)->data['status']===409,'new UUID stale version conflict');check(count($store->puts)===5,'conflicts never write objects');

foreach(['actor','author','parent','resource','fixture','expiry','futureExpiry','state','extra','receipt','fenced','scope','policy','session','ownerVersion','attachmentTrash','attachmentType','pendingType','receiptExtra']as$case){
    resetFixture();$result=$create();$pending=&$meta[20]['_weact_next_cms_pending_media'];
    switch($case){case'actor':$actor=9;break;case'author':$posts[20]->post_author=9;break;case'parent':$posts[20]->post_parent=11;break;case'resource':$pending['resource']='stories.press';break;case'fixture':$pending['fixtureRun']='a1421946-9047-4c01-b648-994433365967';break;case'expiry':$pending['expiresAt']=(time()-1)*1000;break;case'futureExpiry':$pending['expiresAt']=(time()+1801)*1000;break;case'state':$pending['state']='saved';break;case'extra':$pending['url']='private';break;case'receipt':unset($meta[10]['_weact_next_cms_upload_receipts']);break;case'fenced':$meta[20]['_weact_cms_media_fenced']='1';break;case'scope':putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');break;case'policy':$allowed=false;break;case'session':$sessionValid=false;break;case'ownerVersion':$posts[10]->post_content='<p>changed</p>';break;case'attachmentTrash':$posts[20]->post_status='trash';break;case'attachmentType':$posts[20]->post_type='weact_story';break;case'pendingType':$pending['actor']='7';break;case'receiptExtra':$meta[10]['_weact_next_cms_upload_receipts'][$query['mutationId']]['url']='private';break;}
    check(!U::mayReadPending($posts[10],20,'stories.rescue'),'pending read closes after '.$case);
}
resetFixture();$allowed=false;check($create()->data['status']===403 && !$store->puts,'permission before CPU and storage');
resetFixture();putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');check($create()->data['status']===503 && !$store->puts,'default write gate');
resetFixture();$meta[10]['_weact_next_cms_fixture_run']='';check($create()->data['status']===403 && !$store->puts,'unmarked customer source denied');
resetFixture();$wpdb->onLock=static function(){$GLOBALS['allowed']=false;};check($create()->data['status']===403 && !$store->puts,'policy revoked at owner lock');
resetFixture();$wpdb->onLock=static function(){$GLOBALS['sessionValid']=false;};check($create()->data['status']===401 && !$store->puts,'session revoked at owner lock');
resetFixture();check($create(null,str_repeat('x',12))->data['status']===422 && !$store->puts,'invalid image decoding never writes');
resetFixture();$wpdb->engineInvalid=true;check($create()->data['status']===503 && !$store->puts,'transaction engines required');
foreach(['occupied','truncated','failure','missing']as$mode){resetFixture();$store->inventoryMode=$mode;check($create()->data['status']===503 && !$store->puts && !$store->deletes,'uncertain or nonempty UUID inventory never writes or deletes '.$mode);}
resetFixture();$store->onInventory=static function(){$GLOBALS['allowed']=false;};check($create()->data['status']===403 && !$store->puts && !$store->deletes,'inventory latency permission revocation gates first PUT');
foreach([1,2,3,4,5]as$position){resetFixture();$store->failAt=$position;$error=$create();check($error->data['status']===503 && !str_contains($error->message,'credentials'),'S3 failure sanitized '.$position);check(!$store->objects && count($store->deletes)===5 && !isset($posts[20]),'exact planned keys compensated '.$position);}
foreach(['policy','session','version']as$gate){resetFixture();$store->onPut=static function($n)use($gate){if($n!==5)return;if($gate==='policy')$GLOBALS['allowed']=false;if($gate==='session')$GLOBALS['sessionValid']=false;if($gate==='version')$GLOBALS['posts'][10]->post_content='<p>changed</p>';};$error=$create();check($error->data['status']===($gate==='policy'?403:($gate==='session'?401:409)),'post-storage gate '.$gate);check(!$store->objects && !isset($posts[20]),'post-storage revocation compensates '.$gate);}
resetFixture();$failInsert=true;check($create()->data['status']===503,'native synchronous hook failure sanitized');check(!isset($posts[20]) && !$store->objects && in_array(20,$cleared,true),'native insertion rollback evicts early attachment ID');
resetFixture();$wpdb->failMeta=true;check($create()->data['status']===503,'receipt SQL failure rejected');check(!isset($posts[20]) && !$store->objects,'receipt failure rolls back native attachment and keys');
resetFixture();$failAsset=true;check($create()->data['status']===503 && !isset($posts[20]) && !$store->objects,'unavailable safe asset never commits');
foreach(['policy','session','version']as$gate){resetFixture();$onAsset=static function()use($gate){if($gate==='policy')$GLOBALS['allowed']=false;if($gate==='session')$GLOBALS['sessionValid']=false;if($gate==='version')$GLOBALS['posts'][10]->post_content='<p>changed</p>';};$error=$create();check($error->data['status']===($gate==='policy'?403:($gate==='session'?401:409)),'final metadata latency gate '.$gate);check(!$store->objects && !isset($posts[20]),'final metadata failure compensates '.$gate);}
resetFixture();$receipts=[];for($i=0;$i<20;$i++)$receipts[sprintf('%08x-0000-0000-0000-000000000000',$i)]=['actor'=>7,'requestHash'=>str_repeat('a',64),'attachment'=>100+$i,'version'=>$query['version']];$meta[10]['_weact_next_cms_upload_receipts']=$receipts;
check($create()->data['status']===400 && !$store->puts && $meta[10]['_weact_next_cms_upload_receipts']===$receipts,'full receipt capacity refuses new uploads without discarding retry evidence');
resetFixture();$result=$create();for($i=0;$i<19;$i++)$meta[10]['_weact_next_cms_upload_receipts'][sprintf('%08x-0000-0000-0000-000000000000',$i)]=['actor'=>7,'requestHash'=>str_repeat('a',64),'attachment'=>100+$i,'version'=>$query['version']];check($create()===$result && count($store->puts)===5,'full receipt capacity still permits existing idempotent retry');
resetFixture();$store->failAt=1;$store->failDelete=true;check($create()->data['status']===503 && count($store->deletes)===5 && count($store->objects)===1 && !isset($posts[20]),'failed compensation retains inaccessible private orphan and tries only planned keys');
resetFixture();$wpdb->failCommit=true;$wpdb->acceptedCommit=true;$error=$create();check($error->data['status']===503,'ambiguous accepted commit returns unavailable');check(count($store->objects)===5 && !$store->deletes && isset($posts[20]),'ambiguous commit retains private keys and accepted attachment');$wpdb->failCommit=false;$again=$create();check(is_array($again) && $again['asset']['id']===20 && count($store->puts)===5,'accepted commit retry recovers receipt');
check((bool)array_filter($wpdb->queries,static fn($sql)=>str_contains($sql,'FOR UPDATE')),'owner SQL row lock used');
echo 'Next CMS upload '.$checks." assertions passed\n";
}
