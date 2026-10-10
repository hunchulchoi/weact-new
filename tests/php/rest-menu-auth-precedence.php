<?php
declare(strict_types=1);
class WP_Error {public function __construct(public string $code,public string $message,public array $data){}}
$logged=false;function is_user_logged_in(){return $GLOBALS['logged'];}
require __DIR__.'/../../wp-content/plugins/weact-core/src/RestApi.php';
$count=0;foreach([null,false,new stdClass()]as$request){foreach([false,true]as$logged){$result=Weact\RestApi::managePermission($request);$count++;if(!$result instanceof WP_Error || $result->data['status']!==($logged?403:401))throw new RuntimeException('Native anonymous denial precedence');}}
echo 'REST menu auth precedence '.$count.' assertions passed'.PHP_EOL;
