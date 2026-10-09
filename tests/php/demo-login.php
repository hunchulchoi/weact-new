<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/DemoLogin.php';
use Weact\DemoLogin;
$n=0;
function demo_assert($truth,$message){global $n;$n++;if(!$truth)throw new RuntimeException($message);}
demo_assert(DemoLogin::USERS['weact-admin1']==='관리자1','admin1 label');
demo_assert(DemoLogin::USERS['weact-admin2']==='관리자2','admin2 label');
demo_assert(count(DemoLogin::USERS)===2,'exactly two demo admins');
putenv('WEACT_DEMO=0');
demo_assert(DemoLogin::enabled()===false,'disabled when WEACT_DEMO=0');
demo_assert(DemoLogin::buttonsHtml()==='','no buttons when disabled');
putenv('WEACT_DEMO');
demo_assert(DemoLogin::enabled()===true,'enabled by default outside production');
echo "$n demo login assertions passed\n";
