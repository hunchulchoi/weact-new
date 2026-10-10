<?php
declare(strict_types=1);
final class WP_Error {
    public function __construct(public string $code,public string $message,public array $data) {}
}
$source=__DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalStateInput.php';
if(!is_file($source)){echo "FAIL missing animal state input\n";exit(1);}
require $source;
use Weact\DomainAnimalStateInput as Input;
$count=0;
function checkState(bool $ok): void {++$GLOBALS['count'];if(!$ok)throw new RuntimeException('State input contract failed');}
function invalidState(mixed $result): void {checkState($result instanceof WP_Error && $result->code==='INVALID_REQUEST' && $result->data===['status'=>400]);}
$base=['version'=>1,'axis'=>'adoption','value'=>'adopted','reason'=>" \t입양 완료\r\n",'mutationId'=>'12345678-1234-4234-8234-123456789abc'];
$expected=array_replace($base,['reason'=>'입양 완료']);
checkState(Input::validate($base)===$expected);
checkState(Input::parse(json_encode($base,JSON_THROW_ON_ERROR))===$expected);
checkState(Input::validate(array_reverse($base,true))===$expected);
foreach(['protection'=>['in_care','deceased'],'adoption'=>['available','adopted'],'application'=>['open','under_review','closed'],'publication'=>['draft','published','hidden','archived']] as $axis=>$values){
    foreach($values as$value)checkState(Input::validate(array_replace($base,['axis'=>$axis,'value'=>$value]))['value']===$value);
}
foreach([1,9007199254740990]as$v)checkState(Input::validate(array_replace($base,['version'=>$v]))['version']===$v);
foreach([0,-1,1.0,'1',true,null,[],9007199254740991,9007199254740992]as$v)invalidState(Input::validate(array_replace($base,['version'=>$v])));
foreach(['unknown','adoption_status','constructor','__proto__','ADOPTION','',[],null]as$v)invalidState(Input::validate(array_replace($base,['axis'=>$v])));
foreach(['open','ADOPTED','',[],null,true]as$v)invalidState(Input::validate(array_replace($base,['value'=>$v])));
foreach([''," \t\r\n",str_repeat('a',501),str_repeat('😀',501),"a\0b","a\x7fb","\xff",[],1,null]as$r)invalidState(Input::validate(array_replace($base,['reason'=>$r])));
foreach(range(0,31)as$n){if(in_array($n,[9,10,13],true))continue;invalidState(Input::validate(array_replace($base,['reason'=>'a'.chr($n).'b'])));}
foreach([str_repeat('a',500),str_repeat('😀',500),"\u{00a0}"," \u{00a0}설명\u{00a0} ","a\tb\nc\rd",'literal "reason": "x"',"e\u{0301}"]as$r){$v=array_replace($base,['reason'=>$r]);checkState(Input::validate($v)['reason']===trim($r," \t\r\n"));checkState(Input::parse(json_encode($v,JSON_THROW_ON_ERROR))===Input::validate($v));}
// Bounds apply before canonical edge trim, matching Animal::transition.
invalidState(Input::validate(array_replace($base,['reason'=>' '.str_repeat('a',500)])));
foreach(['id','actor','role','canEdit','fixtureRun','name','__proto__','constructor']as$k)invalidState(Input::validate($base+[$k=>'injected']));
foreach(array_keys($base)as$k){$v=$base;unset($v[$k]);invalidState(Input::validate($v));}
foreach([strtoupper($base['mutationId']),'12345678-1234-1234-8234-123456789abc','12345678-1234-4234-7234-123456789abc',null,[],1]as$v)invalidState(Input::validate(array_replace($base,['mutationId'=>$v])));
$raw=json_encode($base,JSON_THROW_ON_ERROR);
foreach(['','null','[]','1','{}','{',$raw.' trailing',str_replace('"version":1','"version":1.0',$raw),str_replace('"version":1','"version":1,"\\u0076ersion":1',$raw),str_replace('"axis":"adoption"','"axis":"adoption","axis":"adoption"',$raw),str_replace('"reason":','"\\u0072eason":"duplicate","reason":',$raw),str_replace('"adopted"','"\\ud800"',$raw)]as$v)invalidState(Input::parse($v));
checkState(Input::parse($raw.str_repeat(' ',8192-strlen($raw)))===$expected);
invalidState(Input::parse($raw.str_repeat(' ',8193-strlen($raw))));
checkState(!defined('ABSPATH'));
echo "$count animal state input assertions passed\n";
