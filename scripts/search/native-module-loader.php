<?php
declare(strict_types=1);

/** Resolve modules from the checkout or the immutable product image. */
final class NativeSearchModuleLoader
{
    public static function directory(): string
    {
        foreach ([dirname(__DIR__, 2).'/wp-content/plugins/weact-core/src', '/opt/weact/plugins/weact-core/src'] as $candidate) {
            $directory = realpath($candidate);
            $anchor = $candidate.'/NativePdoContentsSearchSource.php';
            if ($directory === $candidate && is_dir($directory) && !is_link($candidate)
                && is_file($anchor) && !is_link($anchor) && is_readable($anchor)) {
                return $directory.'/';
            }
        }
        throw new RuntimeException('Native search modules unavailable');
    }
}
