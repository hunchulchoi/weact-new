<?php
declare(strict_types=1);
namespace Weact;

/** Fixture-only permission REST adapter. Registration does not open native writes. */
final class ClientPermissionMutationBridge
{
    private const ROUTE='/weact/v1/next-cms/client-management/permissions';
    private const HEADERS=['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff'];
    private static function error(string $code,int $status): \WP_Error
    {
        return new \WP_Error($code,match($code){'AUTH_REQUIRED'=>'로그인이 필요합니다.','FORBIDDEN'=>'접근 권한이 없습니다.','INVALID_REQUEST'=>'요청 형식을 확인해 주세요.','CONFLICT'=>'권한 자료가 변경되었습니다. 다시 확인해 주세요.','NO_CHANGE'=>'변경된 권한이 없습니다.','WRITE_DISABLED'=>'저장 연결을 준비 중입니다.',default=>'저장하지 못했습니다. 다시 시도해 주세요.'},['status'=>$status]);
    }
    private static function safe(\WP_Error $value): \WP_Error
    {
        $code=$value->get_error_code();$expected=['AUTH_REQUIRED'=>401,'FORBIDDEN'=>403,'INVALID_REQUEST'=>400,'CONFLICT'=>409,'NO_CHANGE'=>422,'WRITE_DISABLED'=>503,'SOURCE_UNAVAILABLE'=>503];
        $data=$value->get_error_data();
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
        add_action('rest_api_init',static function(){register_rest_route('weact/v1','/next-cms/client-management/permissions',[
            // Match common methods so native dispatch reaches the explicit 405 guard.
            'methods'=>['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'],'permission_callback'=>[self::class,'permission'],'callback'=>[self::class,'save'],
        ]);});
        add_filter('rest_post_dispatch',static function($response,$server,$request){
            if($response instanceof \WP_REST_Response && $request->get_route()===self::ROUTE){
                foreach(self::HEADERS as$key=>$value)$response->header($key,$value);
                if($response->get_status()===405)$response->header('Allow','POST');
            }
            return $response;
        },20,3);
    }
    /** Reuse the existing native developer mode; external queries cannot choose a mode. */
    private static function authority($request): true|\WP_Error
    {
        $nonce=$request->get_header('x_wp_nonce');
        $fixed=new class($nonce){public function __construct(private mixed $nonce){}public function get_query_params():array{return ['mode'=>'permissions'];}public function get_header($key):mixed{return $key==='x_wp_nonce'?$this->nonce:null;}};
        $permission=ClientManagementBridge::permission($fixed);
        return $permission instanceof \WP_Error?self::safe($permission):($permission===true?true:self::error('SOURCE_UNAVAILABLE',503));
    }
    public static function permission($request): true|\WP_Error
    {
        try{
            if($request->get_method()!=='POST')return self::error('INVALID_REQUEST',405);
            $permission=self::authority($request);if($permission instanceof \WP_Error)return $permission;
            return ClientPermissionMutation::enabled()?true:self::error('WRITE_DISABLED',503);
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    private static function keys(array $value,array $expected): bool {$keys=array_keys($value);sort($keys);sort($expected);return $keys===$expected;}
    private static function result(array $value,array $input,int $actor): array
    {
        if(!self::keys($value,['actorId','targetId','version','mutationId','changes','replayed']) || !is_int($actor) || $actor<1 || $actor>9007199254740991
            || !is_int($value['actorId']) || $value['actorId']!==$actor || !is_int($value['targetId']) || $value['targetId']!==$input['targetId'] || $value['targetId']===$actor
            || !is_string($value['version']) || preg_match('/^sha256:[a-f0-9]{64}$/D',$value['version'])!==1 || $value['version']===$input['version']
            || $value['mutationId']!==$input['mutationId'] || !is_bool($value['replayed']) || !is_array($value['changes']) || !array_is_list($value['changes'])
            || count($value['changes'])<1 || count($value['changes'])>4*count($input['resources'])+2)throw new \RuntimeException('Permission result unavailable');
        $ids=[...array_keys($input['resources']),'accounts'];$ops=['view','create','edit','delete'];$previous=-1;$changes=[];
        foreach($value['changes']as$change){
            if(!is_array($change) || !self::keys($change,['resource','operation','before','after']) || !is_string($change['resource']) || !is_string($change['operation']))throw new \RuntimeException('Permission result unavailable');
            $index=array_search($change['resource'],$ids,true);$op=array_search($change['operation'],$ops,true);
            if($index===false || $op===false || ($change['resource']==='accounts' && !in_array($change['operation'],['create','delete'],true))
                || (in_array($change['resource'],['about','volunteer','donate','stories.intro'],true) && in_array($change['operation'],['create','delete'],true))
                || !in_array($change['before'],['allow','deny','unset'],true) || !in_array($change['after'],['allow','deny'],true)
                || (($change['before']==='allow')===($change['after']==='allow')))throw new \RuntimeException('Permission result unavailable');
            $position=4*$index+$op;if($position<=$previous)throw new \RuntimeException('Permission result unavailable');$previous=$position;
            $proposal=$change['resource']==='accounts'?$input['accounts']:$input['resources'][$change['resource']];
            if(($proposal[$change['operation']]??null)!==($change['after']==='allow'))throw new \RuntimeException('Permission result unavailable');
            $changes[]=['resource'=>$change['resource'],'operation'=>$change['operation'],'before'=>$change['before'],'after'=>$change['after']];
        }
        $result=['actorId'=>$actor,'targetId'=>$input['targetId'],'version'=>$value['version'],'mutationId'=>$input['mutationId'],'changes'=>$changes,'replayed'=>$value['replayed']];
        if(strlen(json_encode($result,JSON_THROW_ON_ERROR))>65536)throw new \RuntimeException('Permission result unavailable');return $result;
    }
    public static function save($request): \WP_REST_Response
    {
        try{
            // Method failures remain 405; safe() handles known writer errors only.
            if($request->get_method()!=='POST')return new \WP_REST_Response(['code'=>'INVALID_REQUEST'],405,self::HEADERS);
            $permission=self::permission($request);if($permission instanceof \WP_Error)return self::response($permission);
            if($request->get_route()!==self::ROUTE || $request->get_query_params()!==[] || (isset($_SERVER['QUERY_STRING']) && $_SERVER['QUERY_STRING']!==''))return self::response(self::error('INVALID_REQUEST',400));
            $type=$request->get_header('content_type');
            if(!is_string($type) || strlen($type)>128 || preg_match('/^application\/json(?:;\s*charset=utf-8)?$/iD',$type)!==1)return self::response(self::error('INVALID_REQUEST',400));
            $raw=$request->get_body();if(!is_string($raw) || strlen($raw)<1 || strlen($raw)>32768)return self::response(self::error('INVALID_REQUEST',400));
            $input=ClientPermissionChangeInput::parse($raw);if($input instanceof \WP_Error)return self::response($input);
            $actor=get_current_user_id();$cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
            $value=ClientPermissionMutation::apply($input);if($value instanceof \WP_Error)return self::response($value);
            $permission=self::permission($request);if($permission instanceof \WP_Error)return self::response($permission);
            if(get_current_user_id()!==$actor || ($_COOKIE[LOGGED_IN_COOKIE]??null)!==$cookie)return self::response(self::error('FORBIDDEN',403));
            return self::response(self::result($value,$input,$actor));
        }catch(\Throwable $e){return self::response(self::error('SOURCE_UNAVAILABLE',503));}
    }
}
