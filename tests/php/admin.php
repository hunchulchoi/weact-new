<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Admin.php';
use Weact\Admin;
$n=0;
function admin_assert($truth,$message){global $n;$n++;if(!$truth)throw new RuntimeException($message);}
$html=Admin::markup('operator');
foreach(['name','species_code','sex','birth_date','birth_precision','weight_kg','health_text','care_notes','rescue_background','publication_status','application_status','adoption_status','is_hall_of_fame','video_url_0','video_label_0'] as $key){
    admin_assert(str_contains($html,'name="'.$key.'"'),'Editable field '.$key);
}
foreach(['필수','kg','임시 저장','미리보기','사진','변경 사유','role="status"','multiple','<dialog','aria-labelledby'] as $text)admin_assert(str_contains($html,$text),'Screen affordance '.$text);
admin_assert(!str_contains($html,'value="deceased"'),'Operator cannot select death');
admin_assert(str_contains(Admin::markup('admin'),'value="deceased"'),'Administrator death action');
try{Admin::markup('guest');throw new RuntimeException('Guest admin access');}catch(DomainException $expected){$n++;}
$simple=Admin::markup('operator',true);
admin_assert(str_contains($simple,'wa-simple'),'Simple mode class');
admin_assert(str_contains($simple,'클라이언트 관리자'),'Simple mode kicker');
admin_assert(!str_contains($simple,'name="video_url_0"'),'Simple mode hides videos');
admin_assert(str_contains($simple,'name="name"') && str_contains($simple,'name="publication_status"'),'Simple mode keeps core fields');
echo "$n admin screen assertions passed\n";
