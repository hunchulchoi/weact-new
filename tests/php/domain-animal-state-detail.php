<?php
declare(strict_types=1);
namespace Weact {
    final class DomainAnimalStateMutation {
        public static array $rights=['adoption'=>false,'application'=>false];
        public static function editable(array$row):array{return self::$rights;}
    }
}
namespace {
ob_start();require __DIR__.'/next-cms-animals.php';$prior=ob_get_clean();
if(!preg_match('/^Next CMS domain animals [0-9]+ assertions passed\n$/D',$prior))throw new RuntimeException('Native detail fixture proof failed');
$count=0;reset_actor();$GLOBALS['wpdb']->last_error='';Weact\Repository::$rows=[$row];
$rights=['adoption'=>true,'application'=>true];Weact\DomainAnimalStateMutation::$rights=$rights;
$detail=Weact\DomainAnimalBridge::detail($uuid);check(is_array($detail)&&$detail['canChangeState']===$rights&&!$detail['canEdit']);
$calls=0;Weact\Repository::$after=static function()use(&$calls){if(++$calls===2)Weact\DomainAnimalStateMutation::$rights=['adoption'=>false,'application'=>false];};
status(Weact\DomainAnimalBridge::detail($uuid),403);
reset_actor();Weact\DomainAnimalStateMutation::$rights=['adoption'=>false,'application'=>false];$detail=Weact\DomainAnimalBridge::detail($uuid);check(!array_key_exists('canChangeState',$detail));
Weact\DomainAnimalStateMutation::$rights=$rights;Weact\Repository::$after=static function(){$GLOBALS['state']['valid']=false;};status(Weact\DomainAnimalBridge::detail($uuid),401);
echo "native state detail assertions passed: $count\n";
}
