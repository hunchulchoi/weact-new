<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Schema.php';
$sql = file_get_contents(__DIR__.'/../../db/schema.sql');
$statements = \Weact\Schema::statements($sql,'test_wp_weact_');
if (count($statements)!==16) { throw new RuntimeException('Expected all 16 tables'); }
foreach ($statements as $statement) {
    if (!str_contains($statement,'DEFAULT CHARACTER SET utf8mb4')) { throw new RuntimeException('Korean data requires explicit utf8mb4'); }
    if (!preg_match('/^CREATE TABLE IF NOT EXISTS test_wp_weact_/', $statement)) {
        throw new RuntimeException('Unprefixed table');
    }
    if (preg_match('/REFERENCES (?!test_wp_weact_)/',$statement)) {
        throw new RuntimeException('Unprefixed relation');
    }
}
try { \Weact\Schema::statements($sql,'unsafe;'); throw new RuntimeException('Unsafe prefix accepted'); }
catch (DomainException $expected) {}
echo "schema prefix assertions passed\n";
