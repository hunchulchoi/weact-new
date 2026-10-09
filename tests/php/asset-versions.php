<?php
declare(strict_types=1);
$root=__DIR__.'/../../wp-content/themes/weact';
require $root.'/asset-versions.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/HtmlCache.php';
function is_user_logged_in():bool{return false;}
function assetAssert(bool $ok,string $message):void{if(!$ok)throw new RuntimeException($message);}
$dir=sys_get_temp_dir().'/weact-asset-test-'.bin2hex(random_bytes(8));
mkdir($dir.'/assets',0700,true);
try{
    copy($root.'/template.php',$dir.'/template.php');
    file_put_contents($dir.'/style.css',':root{--brand:#713b49}');
    file_put_contents($dir.'/assets/site.js','console.log("v1");');
    $v1=weact_asset_versions($dir);
    assetAssert($v1['style.css']===hash_file('sha256',$dir.'/style.css'),'CSS content digest required');
    assetAssert($v1['assets/site.js']===hash_file('sha256',$dir.'/assets/site.js'),'JS content digest required');
    assetAssert($v1===weact_asset_versions($dir),'Unchanged content must keep URLs stable');
    $config=['view'=>'home','asset_url'=>'/theme/assets','home_url'=>'/','api_url'=>'/api/animals','is_demo'=>true,'animal'=>null,'intro'=>null];
    ob_start();require $dir.'/template.php';$html1=ob_get_clean();
    assetAssert(str_contains($html1,'/../style.css?v='.$v1['style.css']),'Rendered stylesheet must use content version');
    assetAssert(str_contains($html1,'/site.js?v='.$v1['assets/site.js']),'Rendered script must use content version');
    $config['asset_versions']=$v1;
    $key1=Weact\HtmlCache::key([],$config,'unchanged-template');
    $mtime=filemtime($dir.'/style.css');
    file_put_contents($dir.'/style.css',':root{--brand:#086872}');touch($dir.'/style.css',$mtime);
    $v2=weact_asset_versions($dir);
    assetAssert($v2['style.css']!==$v1['style.css'],'CSS changed with identical mtime must get a new URL');
    assetAssert($v2['assets/site.js']===$v1['assets/site.js'],'CSS change must preserve script version');
    $config['asset_versions']=$v2;
    assetAssert(Weact\HtmlCache::key([],$config,'unchanged-template')!==$key1,'CSS-only release must invalidate rendered HTML');
    ob_start();require $dir.'/template.php';$html2=ob_get_clean();
    assetAssert(str_contains($html2,'/../style.css?v='.$v2['style.css']),'New CSS URL required after update');
    assetAssert(!str_contains($html2,'/../style.css?v='.$v1['style.css']),'Old CSS URL must not survive render');
    file_put_contents($dir.'/assets/site.js','console.log("v2");');
    $v3=weact_asset_versions($dir);
    assetAssert($v3['style.css']===$v2['style.css'] && $v3['assets/site.js']!==$v2['assets/site.js'],'JS-only version required');
    $config['asset_versions']=$v3;
    assetAssert(Weact\HtmlCache::key([],$config,'unchanged-template')!==Weact\HtmlCache::key([],['asset_versions'=>$v2]+$config,'unchanged-template'),'JS-only release must invalidate rendered HTML');
    file_put_contents($dir.'/assets/search.css','mark{background:green}');
    file_put_contents($dir.'/assets/search.js','console.log("search");');
    $searchVersions=weact_asset_versions($dir);
    assetAssert(isset($searchVersions['assets/search.css'],$searchVersions['assets/search.js']),'Search assets need content versions');
    $config['asset_versions']=$searchVersions;
    ob_start();require $dir.'/template.php';$searchHtml=ob_get_clean();
    assetAssert(str_contains($searchHtml,'/search.css?v='.$searchVersions['assets/search.css']) && str_contains($searchHtml,'/search.js?v='.$searchVersions['assets/search.js']),'Search asset URLs included in header and footer');
    assetAssert(str_contains($searchHtml,'data-cms-search') && str_contains($searchHtml,'role="combobox"'),'Header search renders accessible form');
    file_put_contents($dir.'/assets/search.js','console.log("search2");');
    assetAssert(weact_asset_versions($dir)['assets/search.js']!==$searchVersions['assets/search.js'],'Search edits invalidate URL');
    unlink($dir.'/style.css');
    try{weact_asset_versions($dir);throw new LogicException('Missing asset accepted');}
    catch(RuntimeException $expected){assetAssert(str_contains($expected->getMessage(),'asset'),'Missing asset must fail explicitly');}
    $index=file_get_contents($root.'/index.php');
    assetAssert(str_contains($index,"'asset_versions'=>weact_asset_versions(__DIR__)"),'HTML cache projection must include current asset versions');
}finally{
    foreach(['template.php','style.css','assets/site.js','assets/search.js','assets/search.css'] as $file)if(is_file($dir.'/'.$file))unlink($dir.'/'.$file);
    rmdir($dir.'/assets');rmdir($dir);
}
echo "asset version assertions passed\n";
