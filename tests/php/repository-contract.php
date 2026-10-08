<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Repository.php';
$db = new stdClass();
$db->prefix = 'test_wp_';
$repo = new \Weact\Repository($db);
foreach (['get','save','publicAnimal','publicList'] as $method) {
    if (!method_exists($repo,$method)) { throw new RuntimeException('Missing repository method '.$method); }
}
$db->prefix = 'bad;DROP_';
try { new \Weact\Repository($db); throw new RuntimeException('Unsafe prefix accepted'); }
catch (DomainException $expected) {}
echo "repository contract assertions passed\n";
