<?php
declare(strict_types=1);
final class WP_Error {
    public function __construct(public string $code,public string $message,public array $data) {}
    public function get_error_code(): string {return $this->code;}
    public function get_error_data(): array {return $this->data;}
}
$source=__DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalMutationInput.php';
if(!is_file($source)){echo "FAIL missing animal mutation input\n";exit(1);}
require $source;
use Weact\DomainAnimalMutationInput as Input;
$count=0;
function inputCheck(bool $ok): void {global $count;$count++;if(!$ok)throw new RuntimeException('Animal input assertion failed');}
function invalid($result): void {inputCheck($result instanceof WP_Error && $result->code==='INVALID_REQUEST' && $result->data===['status'=>400]);}
$uuid='12345678-1234-4234-8234-123456789abc';
$base=['version'=>1,'name'=>' 합성 이름 ','mutationId'=>$uuid];
$expected=['version'=>1,'name'=>'합성 이름','mutationId'=>$uuid];
inputCheck(Input::validate($base)===$expected);
inputCheck(Input::parse(json_encode($base,JSON_THROW_ON_ERROR))===$expected);
inputCheck(Input::validate(array_reverse($base,true))===$expected);
foreach([1,9007199254740990]as$version)inputCheck(Input::validate(array_replace($base,['version'=>$version]))['version']===$version);
foreach([0,-1,9007199254740991,9007199254740992,1.0,'1',true,null,[],new stdClass()]as$v)invalid(Input::validate(array_replace($base,['version'=>$v])));
foreach(['',' ',str_repeat('a',121),str_repeat('😀',121),"a\0b","a\tb","a\nb","a\rb","a\x7fb","\xff",[],1,null]as$name)invalid(Input::validate(array_replace($base,['name'=>$name])));
foreach(range(0,31)as$control)invalid(Input::validate(array_replace($base,['name'=>'a'.chr($control).'b'])));
foreach(['a',str_repeat('a',120),str_repeat('😀',120),"\u{00a0}"," \u{00a0}이름\u{00a0} ",'<literal> [name]',"e\u{0301}"]as$name){$result=Input::validate(array_replace($base,['name'=>$name]));inputCheck(is_array($result) && $result['name']===trim($name,' '));}
foreach([strtoupper($uuid),'12345678-1234-1234-8234-123456789abc','12345678-1234-4234-7234-123456789abc',$uuid.' ',[],null,1]as$mutation)invalid(Input::validate(array_replace($base,['mutationId'=>$mutation])));
foreach(array_keys($base)as$key){$input=$base;unset($input[$key]);invalid(Input::validate($input));}
foreach(['id','actor','role','status','reason','html','fixtureRun','__proto__','constructor']as$key)invalid(Input::validate($base+[$key=>'injected']));
foreach(['','null','[]','1','"text"','{}','{','{"version":1.0,"name":"a","mutationId":"'.$uuid.'"}',
    '{"version":1,"version":2,"name":"a","mutationId":"'.$uuid.'"}',
    '{"version":1,"\u0076ersion":1,"name":"a","mutationId":"'.$uuid.'"}',
    '{"version":1,"name":"a","\u006eame":"a","mutationId":"'.$uuid.'"}',
    '{"version":1,"name":"a","mutationId":"'.$uuid.'","mutation\u0049d":"'.$uuid.'"}',
    '{"version":1,"name":"a","mutationId":"'.$uuid.'","extra":{"x":1,"x":2}}',
    '{"version":1,"name":"\ud800","mutationId":"'.$uuid.'"}',
    '{"version":1,"name":"'."\xff".'","mutationId":"'.$uuid.'"}',
    json_encode($base,JSON_THROW_ON_ERROR).' trailing']as$raw)invalid(Input::parse($raw));
$raw=json_encode($base,JSON_THROW_ON_ERROR);inputCheck(Input::parse($raw.str_repeat(' ',4096-strlen($raw)))===$expected);invalid(Input::parse($raw.str_repeat(' ',4097-strlen($raw))));
inputCheck(Input::parse('{"mutationId":"'.$uuid.'","name":"literal \\"version\\": text","version":1}')['name']==='literal "version": text');
foreach(['a "name": "b"','a "version": "name"','"mutationId": "name"','\\ "name": "name"']as$name){
    $value=array_replace($base,['name'=>$name]);inputCheck(Input::parse(json_encode($value,JSON_THROW_ON_ERROR))===Input::validate($value));
}
echo "$count animal mutation input assertions passed\n";
