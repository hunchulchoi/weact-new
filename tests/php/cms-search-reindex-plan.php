<?php
declare(strict_types=1);
$path=__DIR__.'/../../wp-content/plugins/weact-core/src/CmsSearchReindexPlan.php';
if(!is_file($path))throw new RuntimeException('Reindex plan is not implemented');require $path;
$checks=0;
function check(bool $ok,string $message):void{global $checks;++$checks;if(!$ok)throw new RuntimeException($message);}
function denied(callable $call):void{try{$call();}catch(DomainException $e){check($e->getMessage()==='Invalid CMS search reindex plan','fixed failure');return;}throw new RuntimeException('Expected rejection');}
function row(int $id,bool $public=true,?string $marker=null):array{return ['id'=>$id,'public'=>$public,'sourceDigest'=>str_repeat('a',64),'marker'=>$marker??str_repeat('a',64)];}
$records=[row(5,true,str_repeat('b',64)),row(1),row(4,false,''),row(3,true,'broken'),row(2,true,'')];
$plan=Weact\CmsSearchReindexPlan::prepare($records);$s=$plan->summary();
check(array_keys($s)===['schemaVersion','candidates','publicCandidates','rejected','current','stale','missing','invalidMarkers','repairCandidates','fingerprint'],'safe exact fields');
check($s['schemaVersion']===1&&$s['candidates']===5&&$s['publicCandidates']===4&&$s['rejected']===1&&$s['current']===1&&$s['stale']===1&&$s['missing']===1&&$s['invalidMarkers']===1&&$s['repairCandidates']===3,'partition');
check(preg_match('/^[a-f0-9]{64}$/D',$s['fingerprint'])===1,'fingerprint');
check($plan->targets()===[['id'=>2,'sourceDigest'=>str_repeat('a',64)],['id'=>3,'sourceDigest'=>str_repeat('a',64)],['id'=>5,'sourceDigest'=>str_repeat('a',64)]],'bounded sorted repair targets only');
check(Weact\CmsSearchReindexPlan::prepare(array_reverse($records))->summary()===$s,'order independent');
check($records[0]['marker']===str_repeat('b',64),'input unchanged');
$changed=$records;$changed[0]['sourceDigest']=str_repeat('c',64);check(Weact\CmsSearchReindexPlan::prepare($changed)->summary()['fingerprint']!==$s['fingerprint'],'source change invalidates plan');
$changed=$records;$changed[0]['marker']='';check(Weact\CmsSearchReindexPlan::prepare($changed)->summary()['fingerprint']!==$s['fingerprint'],'marker change invalidates plan');
$changed=$records;$changed[0]['public']=false;check(Weact\CmsSearchReindexPlan::prepare($changed)->summary()['fingerprint']!==$s['fingerprint'],'public change invalidates plan');
check(Weact\CmsSearchReindexPlan::prepare([])->summary()['candidates']===0,'empty is valid');
$max=array_map(fn($id)=>row($id),range(1,1000));check(Weact\CmsSearchReindexPlan::prepare($max)->summary()['current']===1000,'1000 bound');denied(fn()=>Weact\CmsSearchReindexPlan::prepare([...$max,row(1001)]));
foreach([['id'=>'1'],['id'=>0],['id'=>-1],['public'=>1],['sourceDigest'=>str_repeat('a',63)],['sourceDigest'=>str_repeat('A',64)],['marker'=>null],['marker'=>str_repeat('x',257)],['marker'=>"\xff"],['secret'=>'PRIVATE']]as$delta){$r=array_replace(row(1),$delta);denied(fn()=>Weact\CmsSearchReindexPlan::prepare([$r]));}
$r=row(1);unset($r['marker']);denied(fn()=>Weact\CmsSearchReindexPlan::prepare([$r]));
denied(fn()=>Weact\CmsSearchReindexPlan::prepare([1=>row(1)]));denied(fn()=>Weact\CmsSearchReindexPlan::prepare([row(1),row(1)]));denied(fn()=>Weact\CmsSearchReindexPlan::prepare([null]));
check(!str_contains(json_encode($s),'broken')&&!str_contains(json_encode($s),str_repeat('a',64)),'summary omits raw identities and digests');
echo "CMS search reindex plan assertions passed: $checks\n";
