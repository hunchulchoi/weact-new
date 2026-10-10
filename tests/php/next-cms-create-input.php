<?php
declare(strict_types=1);
class WP_Error { public function __construct(public string $code,public string $message,public array $data=[]){} }
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCreateInput.php';
use Weact\CmsCreateInput as I;
$checks=0;function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
$input=['resource'=>'stories.rescue','title'=>' 새 소식 🐶 ','category'=>'rescue','mutationId'=>'b1421946-9047-4c01-b648-994433365967'];
check(I::validate($input)===array_replace($input,['title'=>'새 소식 🐶']),'canonical input trims title');
foreach(['rescue','animal_updates','press','notice','report']as$tab){$value=$input;$value['resource']='stories.'.$tab;$value['category']=$tab;check(is_array(I::validate($value)),'known activity tabs');}
foreach(['id','actor','status','html','version','run','featuredMedia']as$key){$value=$input;$value[$key]='forged';check(I::validate($value) instanceof WP_Error,'unknown fields denied');}
foreach(array_keys($input)as$key){$value=$input;unset($value[$key]);check(I::validate($value) instanceof WP_Error,'missing fields denied');}
foreach(['',' ','<b>소식</b>','a > b','[gallery]',"x\ny","x\ty","x\ry",'x'.chr(0).'y',"\xc3\x28",str_repeat('한',301)]as$title){$value=$input;$value['title']=$title;check(I::validate($value) instanceof WP_Error,'invalid title denied');}
foreach(['about','stories.intro','stories.other',null,[]]as$resource){$value=$input;$value['resource']=$resource;check(I::validate($value) instanceof WP_Error,'unsupported resource denied');}
foreach(['press',null,[]]as$category){$value=$input;$value['category']=$category;check(I::validate($value) instanceof WP_Error,'category mismatch denied');}
foreach(['','b1421946-9047-4c01-b648-994433365967x',strtoupper($input['mutationId']),null,7]as$uuid){$value=$input;$value['mutationId']=$uuid;check(I::validate($value) instanceof WP_Error,'invalid request UUID denied');}
$value=$input;$value['title']=mb_chr(0xfeff).mb_chr(0xa0).'내용'.mb_chr(0x3000);check(I::validate($value)['title']==='내용','ECMAScript trim parity');
$value=$input;$value['title']=str_repeat('🐶',300);check(is_array(I::validate($value)),'300 Unicode scalars and1200bytes accepted');
$value=$input;$value['title']='그대로 &amp; "따옴표"';check(I::validate($value)['title']===$value['title'],'literal plain text preserved');
$reordered=array_reverse($input,true);check(I::validate($reordered)===I::validate($input),'stable request field order');
echo 'Next CMS create input '.$checks." assertions passed\n";
