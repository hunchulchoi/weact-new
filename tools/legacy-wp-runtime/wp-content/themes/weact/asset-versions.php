<?php
declare(strict_types=1);

/** Use content, not timestamps, so every browser/CDN sees a new URL after a release. */
function weact_asset_versions(string $directory): array
{
    $versions=[];
    foreach(['style.css','assets/site.js'] as $asset){
        $path=rtrim($directory,'/').'/'.$asset;
        $digest=is_file($path)&&is_readable($path)?hash_file('sha256',$path):false;
        if($digest===false)throw new RuntimeException('Required theme asset is unavailable');
        $versions[$asset]=$digest;
    }
    foreach(['assets/search.js','assets/search.css','assets/link-player.js'] as $asset){
        $path=rtrim($directory,'/').'/'.$asset;
        if(is_file($path))$versions[$asset]=hash_file('sha256',$path);
    }
    return $versions;
}
