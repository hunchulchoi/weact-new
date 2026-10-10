<?php
declare(strict_types=1);
require __DIR__.'/next-cms-animal-photos.php';
use Weact\DomainAnimalPhotoBridge as PhotoHeadBridge;
use Weact\Repository as PhotoHeadRepository;
use Weact\Storage as PhotoHeadStorage;
final class PhotoHeadRequest
{
    public function __construct(private string $method,private array $query,private array $path,private string $nonce='abc1234567'){}
    public function get_method():string{return $this->method;}
    public function get_query_params():array{return $this->query;}
    public function get_url_params():array{return $this->path;}
    public function get_header(string $name):string{return $this->nonce;}
}
reset_actor();PhotoHeadRepository::$rows=[$row];PhotoHeadRepository::$photoRows=$photos;PhotoHeadRepository::$afterPhotos=null;PhotoHeadStorage::$after=null;$wpdb->last_error='';$count=0;
$metadata=$routes['/next-cms/animals/(?P<uuid>[a-f0-9-]{36})/photos'];
$binary=$routes['/next-cms/animals/(?P<uuid>[a-f0-9-]{36})/photos/(?P<asset>[a-f0-9-]{36})'];
// Prevent the baseline raw callback's exit while proving that HEAD reaches storage.
PhotoHeadStorage::$after=static function(){throw new RuntimeException('HEAD must never fetch derivative storage');};
foreach([['binary',$binary,['version'=>'3','asset_version'=>'1','variant'=>'card_320','sha'=>$sha]],['metadata',$metadata,['version'=>'3']]]as[$name,$route,$query]){
    foreach(['HEAD','POST','OPTIONS']as$method){
        foreach([$query,[]]as$params){
            $request=new PhotoHeadRequest($method,$params,['uuid'=>$uuid,'asset'=>$asset]);
            check(($route['permission_callback'])($request)===true);
            $reads=PhotoHeadStorage::$reads;$ownerReads=0;PhotoHeadRepository::$after=static function()use(&$ownerReads){$ownerReads++;};
            ob_start();$result=($route['callback'])($request);$output=ob_get_clean();
            check($result instanceof WP_REST_Response && $result->status===405);
            check($result->data===['code'=>'INVALID_REQUEST']);
            check($output==='' && PhotoHeadStorage::$reads===$reads && $ownerReads===0);
            check(($result->headers['Allow']??null)==='GET');
            check(($result->headers['Cache-Control']??null)==='private, no-store' && ($result->headers['Vary']??null)==='Cookie' && ($result->headers['X-Content-Type-Options']??null)==='nosniff');
        }
    }
}
PhotoHeadStorage::$after=null;PhotoHeadRepository::$after=null;
$get=new PhotoHeadRequest('GET',['version'=>'3'],['uuid'=>$uuid]);$reads=PhotoHeadStorage::$reads;
check(($metadata['permission_callback'])($get)===true);
$response=($metadata['callback'])($get);check($response instanceof WP_REST_Response && $response->status===200 && count($response->data['items'])===1);check(PhotoHeadStorage::$reads===$reads);
$bad=new PhotoHeadRequest('GET',[],['uuid'=>$uuid]);check(($metadata['callback'])($bad)->status===400);
foreach([$metadata,$binary]as$route){
    $request=new PhotoHeadRequest('HEAD',['version'=>'3'],['uuid'=>$uuid,'asset'=>$asset],'wrongnonce');status(($route['permission_callback'])($request),401);
    reset_actor();$GLOBALS['state']['valid']=false;$validNonce=new PhotoHeadRequest('HEAD',['version'=>'3'],['uuid'=>$uuid,'asset'=>$asset]);status(($route['permission_callback'])($validNonce),401);
    reset_actor();$GLOBALS['state']['manage']=false;status(($route['permission_callback'])($validNonce),403);reset_actor();
}
echo 'Next CMS animal photos HEAD '.$count.' assertions passed'.PHP_EOL;
