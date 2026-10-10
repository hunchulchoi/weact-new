<?php
declare(strict_types=1);
define('ARRAY_A','ARRAY_A');
require __DIR__.'/../../wp-content/plugins/weact-core/src/Policy.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Repository.php';
$assertions=0;
function verify(bool $ok,string $message):void {global $assertions;++$assertions;if(!$ok)throw new RuntimeException($message);}
function denied(callable $call,string $class):void {
    try{$call();}catch(Throwable $e){verify(get_class($e)===$class,'Unexpected exception type');return;}
    throw new RuntimeException('Missing expected denial');
}
class PhotoDB {
    public string $prefix='fixture_wp_';public string $last_error='';
    public array $prepared=[];public array $reads=[];public array $writes=[];public $result=[];
    public function prepare($sql,...$args){
        $this->prepared[]=[$sql,$args];
        foreach($args as$arg)$sql=preg_replace('/%d/',is_int($arg)?(string)$arg:'UNSAFE_INPUT',$sql,1);
        return $sql;
    }
    public function get_results($sql,$format){$this->reads[]=[$sql,$format];return $this->result;}
    public function __call($name,$args){$this->writes[]=[$name,$args];throw new RuntimeException('Unexpected database mutation');}
}
function expectedSql(string $prefix):string {
    $p=$prefix.'weact_';
    return "SELECT m.id AS asset_id,m.public_id AS asset_public_id,m.asset_version,m.processing_status,m.rights_status,am.alt_text,am.caption,am.position,v.id AS derivative_id,v.variant,v.version AS derivative_version,v.object_key,v.mime_type,v.byte_size,v.width_px,v.height_px,v.sha256 FROM {$p}animal_media am JOIN {$p}media_assets m ON m.id=am.asset_id LEFT JOIN {$p}media_variants v ON v.asset_id=m.id AND v.version=m.asset_version AND v.variant IN ('card_320','detail_960') WHERE am.animal_id=%d AND m.deleted_at IS NULL ORDER BY am.position,m.id,v.variant LIMIT 81";
}
$animal=['id'=>27,'public_id'=>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','protection_status'=>'in_care','publication_status'=>'published','deleted_at'=>null];
$db=new PhotoDB();$repo=new Weact\Repository($db);
verify(method_exists($repo,'photoRows'),'Shared photoRows method missing');
foreach(['guest','client','worker','unknown',''] as$role)denied(fn()=>$repo->photoRows($animal,$role),DomainException::class);
foreach(['operator','admin']as$role){
    denied(fn()=>$repo->photoRows(array_replace($animal,['deleted_at'=>'2026-10-10 00:00:00']),$role),DomainException::class);
    foreach([0,-1,'27','27 OR 1=1',27.0,true,false,null,[]]as$id)denied(fn()=>$repo->photoRows(array_replace($animal,['id'=>$id]),$role),DomainException::class);
    $missing=$animal;unset($missing['id']);denied(fn()=>$repo->photoRows($missing,$role),DomainException::class);
}
denied(fn()=>$repo->photoRows(array_replace($animal,['protection_status'=>'deceased']),'operator'),DomainException::class);
verify($db->prepared===[] && $db->reads===[] && $db->writes===[],'Denied photo queries must not touch database');

$ready=['asset_id'=>'7','asset_public_id'=>'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','asset_version'=>'3','processing_status'=>'ready','rights_status'=>'authorized','alt_text'=>'구조 동물 사진','caption'=>"원본 설명\n둘째 줄",'position'=>'0',
    'derivative_id'=>'9','variant'=>'card_320','derivative_version'=>'3','object_key'=>'server-only/photos/v3/card_320.webp','mime_type'=>'image/webp','byte_size'=>'1200','width_px'=>'320','height_px'=>'240','sha256'=>str_repeat('a',64)];
$detail=array_replace($ready,['derivative_id'=>'10','variant'=>'detail_960','object_key'=>'server-only/photos/v3/detail_960.webp','width_px'=>'960','height_px'=>'720']);
$pending=array_replace($ready,['asset_id'=>'8','asset_public_id'=>'cccccccc-cccc-4ccc-8ccc-cccccccccccc','processing_status'=>'queued','rights_status'=>'pending_review','position'=>'1']);
foreach(['derivative_id','variant','derivative_version','object_key','mime_type','byte_size','width_px','height_px','sha256']as$key)$pending[$key]=null;
$db->result=[$ready,$detail,$pending];
verify($repo->photoRows($animal,'operator')===$db->result,'Raw rows, native strings and pending placeholders must be preserved');
verify($db->prepared===[[expectedSql('fixture_wp_'),[27]]],'Photo SQL exact allowlist, safe prefix and prepared native id');
verify($db->reads===[[str_replace('%d','27',expectedSql('fixture_wp_')),ARRAY_A]],'Photo query must execute once in associative mode');
verify(!str_contains($db->prepared[0][0],"m.processing_status='ready'") && !str_contains($db->prepared[0][0],'rights_status IN'),'Management rows must not hide nonready or unreviewed media');
verify(!str_contains($db->prepared[0][0],'FOR UPDATE') && $db->writes===[],'Photo query must not lock, transact or mutate');
verify($repo->photoRows(array_replace($animal,['publication_status'=>'hidden']),'operator')===$db->result,'Private animal rows retain native management authority');
verify($repo->photoRows(array_replace($animal,['protection_status'=>'deceased']),'admin')===$db->result,'Admin can read deceased animal rows');
foreach(['wp_','a0_']as$prefix){$db=new PhotoDB();$db->prefix=$prefix;$repo=new Weact\Repository($db);verify($repo->photoRows($animal,'admin')===[],'Empty photo gallery is valid');verify($db->prepared===[[expectedSql($prefix),[27]]],'All three joined tables must use the same exact safe prefix');}
foreach(['bad;DROP_','wp_`','wp_--','wp_.','']as$prefix){$db=new PhotoDB();$db->prefix=$prefix;denied(fn()=>new Weact\Repository($db),DomainException::class);verify($db->prepared===[],'Unsafe prefix must never execute a photo query');}
$db=new PhotoDB();$repo=new Weact\Repository($db);$db->result=array_fill(0,80,$ready);verify(count($repo->photoRows($animal,'admin'))===80,'At most eighty raw derivative rows are valid');
foreach([array_fill(0,81,$ready),array_fill(0,82,$ready),null,false,'not rows',[false],[(object)$ready],(object)['private'=>'value']]as$result){
    $db=new PhotoDB();$db->result=$result;$repo=new Weact\Repository($db);
    try{$repo->photoRows($animal,'admin');throw new LogicException('Invalid photo result accepted');}
    catch(RuntimeException $e){verify(get_class($e)===RuntimeException::class && $e->getMessage()==='Animal photo query failed','Photo failure must use one fixed exception');}
    verify($db->writes===[] && count($db->reads)===1,'Invalid photo result must not write or retry');
}
foreach([[],[$ready,$detail]]as$result){
    $db=new PhotoDB();$db->result=$result;$db->last_error='private SQL connection error';$repo=new Weact\Repository($db);
    try{$repo->photoRows($animal,'admin');throw new LogicException('Database photo error accepted');}
    catch(RuntimeException $e){verify(get_class($e)===RuntimeException::class && $e->getMessage()==='Animal photo query failed','Database diagnostics must not appear in exception');}
    verify($db->writes===[],'Database failure must remain read only');
}
echo "Animal photo repository $assertions assertions passed\n";
