<?php
declare(strict_types=1);
class WP_Error {
    public function __construct(public string $code,public string $message='',public array $data=[]){}
    public function get_error_code(){return $this->code;}
    public function get_error_data(){return $this->data;}
}
$count=0;
function check(bool $yes):void{++$GLOBALS['count'];if(!$yes)throw new RuntimeException('Account input assertion failed');}
function invalid(mixed $value):void{check($value instanceof WP_Error && $value->code==='INVALID_REQUEST' && ($value->data['status']??null)===400);check(!str_contains($value->message,'SYNTHETIC'));
}
$path=__DIR__.'/../../wp-content/plugins/weact-core/src/ClientAccountChangeInput.php';
if(!is_file($path)){echo "FAIL missing account input module\n";exit(1);}require $path;
use Weact\ClientAccountChangeInput as I;
function base():array{return ['version'=>'sha256:'.str_repeat('a',64),'mutationId'=>'12345678-1234-4123-8123-123456789abc','reauthPassword'=>"  기존 비밀번호\t\n "];}
function create():array{return ['operation'=>'create']+base()+['login'=>'weact.editor-1','password'=>"  새 비밀번호\t\n ",'displayName'=>' 담당자 😀 '];}
function remove():array{return ['operation'=>'delete']+base()+['targetId'=>41];}
function json(array $v):string{return json_encode($v,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);}
foreach([create(),remove()]as$v){check(I::validate($v)===$v);check(I::parse(json($v))===$v);$audit=$v;unset($audit['password'],$audit['reauthPassword']);check(I::audit($v)===$audit);check(I::patch($audit)===$audit);invalid(I::patch($v));}
check(array_keys(I::validate(create()))===['operation','version','mutationId','reauthPassword','login','password','displayName']);
check(array_keys(I::validate(remove()))===['operation','version','mutationId','reauthPassword','targetId']);
foreach(['role','roles','caps','capabilities','actorId','id','email','profile','policy','resources','accounts','disabled','meta_input','targetId','createPassword']as$key)invalid(I::validate(create()+[$key=>'SYNTHETIC_FORGED']));
foreach(['login','password','displayName','reauth_password','confirmed','nonce']as$key)invalid(I::validate(remove()+[$key=>'SYNTHETIC_FORGED']));
foreach(['CREATE','disable','delete ','','__proto__',0,null,[]]as$op){$v=create();$v['operation']=$op;invalid(I::validate($v));}
foreach(['aa','Aaa',' abc','abc ','a b','한글계정','a@b','a/b','a\\b','a%20','a&b',"a\n",'_ab','-ab','.ab',str_repeat('a',61)]as$login){$v=create();$v['login']=$login;invalid(I::validate($v));}
foreach(['abc','a.b','a_b','a-b',str_repeat('a',60)]as$login){$v=create();$v['login']=$login;check(I::parse(json($v))===$v);}
foreach(['password','reauthPassword']as$key){
    foreach(['',str_repeat('a',4097),str_repeat('😀',1025),"\xff",null,1,[]]as$p){$v=create();$v[$key]=$p;invalid(I::validate($v));}
    foreach([str_repeat('a',4096),str_repeat('😀',1024),"\0\t\n "," e\u{0301} "]as$p){$v=create();$v[$key]=$p;check(I::parse(json($v))===$v);}
}
foreach(['',str_repeat('😀',251),str_repeat('a',1001),"\xff","line\nname","line\tname","line\rname","name\0","name\x7f",null,1,[]]as$name){$v=create();$v['displayName']=$name;invalid(I::validate($v));}
foreach([str_repeat('😀',250)," e\u{0301} ","\u{00a0}",'<literal>','한글 표시 이름',' ']as$name){$v=create();$v['displayName']=$name;check(I::parse(json($v))===$v);}
foreach([0,-1,1.5,1.0,9007199254740992,'41',null,true,NAN,INF,[],new stdClass]as$id){$v=remove();$v['targetId']=$id;invalid(I::validate($v));}
$v=remove();$v['targetId']=9007199254740991;check(I::parse(json($v))===$v);
foreach(['sha256:'.str_repeat('A',64),'sha256:'.str_repeat('a',63),base()['version']."\n",null,1]as$ver){$v=remove();$v['version']=$ver;invalid(I::validate($v));}
foreach([strtoupper(base()['mutationId']),str_replace('-4123','-1123',base()['mutationId']),str_replace('-8123','-7123',base()['mutationId']),base()['mutationId']."\n",null]as$id){$v=remove();$v['mutationId']=$id;invalid(I::validate($v));}
foreach(['1.0','1e0','1E0','1e+0','-0','-1','9007199254740992','01','+1','1e309']as$token)invalid(I::parse(str_replace('"targetId":41','"targetId":'.$token,json(remove()))));
foreach(['version','operation','reauthPassword','targetId']as$key){$v=remove();$escaped=$key[0].'\\u'.str_pad(dechex(ord($key[1])),4,'0',STR_PAD_LEFT).substr($key,2);invalid(I::parse(substr(json($v),0,-1).',"'.$escaped.'":'.json_encode($v[$key]).'}'));}
foreach(['password','login','displayName']as$key){$v=create();$escaped=$key[0].'\\u'.str_pad(dechex(ord($key[1])),4,'0',STR_PAD_LEFT).substr($key,2);invalid(I::parse(substr(json($v),0,-1).',"'.$escaped.'":'.json_encode($v[$key]).'}'));}
foreach(['\\ud800','\\udfff']as$surrogate)invalid(I::parse(str_replace(json_encode(create()['password'],JSON_UNESCAPED_UNICODE),'"'.$surrogate.'"',json(create()))));
foreach(['__proto__','constructor','prototype']as$key)invalid(I::parse(substr(json(remove()),0,-1).',"extra":{"'.$key.'":true}}'));
invalid(I::parse(substr(json(remove()),0,-1).',"extra":{"a":true,"\\u0061":false}}'));
$v=create();$v['password']='a "password": "b"';$v['reauthPassword']='a "version": 1e0';$v['displayName']='a "displayName": "b"';check(I::parse(json($v))===$v);
foreach(['',"\xff","\xc0\x80","\xef\xbb\xbf".json(remove()),json(remove()).' trailing','[]','null','false','{"operation":"delete",}','{"operation":NaN}']as$raw)invalid(I::parse($raw));
$body=json(remove());check(I::parse(str_repeat(' ',32768-strlen($body)).$body)===remove());invalid(I::parse(str_repeat(' ',32769-strlen($body)).$body));
foreach([create(),remove()]as$original)foreach(array_keys($original)as$key){$v=$original;unset($v[$key]);invalid(I::validate($v));invalid(I::audit($v));}
$v=create();$v['password']=str_repeat('😀',1024);$v['reauthPassword']=str_repeat('😀',1024);$v['displayName']=str_repeat('😀',250);check(I::parse(json($v))===$v);
$before=create();$out=I::validate(array_reverse($before,true));check($out===$before);$before['displayName']='changed';check($out['displayName']===' 담당자 😀 ');
$projected=I::audit(create());check(!array_key_exists('password',$projected) && !array_key_exists('reauthPassword',$projected));$projected['role']='administrator';invalid(I::patch($projected));
$deep=str_repeat('[',129).'0'.str_repeat(']',129);invalid(I::parse(substr(json(remove()),0,-1).',"extra":'.$deep.'}'));
check(!defined('ABSPATH'));check(!function_exists('wp_insert_user'));check(!function_exists('wp_check_password'));
echo "Client account change input $count assertions passed\n";
