<?php
declare(strict_types=1);
final class WP_Error {public function __construct(public string $code,public string $message,public array $data){}}
$source=__DIR__.'/../../wp-content/plugins/weact-core/src/ClientPermissionChangeInput.php';
if(!is_file($source)){echo "FAIL missing client permission input\n";exit(1);}require $source;
use Weact\ClientPermissionChangeInput as Input;
$count=0;
function check(bool $ok):void{++$GLOBALS['count'];if(!$ok)throw new RuntimeException('Permission input contract failed');}
function bad(mixed $v,int $status=400):void{check($v instanceof WP_Error && $v->data===['status'=>$status] && $v->code===($status===400?'INVALID_REQUEST':'SOURCE_UNAVAILABLE'));}
$ids=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report','adopt','popups','schedules'];
$resources=[];foreach($ids as$id)$resources[$id]=['view'=>false,'create'=>false,'edit'=>false,'delete'=>false];
$patch=['version'=>'sha256:'.str_repeat('a',64),'targetId'=>42,'policyVersion'=>1,'resources'=>$resources,'accounts'=>['create'=>false,'delete'=>false],'mutationId'=>'12345678-1234-4234-8234-123456789abc'];
$base=$patch+['reauthPassword'=>" SYNTHETIC\t암호\r\n\0 "];
check(Input::validate($base)===$base);check(Input::parse(json_encode($base,JSON_THROW_ON_ERROR))===$base);check(Input::patch($patch)===$patch);
check(Input::validate(array_reverse($base,true))===$base);bad(Input::patch($base));bad(Input::validate($patch));
$v=$base;$v['resources']=array_reverse($resources,true);foreach($v['resources']as&$ops)$ops=array_reverse($ops,true);unset($ops);$v['accounts']=array_reverse($v['accounts'],true);check(Input::validate($v)===$base);
foreach(array_keys($base)as$key){$v=$base;unset($v[$key]);bad(Input::validate($v));}
foreach(['actor','role','caps','run','__proto__','constructor']as$key)bad(Input::validate($base+[$key=>true]));
foreach([0,-1,1.0,'1',true,null,[],9007199254740992]as$value)bad(Input::validate(array_replace($base,['targetId'=>$value])));
check(Input::validate(array_replace($base,['targetId'=>9007199254740991]))['targetId']===9007199254740991);
foreach([0,2,1.0,'1',null]as$value)bad(Input::validate(array_replace($base,['policyVersion'=>$value])));
foreach(['SHA256:'.str_repeat('a',64),'sha256:'.str_repeat('A',64),'sha256:a',null]as$value)bad(Input::validate(array_replace($base,['version'=>$value])));
foreach([strtoupper($base['mutationId']),'12345678-1234-5234-8234-123456789abc','12345678-1234-4234-7234-123456789abc',null]as$value)bad(Input::validate(array_replace($base,['mutationId'=>$value])));
foreach($ids as$id){$v=$base;unset($v['resources'][$id]);bad(Input::validate($v));foreach(['view','create','edit','delete']as$op){foreach([null,0,1,'false',[]]as$value){$v=$base;$v['resources'][$id][$op]=$value;bad(Input::validate($v));}}}
foreach(array_slice($ids,0,4)as$id)foreach(['create','delete']as$op){$v=$base;$v['resources'][$id][$op]=true;bad(Input::validate($v));}
foreach(['home','adopt','popups','schedules','donations']as$id){$v=$base;$v['resources'][$id]=[];bad(Input::validate($v));}
$v=$base;$v['resources']['stories.rescue']['publish']=true;bad(Input::validate($v));
$v=$base;$v['accounts']['manage']=true;bad(Input::validate($v));
foreach(['create','delete']as$op){$v=$base;$v['accounts'][$op]=true;check(Input::validate($v)===$v);$v['accounts'][$op]='true';bad(Input::validate($v));}
$v=$base;$v['resources']['stories.rescue']['edit']=true;check(Input::validate($v)===$v); // view deny does not synthesize execution grants.
foreach([' ',str_repeat('a',4096),str_repeat('😀',1024),'literal {"targetId":1.0,"targetId":2} [1e0]']as$pw){$v=$base;$v['reauthPassword']=$pw;check(Input::validate($v)===$v);check(Input::parse(json_encode($v,JSON_THROW_ON_ERROR))===$v);}
foreach(['',str_repeat('a',4097),str_repeat('😀',1025),"\xff",null,[]]as$pw)bad(Input::validate(array_replace($base,['reauthPassword'=>$pw])));
$raw=json_encode($base,JSON_THROW_ON_ERROR);
foreach(['','null','[]','{}','{',"\xef\xbb\xbf".$raw,$raw.'x',"\xff",str_replace('"targetId":42','"targetId":42,"\\u0074argetId":42',$raw),str_replace('"view":false','"view":false,"\\u0076iew":false',$raw),str_replace('"create":false,"delete":false}', '"create":false,"create":false,"delete":false}', $raw)]as$value)bad(Input::parse($value));
foreach(['42.0','42e0','42E0','42e+0','-0','9007199254740992']as$n)bad(Input::parse(str_replace('"targetId":42','"targetId":'.$n,$raw)));
bad(Input::parse(str_replace('"policyVersion":1','"policyVersion":1.0',$raw)));
check(Input::parse($raw.str_repeat(' ',32768-strlen($raw)))===$base);bad(Input::parse($raw.str_repeat(' ',32769-strlen($raw))));
$v=$base;$v['reauthPassword']=str_repeat("\0",4096);check(strlen(json_encode($v,JSON_THROW_ON_ERROR))<32768);check(Input::parse(json_encode($v,JSON_THROW_ON_ERROR))===$v);
// Current metadata is preserved byte-for-byte in PHP value form on no logical change.
foreach([null,'']as$absent){$m=Input::merge($absent,$patch);check($m===['policy'=>$absent,'changes'=>[],'changed'=>false]);}
$current=['version'=>1,'resources'=>['stories.rescue'=>['view'=>false,'publish'=>true],'home'=>['edit'=>true],'popups'=>['custom'=>['future'=>'keep']]],'accounts'=>['delete'=>false,'extra'=>'preserve'],'donations'=>true,'future'=>['items'=>['x',12,null]]];
$copy=$current;check(Input::merge($current,$patch)===['policy'=>$current,'changes'=>[],'changed'=>false]);check($copy===$current);
$v=$patch;$v['resources']['stories.rescue']['view']=true;$v['resources']['stories.report']['edit']=true;$v['accounts']['create']=true;
$merged=$current;$merged['resources']['stories.rescue']['view']=true;$merged['resources']['stories.report']=['edit'=>true];$merged['accounts']['create']=true;
$changes=[['resource'=>'stories.rescue','operation'=>'view','before'=>'deny','after'=>'allow'],['resource'=>'stories.report','operation'=>'edit','before'=>'unset','after'=>'allow'],['resource'=>'accounts','operation'=>'create','before'=>'unset','after'=>'allow']];
check(Input::merge($current,$v)===['policy'=>$merged,'changes'=>$changes,'changed'=>true]);check($current===$copy);
check(Input::merge($merged,$v)===['policy'=>$merged,'changes'=>[],'changed'=>false]);
$m=Input::merge(null,$v);check($m['policy']===['version'=>1,'resources'=>['stories.rescue'=>['view'=>true],'stories.report'=>['edit'=>true]],'accounts'=>['create'=>true]]);
check($m['changes'][0]['before']==='unset');
$v=$patch;$c=['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>false]],'accounts'=>['delete'=>true]];
$m=Input::merge($c,$v);check($m['policy']===['version'=>1,'resources'=>['stories.rescue'=>['view'=>false,'edit'=>false]],'accounts'=>['delete'=>false]]);check($m['changes'][0]['before']==='allow' && $m['changes'][0]['after']==='deny');
// N/A values cannot be used to silently normalize preexisting metadata.
$c=['version'=>1,'resources'=>['about'=>['create'=>true,'delete'=>true]],'accounts'=>[]];check(Input::merge($c,$patch)===['policy'=>$c,'changes'=>[],'changed'=>false]);
foreach([false,[],['version'=>2],['version'=>1.0],['version'=>1,'resources'=>null],['version'=>1,'resources'=>'x'],['version'=>1,'accounts'=>null],['version'=>1,'accounts'=>['create'=>1]],['version'=>1,'resources'=>['about'=>null]],['version'=>1,'resources'=>['stories.rescue'=>['view'=>1]]],['version'=>1,'future'=>new stdClass],['version'=>1,'future'=>"\xff"],['version'=>1,'future'=>str_repeat('a',65537)],['version'=>1,'future'=>INF]]as$c)bad(Input::merge($c,$patch),503);
$deep='x';for($i=0;$i<20;++$i)$deep=['x'=>$deep];bad(Input::merge(['version'=>1,'future'=>$deep],$patch),503);
$wrong=$patch;$wrong['targetId']=0;bad(Input::merge($current,$wrong));
// PHP reference aliases are not canonical stored metadata and cannot mutate the caller.
$alias=true;$c=['version'=>1,'resources'=>['stories.rescue'=>['view'=>&$alias]]];bad(Input::merge($c,$patch),503);check($alias===true);
// Every executable scope, no N/A normalization, deterministic change order.
$all=$patch;foreach($ids as$id)foreach(['view','create','edit','delete']as$op)if(!in_array($id,array_slice($ids,0,4),true)||!in_array($op,['create','delete'],true))$all['resources'][$id][$op]=true;
$all['accounts']=['create'=>true,'delete'=>true];$m=Input::merge(null,$all);check($m['changed'] && count($m['changes'])===4*count($ids)-8+2);
foreach($m['changes']as$change)check($change['before']==='unset' && $change['after']==='allow');
check(Input::merge($m['policy'],$all)===['policy'=>$m['policy'],'changes'=>[],'changed'=>false]);
$m['policy']['resources']['about']['view']=false;check(Input::merge(null,$all)['policy']['resources']['about']['view']===true);
$c=['version'=>1,'future'=>['publish'=>'opaque','home'=>[1,2],'adopt'=>false],'resources'=>['about'=>['view'=>false,'unknown'=>['nested'=>"\0"]]]];
check(Input::merge($c,$patch)['policy']===$c);
$deep='x';for($i=0;$i<130;++$i)$deep=['x'=>$deep];$v=$base;$v['extra']=$deep;bad(Input::parse(json_encode($v,JSON_THROW_ON_ERROR)));
foreach(['__proto__','prototype','constructor']as$key){$v=$base;$v['resources']['stories.rescue'][$key]=false;bad(Input::parse(json_encode($v,JSON_THROW_ON_ERROR)));}
$error=Input::validate($base+['SYNTHETIC_PRIVATE_SENTINEL'=>true]);check(!str_contains(json_encode($error,JSON_THROW_ON_ERROR),'SYNTHETIC_PRIVATE_SENTINEL'));
check(!defined('ABSPATH'));echo "Client permission change input $count assertions passed\n";
