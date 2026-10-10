<?php
declare(strict_types=1);
// Intended as a standalone PHP server router, never included from wp-load.php.
// Product routing/listener deployment is an explicit operator action elsewhere.
ini_set('display_errors','0');error_reporting(0);
try{
    require_once __DIR__.'/native-module-loader.php';
    require_once NativeSearchModuleLoader::directory().'NativeSearchHttpEntrypoint.php';
    Weact\NativeSearchHttpEntrypoint::serve($_SERVER);
}catch(Throwable$error){
    // Dependency/layout failures cannot disclose PHP paths or private causes.
    $body=json_encode(['code'=>'weact_search_unavailable','message'=>'검색을 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.','data'=>['status'=>503]],JSON_THROW_ON_ERROR);
    if(($_SERVER['REQUEST_METHOD']??null)==='HEAD'){ini_set('default_mimetype','');header_remove('Content-Type');header_remove('Content-Length');}
    header_remove('X-Powered-By');http_response_code(503);
    header('Cache-Control: private, no-store');header('X-Content-Type-Options: nosniff');header('X-Robots-Tag: noindex, nofollow, noarchive');
    if(($_SERVER['REQUEST_METHOD']??null)!=='HEAD'){header('Content-Type: application/json; charset=utf-8');header('Content-Length: '.strlen($body));echo$body;}
}
