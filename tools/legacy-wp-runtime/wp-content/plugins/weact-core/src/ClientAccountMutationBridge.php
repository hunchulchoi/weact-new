<?php
declare(strict_types=1);
namespace Weact;

/** Fixture-only account REST adapter. Registration does not open native writes. */
final class ClientAccountMutationBridge
{
    private const ROUTE='/weact/v1/next-cms/client-management/accounts';
    private const HEADERS=['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff'];
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.','NOT_FOUND'=>'계정을 찾을 수 없습니다.','INVALID_REQUEST'=>'요청 형식을 확인해 주세요.','CONFLICT'=>'계정 자료가 변경되었습니다. 다시 확인해 주세요.','NO_CHANGE'=>'변경할 내용이 없습니다.','WRITE_DISABLED'=>'저장 연결을 준비 중입니다.',default=>'저장하지 못했습니다. 다시 시도해 주세요.'},['status'=>$status]);
    }
    private static function safe(\WP_Error $value): \WP_Error
    {
        $code=$value->get_error_code();$data=$value->get_error_data();
        $expected=['AUTH_REQUIRED'=>401,'FORBIDDEN'=>403,'NOT_FOUND'=>404,'INVALID_REQUEST'=>400,'CONFLICT'=>409,'NO_CHANGE'=>422,'WRITE_DISABLED'=>503,'SOURCE_UNAVAILABLE'=>503];
        return isset($expected[$code]) && is_array($data) && ($data['status']??null)===$expected[$code]?self::error($code,$expected[$code]):self::error('SOURCE_UNAVAILABLE',503);
    }
    private static function response(array|\WP_Error $value): \WP_REST_Response
    {
        if($value instanceof \WP_Error){$value=self::safe($value);return new \WP_REST_Response(['code'=>$value->get_error_code()],$value->get_error_data()['status'],self::HEADERS);}
        return new \WP_REST_Response($value,200,self::HEADERS);
    }
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        add_action('rest_api_init',static function(){register_rest_route('weact/v1','/next-cms/client-management/accounts',[
            'methods'=>['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'],'permission_callback'=>[self::class,'permission'],'callback'=>[self::class,'save'],
        ]);});
        add_filter('rest_post_dispatch',static function($response,$server,$request){
            if($response instanceof \WP_REST_Response && $request->get_route()===self::ROUTE){
                foreach(self::HEADERS as$key=>$value)$response->header($key,$value);
                if($response->get_status()===405)$response->header('Allow','POST');
            }return $response;
        },20,3);
    }
    /** External query/body values cannot select the native authority mode. */
    private static function authority($request): true|\WP_Error
    {
        $nonce=$request->get_header('x_wp_nonce');
        $fixed=new class($nonce){public function __construct(private mixed $nonce){}public function get_query_params():array{return ['mode'=>'accounts'];}public function get_header($key):mixed{return $key==='x_wp_nonce'?$this->nonce:null;}};
        $permission=ClientManagementBridge::permission($fixed);
        return $permission instanceof \WP_Error?self::safe($permission):($permission===true?true:self::error('SOURCE_UNAVAILABLE',503));
    }
    public static function permission($request): true|\WP_Error
    {
        try{
            if($request->get_method()!=='POST')return self::error('INVALID_REQUEST',405);
            $permission=self::authority($request);if($permission instanceof \WP_Error)return $permission;
            return class_exists(ClientAccountMutation::class) && ClientAccountMutation::enabled()?true:self::error('WRITE_DISABLED',503);
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    private static function snapshot(string $operation,int $actor,mixed $cookie): array|\WP_Error
    {
        $snapshot=ClientManagementBridge::snapshot('accounts');if($snapshot instanceof \WP_Error)return self::safe($snapshot);
        if(get_current_user_id()!==$actor || ($_COOKIE[LOGGED_IN_COOKIE]??null)!==$cookie || ($snapshot['actor']['id']??null)!==$actor)return self::error('FORBIDDEN',403);
        if(($snapshot['delegation'][$operation]??null)!==true)return self::error('FORBIDDEN',403);
        return $snapshot;
    }
    private static function target(array $snapshot,int $id): ?array
    {
        foreach($snapshot['clients']as$client)if($client['id']===$id)return $client;
        return null;
    }
    private static function result(array $value,array $input,int $actor,array $before,array $after): array
    {
        $keys=array_keys($value);sort($keys);$expected=['actorId','operation','targetId','version','mutationId','replayed'];sort($expected);
        if($keys!==$expected || $actor<1 || $actor>9007199254740991 || !is_int($value['actorId']) || $value['actorId']!==$actor
            || $value['operation']!==$input['operation'] || !is_int($value['targetId']) || $value['targetId']<1 || $value['targetId']>9007199254740991 || $value['targetId']===$actor
            || ($input['operation']==='delete' && $value['targetId']!==$input['targetId'])
            || !is_string($value['version']) || preg_match('/^sha256:[a-f0-9]{64}$/D',$value['version'])!==1 || $value['version']===$input['version'] || $value['version']!==$after['version']
            || $value['mutationId']!==$input['mutationId'] || !is_bool($value['replayed']))throw new \RuntimeException('Account result unavailable');
        $target=self::target($after,$value['targetId']);
        if($target===null || $target['disabled']!==($input['operation']==='delete'))throw new \RuntimeException('Account result unavailable');
        if($input['operation']==='create' && $target['label']!==$input['displayName'])throw new \RuntimeException('Account result unavailable');
        $old=self::target($before,$value['targetId']);
        if($input['operation']==='delete' && $old!==null && ($target['label']!==$old['label'] || $target['delegation']!==$old['delegation'] || ($old['disabled'] && !$value['replayed'])))throw new \RuntimeException('Account result unavailable');
        $result=['actorId'=>$actor,'operation'=>$input['operation'],'targetId'=>$value['targetId'],'version'=>$value['version'],'mutationId'=>$input['mutationId'],'replayed'=>$value['replayed']];
        if(strlen(json_encode($result,JSON_THROW_ON_ERROR))>65536)throw new \RuntimeException('Account result unavailable');return $result;
    }
    public static function save($request): \WP_REST_Response
    {
        try{
            if($request->get_method()!=='POST')return new \WP_REST_Response(['code'=>'INVALID_REQUEST'],405,self::HEADERS);
            $permission=self::permission($request);if($permission instanceof \WP_Error)return self::response($permission);
            $actor=get_current_user_id();$cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
            if($request->get_route()!==self::ROUTE || $request->get_query_params()!==[] || (isset($_SERVER['QUERY_STRING']) && $_SERVER['QUERY_STRING']!==''))return self::response(self::error('INVALID_REQUEST',400));
            $type=$request->get_header('content_type');$encoding=$request->get_header('content_encoding');
            if(!is_string($type) || strlen($type)>128 || preg_match('/^application\/json(?:;\s*charset=utf-8)?$/iD',$type)!==1 || !in_array($encoding,[null,''],true))return self::response(self::error('INVALID_REQUEST',400));
            $raw=$request->get_body();if(!is_string($raw) || strlen($raw)<1 || strlen($raw)>32768)return self::response(self::error('INVALID_REQUEST',400));
            $input=ClientAccountChangeInput::parse($raw);if($input instanceof \WP_Error)return self::response($input);
            $before=self::snapshot($input['operation'],$actor,$cookie);if($before instanceof \WP_Error)return self::response($before);
            if($input['operation']==='delete'){
                $target=self::target($before,$input['targetId']);
                if($input['targetId']===$actor || ($target!==null && $target['protectedReasons']!==[]))return self::response(self::error('FORBIDDEN',403));
            }
            // The writer owns replay/CAS, target protection, password reauthentication
            // and transaction checks. A replay can have a stale input version or absent target.
            $value=ClientAccountMutation::apply($input);if($value instanceof \WP_Error)return self::response($value);
            $permission=self::permission($request);if($permission instanceof \WP_Error)return self::response($permission);
            $after=self::snapshot($input['operation'],$actor,$cookie);if($after instanceof \WP_Error)return self::response($after);
            $result=self::result($value,$input,$actor,$before,$after);
            if(get_current_user_id()!==$actor || ($_COOKIE[LOGGED_IN_COOKIE]??null)!==$cookie)return self::response(self::error('FORBIDDEN',403));
            return self::response($result);
        }catch(\Throwable $e){return self::response(self::error('SOURCE_UNAVAILABLE',503));}
    }
}
