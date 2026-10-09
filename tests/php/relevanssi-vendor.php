<?php
declare(strict_types=1);
require __DIR__ . '/../../scripts/dev/install-relevanssi.php';

$assertions = 0;
function check(bool $ok): void {
    global $assertions;
    ++$assertions;
    if (!$ok) { throw new RuntimeException('Vendor assertion failed'); }
}
function rejects(callable $operation): void {
    try { $operation(); } catch (RuntimeException $error) {
        check($error->getMessage() === 'Relevanssi vendor installation refused');
        return;
    }
    throw new RuntimeException('Unsafe vendor input accepted');
}
function archive(array $entries, ?array $symlink = null): ZipArchive {
    $file = tempnam(sys_get_temp_dir(), 'weact-vendor-');
    $zip = new ZipArchive();
    check($zip->open($file, ZipArchive::OVERWRITE) === true);
    foreach ($entries as $name => $value) { $zip->addFromString($name, $value); }
    if ($symlink !== null) {
        $zip->setExternalAttributesName($symlink[0], ZipArchive::OPSYS_UNIX, 0120777 << 16);
    }
    $zip->close();
    check($zip->open($file) === true);
    unlink($file);
    return $zip;
}

$valid = archive(['relevanssi/relevanssi.php' => '<?php', 'relevanssi/lib/common.php' => 'ok']);
check(count(RelevanssiVendor::validatedEntries($valid)) === 2);
$valid->close();
foreach ([
    ['../outside.php' => 'bad'],
    ['relevanssi/../outside.php' => 'bad'],
    ['/relevanssi/outside.php' => 'bad'],
    ['other/plugin.php' => 'bad'],
    ['relevanssi\\outside.php' => 'bad'],
    ['relevanssi//outside.php' => 'bad'],
    ['relevanssi/./outside.php' => 'bad'],
    ['relevanssi/x' => 'a', 'relevanssi/x/y' => 'b'],
    ['relevanssi/HUGE' => str_repeat('a', 8 * 1024 * 1024 + 1)],
] as $entries) {
    $zip = archive($entries);
    rejects(fn() => RelevanssiVendor::validatedEntries($zip));
    $zip->close();
}
$zip = archive(['relevanssi/link' => '../outside'], ['relevanssi/link']);
rejects(fn() => RelevanssiVendor::validatedEntries($zip));
$zip->close();
$fake = tempnam(sys_get_temp_dir(), 'weact-vendor-');
file_put_contents($fake, 'not an official zip');
rejects(fn() => RelevanssiVendor::install($fake, '/opt/weact/plugins/relevanssi'));
check(!file_exists('/opt/weact/plugins/relevanssi'));
unlink($fake);
$official = '/app/artifacts/relevanssi-research/relevanssi.4.28.4.zip';
if (is_file($official)) {
    foreach (['/tmp/relevanssi', '/opt/weact/plugins/relevanssi/../escape', '/opt/weact/plugins/relevanssi/'] as $target) {
        rejects(fn() => RelevanssiVendor::install($official, $target));
    }
    RelevanssiVendor::install($official, '/opt/weact/plugins/relevanssi');
    $plugin = file_get_contents('/opt/weact/plugins/relevanssi/relevanssi.php');
    check((bool) preg_match('/Version:\s+4\.28\.4\b/', $plugin));
    check(is_file('/opt/weact/plugins/relevanssi/lib/search.php'));
    check(!file_exists('/opt/weact/plugins/relevanssi/relevanssi'));
    file_put_contents('/opt/weact/plugins/relevanssi/keep-owner.txt', 'owned');
    rejects(fn() => RelevanssiVendor::install($official, '/opt/weact/plugins/relevanssi'));
    check(file_get_contents('/opt/weact/plugins/relevanssi/keep-owner.txt') === 'owned');
    if (!is_dir('/var/www/html/wp-content/plugins')) { mkdir('/var/www/html/wp-content/plugins', 0755, true); }
    symlink('/opt/weact/plugins/relevanssi', '/var/www/html/wp-content/plugins/relevanssi');
    rejects(fn() => RelevanssiVendor::install($official, '/var/www/html/wp-content/plugins/relevanssi'));
    check(file_get_contents('/opt/weact/plugins/relevanssi/keep-owner.txt') === 'owned');
    unlink('/var/www/html/wp-content/plugins/relevanssi');
    symlink('/opt/weact/plugins', '/var/www/html/wp-content/plugins/linked-parent');
    // An unapproved path is refused even if its symlink points at an approved location.
    rejects(fn() => RelevanssiVendor::install($official, '/var/www/html/wp-content/plugins/linked-parent/relevanssi'));
    echo "official 4.28.4 extraction passed\n";
} else {
    echo "official archive unavailable; extraction proof skipped\n";
}
echo "vendor safety assertions passed ($assertions)\n";
