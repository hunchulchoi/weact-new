<?php
declare(strict_types=1);
class WP_Error {public function __construct(public string $code,public string $message,public array $data){}public function get_error_code(){return$this->code;}public function get_error_data(){return$this->data;}}
require __DIR__.'/../../wp-content/plugins/weact-core/src/PopupInput.php';
use Weact\PopupInput as I;
$count=0;function check($value){++$GLOBALS['count'];if(!$value)throw new RuntimeException('Popup input assertion '.$GLOBALS['count']);}function invalid($value){check($value instanceof WP_Error && $value->data['status']===400);}
$uuid='12345678-1234-4234-8234-123456789abc';$input=['id'=>null,'version'=>null,'mutationId'=>$uuid,'title'=>' 공지 ','message'=>"첫 줄\r\n두 줄\r끝\t",'startsAt'=>null,'endsAt'=>null,'buttonLabel'=>null,'buttonUrl'=>null,'publication'=>'draft'];
$value=I::validate($input);check(is_array($value) && $value['title']==='공지' && $value['message']==="첫 줄\n두 줄\n끝\t");check(I::parse(json_encode($input,JSON_THROW_ON_ERROR))===$value);
foreach(array_keys($input)as$key){$bad=$input;unset($bad[$key]);invalid(I::validate($bad));}invalid(I::validate($input+['actor'=>1]));
foreach(['id'=>strtoupper($uuid),'version'=>1,'mutationId'=>strtoupper($uuid),'title'=>"a\n",'message'=>"a\0",'startsAt'=>'2026-01-01T00:00:00Z','buttonLabel'=>'go','buttonUrl'=>'/go','publication'=>'published']as$key=>$bad)invalid(I::validate(array_replace($input,[$key=>$bad])));
foreach(['',str_repeat('가',121),"a\t", "a\x7f", "\xff"]as$title)invalid(I::validate(array_replace($input,['title'=>$title])));check(I::validate(array_replace($input,['title'=>" \u{00a0} "]))['title']==="\u{00a0}");
foreach(['',str_repeat('가',4001),"a\x0b", "\xff"]as$message)invalid(I::validate(array_replace($input,['message'=>$message])));check(is_array(I::validate(array_replace($input,['message'=>str_repeat('😀',4000)]))));
foreach([0,1.0,'1',true,9007199254740991]as$v)invalid(I::validate(array_replace($input,['id'=>$uuid,'version'=>$v])));check(is_array(I::validate(array_replace($input,['id'=>$uuid,'version'=>9007199254740990]))));
$dated=array_replace($input,['publication'=>'enabled','startsAt'=>'2026-10-10T00:00:00Z','endsAt'=>'2026-10-11T00:00:00Z']);check(is_array(I::validate($dated)));
foreach(['0000-01-01T00:00:00Z','2026-02-30T00:00:00Z','2026-10-10T00:00:00.000Z','2026-10-10T00:00:00+00:00']as$date)invalid(I::validate(array_replace($dated,['startsAt'=>$date])));invalid(I::validate(array_replace($dated,['endsAt'=>$dated['startsAt']])));invalid(I::validate(array_replace($dated,['endsAt'=>'2027-10-12T00:00:00Z'])));invalid(I::validate(array_replace($input,['publication'=>'enabled'])));
foreach(['/news','https://weact.org/','https://127.0.0.1:9443/a','https://weact.org/%EA%B3%B5%EC%A7%80?q=x%27','https://WEACT.org/','https://weact.org:443/','/a/../b','https://weact.org','/a{b}`?q=x\'#a']as$url)check(is_array(I::validate(array_replace($input,['buttonLabel'=>' 보기 ','buttonUrl'=>$url]))));
foreach(['//weact.org','http://weact.org/','https://user:pass@weact.org/','/a\\b','/a%00','/a%zz','/a b','https:opaque','https://:443/']as$url)invalid(I::validate(array_replace($input,['buttonLabel'=>'보기','buttonUrl'=>$url])));
foreach([str_repeat('가',41),"a\t",'']as$label)invalid(I::validate(array_replace($input,['buttonLabel'=>$label,'buttonUrl'=>'/a'])));
foreach(['{}','[]','null',str_repeat(' ',32769),"\xff"]as$raw)invalid(I::parse($raw));
$raw=json_encode($input,JSON_THROW_ON_ERROR);invalid(I::parse(substr($raw,0,-1).',"title":"x"}'));invalid(I::parse(substr($raw,0,-1).',"\u0074itle":"x"}'));
check(is_array(I::parse(json_encode(array_replace($input,['message'=>'a "title": "b"']),JSON_THROW_ON_ERROR))));
echo 'Popup input '.$count.' assertions passed'.PHP_EOL;
