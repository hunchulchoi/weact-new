<?php
declare(strict_types=1);
class WP_Error {public function __construct(public string $code,public string $message,public array $data){}public function get_error_code(){return$this->code;}public function get_error_data(){return$this->data;}}
require __DIR__.'/../../wp-content/plugins/weact-core/src/PopupInput.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ScheduleInput.php';
use Weact\ScheduleInput as I;
$count=0;function check($value){++$GLOBALS['count'];if(!$value)throw new RuntimeException('Schedule input assertion '.$GLOBALS['count']);}function invalid($value){check($value instanceof WP_Error && $value->data['status']===400);}
$uuid='12345678-1234-4234-8234-123456789abc';$input=['id'=>null,'version'=>null,'mutationId'=>$uuid,'title'=>' 일정 ','description'=>"첫 줄\r\n두 줄\r끝\t",'startsAt'=>null,'endsAt'=>null,'location'=>null,'detailsUrl'=>null,'publication'=>'draft'];
$value=I::validate($input);check(is_array($value) && $value['title']==='일정' && $value['description']==="첫 줄\n두 줄\n끝\t");check(I::parse(json_encode($input,JSON_THROW_ON_ERROR))===$value);
foreach(array_keys($input)as$key){$bad=$input;unset($bad[$key]);invalid(I::validate($bad));}invalid(I::validate($input+['actor'=>1]));invalid(I::validate($input+['buttonLabel'=>'보기']));
foreach(['id'=>strtoupper($uuid),'version'=>1,'mutationId'=>strtoupper($uuid),'title'=>"a\n",'description'=>"a\0",'startsAt'=>'2026-01-01T00:00:00Z','location'=>[], 'detailsUrl'=>'//unsafe.test','publication'=>'published']as$key=>$bad)invalid(I::validate(array_replace($input,[$key=>$bad])));
foreach(['',str_repeat('가',121),"a\t", "a\x7f", "\xff"]as$title)invalid(I::validate(array_replace($input,['title'=>$title])));check(I::validate(array_replace($input,['title'=>" \u{00a0} "]))['title']==="\u{00a0}");
foreach(['',str_repeat('가',4001),"a\x0b", "\xff"]as$description)invalid(I::validate(array_replace($input,['description'=>$description])));check(is_array(I::validate(array_replace($input,['description'=>str_repeat('😀',4000)]))));
foreach(['',str_repeat('가',161),"a\t"," \n ","\xff"]as$location)invalid(I::validate(array_replace($input,['location'=>$location])));check(I::validate(array_replace($input,['location'=>' 장소 ']))['location']==='장소');check(is_array(I::validate(array_replace($input,['location'=>str_repeat('😀',160)]))));
foreach([0,1.0,'1',true,9007199254740991]as$v)invalid(I::validate(array_replace($input,['id'=>$uuid,'version'=>$v])));check(is_array(I::validate(array_replace($input,['id'=>$uuid,'version'=>9007199254740990]))));
$dated=array_replace($input,['publication'=>'enabled','startsAt'=>'2026-10-10T00:00:00Z','endsAt'=>'2026-10-11T00:00:00Z']);check(is_array(I::validate($dated)));check(is_array(I::validate(array_replace($dated,['endsAt'=>'2030-10-10T00:00:00Z']))));
foreach(['0000-01-01T00:00:00Z','2026-02-30T00:00:00Z','2026-10-10T00:00:00.000Z','2026-10-10T00:00:00+00:00']as$date)invalid(I::validate(array_replace($dated,['startsAt'=>$date])));invalid(I::validate(array_replace($dated,['endsAt'=>$dated['startsAt']])));invalid(I::validate(array_replace($input,['publication'=>'enabled'])));
foreach(['/news','https://weact.org/','https://127.0.0.1:9443/a','https://WEACT.org/','https://weact.org:443/','/a/../b','https://weact.org','/a{b}`?q=x\'#a']as$url){$withUrl=array_replace($input,['detailsUrl'=>$url]);check(is_array(I::validate($withUrl)) && I::validate($withUrl)['detailsUrl']===$url);}
foreach(['//weact.org','http://weact.org/','https://user:pass@weact.org/','/a\\b','/a%00','/a%zz','/a b','https:opaque','https://:443/']as$url)invalid(I::validate(array_replace($input,['detailsUrl'=>$url])));
foreach(['{}','[]','null',str_repeat(' ',32769),"\xff"]as$raw)invalid(I::parse($raw));
$raw=json_encode($input,JSON_THROW_ON_ERROR);invalid(I::parse(substr($raw,0,-1).',"title":"x"}'));invalid(I::parse(substr($raw,0,-1).',"\u0074itle":"x"}'));
check(is_array(I::parse(json_encode(array_replace($input,['description'=>'a "title": "b"']),JSON_THROW_ON_ERROR))));
$record=['id'=>$uuid,'version'=>9007199254740991];foreach(['title','description','startsAt','endsAt','location','detailsUrl','publication']as$field)$record[$field]=$value[$field];$record['updatedAt']='2026-10-10T00:00:00Z';check(I::record($record));check(!I::record(array_replace($record,['version'=>9007199254740992])));check(!I::record($record+['private'=>'x']));
echo 'Schedule input '.$count.' assertions passed'.PHP_EOL;
