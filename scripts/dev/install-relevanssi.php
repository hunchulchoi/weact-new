<?php
declare(strict_types=1);

/** Installs the verified official archive only; never loads WordPress or activates it. */
final class RelevanssiVendor
{
    public const VERSION = '4.28.4';
    public const SHA256 = '44a042ee2c255fc5a1eb2a9793643147e528b4400e0b0949a58ef772f2eddff5';
    private const ERROR = 'Relevanssi vendor installation refused';
    private const TARGETS = ['/opt/weact/plugins/relevanssi', '/var/www/html/wp-content/plugins/relevanssi'];

    /** @return array<int,array{name:string,path:string,directory:bool}> */
    public static function validatedEntries(ZipArchive $zip): array
    {
        if ($zip->numFiles < 1 || $zip->numFiles > 2000) { self::refuse(); }
        $entries = [];
        $paths = [];
        $total = 0;
        for ($i = 0; $i < $zip->numFiles; ++$i) {
            $stat = $zip->statIndex($i);
            if (!is_array($stat) || !isset($stat['name'], $stat['size'])) { self::refuse(); }
            $name = $stat['name'];
            if (!str_starts_with($name, 'relevanssi/') || strlen($name) > 512
                || preg_match('/[\\\\\x00-\x1f\x7f]/', $name)) { self::refuse(); }
            $directory = str_ends_with($name, '/');
            $path = substr($directory ? substr($name, 0, -1) : $name, strlen('relevanssi/'));
            // The archive's top level directory is allowed but never extracted as a child.
            if ($name === 'relevanssi/') { continue; }
            foreach (explode('/', $path) as $part) {
                if ($part === '' || $part === '.' || $part === '..') { self::refuse(); }
            }
            if (isset($paths[$path])) { self::refuse(); }
            $paths[$path] = $directory;
            $opsys = $attributes = 0;
            if (!$zip->getExternalAttributesIndex($i, $opsys, $attributes)) { self::refuse(); }
            if ($opsys === ZipArchive::OPSYS_UNIX) {
                $kind = ($attributes >> 16) & 0170000;
                if ($kind !== 0 && $kind !== ($directory ? 0040000 : 0100000)) { self::refuse(); }
            }
            if ($stat['size'] < 0 || $stat['size'] > 8 * 1024 * 1024) { self::refuse(); }
            $total += $stat['size'];
            if ($total > 32 * 1024 * 1024) { self::refuse(); }
            $entries[] = ['name' => $name, 'path' => $path, 'directory' => $directory];
        }
        foreach ($entries as $entry) {
            $parent = dirname($entry['path']);
            while ($parent !== '.') {
                if (array_key_exists($parent, $paths) && !$paths[$parent]) { self::refuse(); }
                $parent = dirname($parent);
            }
        }
        if (!array_key_exists('relevanssi.php', $paths) || $paths['relevanssi.php']) { self::refuse(); }
        return $entries;
    }

    public static function install(string $archive, string $target): void
    {
        $zip = null;
        $owned = false;
        try {
            if (!in_array($target, self::TARGETS, true) || !is_file($archive) || is_link($archive)
                || filesize($archive) > 20 * 1024 * 1024
                || !hash_equals(self::SHA256, (string) hash_file('sha256', $archive))) { self::refuse(); }
            if (!class_exists(ZipArchive::class)) { self::refuse(); }
            $zip = new ZipArchive();
            if ($zip->open($archive, ZipArchive::RDONLY) !== true) { self::refuse(); }
            $entries = self::validatedEntries($zip);
            $plugin = $zip->getFromName('relevanssi/relevanssi.php');
            if (!is_string($plugin) || !preg_match('/^\s*\*?\s*Version:\s+4\.28\.4\s*$/m', $plugin)) { self::refuse(); }
            self::assertNoLinks($target);
            if (file_exists($target) || is_link($target)) { self::refuse(); }
            $parent = dirname($target);
            if (!is_dir($parent) && !@mkdir($parent, 0755, true)) { self::refuse(); }
            self::assertNoLinks($target);
            // Exclusive creation protects a pre-existing installation, including empty directories.
            if (!@mkdir($target, 0755)) { self::refuse(); }
            $owned = true;
            foreach ($entries as $entry) {
                $file = $target . '/' . $entry['path'];
                $directory = $entry['directory'] ? $file : dirname($file);
                if (!is_dir($directory) && !@mkdir($directory, 0755, true)) { self::refuse(); }
                if ($entry['directory']) { continue; }
                $bytes = $zip->getFromName($entry['name']);
                if (!is_string($bytes)) { self::refuse(); }
                $handle = @fopen($file, 'xb');
                if ($handle === false) { self::refuse(); }
                try {
                    $offset = 0;
                    while ($offset < strlen($bytes)) {
                        $written = fwrite($handle, substr($bytes, $offset));
                        if ($written === false || $written === 0) { self::refuse(); }
                        $offset += $written;
                    }
                } finally { fclose($handle); }
                if (!chmod($file, 0644)) { self::refuse(); }
            }
        } catch (Throwable $error) {
            if ($owned) { self::removeOwnedDirectory($target); }
            throw new RuntimeException(self::ERROR);
        } finally {
            if ($zip instanceof ZipArchive) { $zip->close(); }
        }
    }

    private static function assertNoLinks(string $path): void
    {
        while ($path !== '/') {
            if (is_link($path)) { self::refuse(); }
            $path = dirname($path);
        }
    }

    private static function removeOwnedDirectory(string $path): void
    {
        if (is_link($path) || !is_dir($path)) { @unlink($path); return; }
        foreach (scandir($path) ?: [] as $name) {
            if ($name !== '.' && $name !== '..') { self::removeOwnedDirectory($path . '/' . $name); }
        }
        @rmdir($path);
    }

    private static function refuse(): never { throw new RuntimeException(self::ERROR); }
}

if (PHP_SAPI === 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    if ($argc !== 3) { fwrite(STDERR, "Relevanssi vendor installation refused\n"); exit(1); }
    try {
        RelevanssiVendor::install($argv[1], $argv[2]);
        fwrite(STDOUT, "Relevanssi 4.28.4 installed (not activated)\n");
    } catch (Throwable $error) {
        fwrite(STDERR, "Relevanssi vendor installation refused\n");
        exit(1);
    }
}
