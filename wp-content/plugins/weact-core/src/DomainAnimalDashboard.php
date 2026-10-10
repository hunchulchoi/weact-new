<?php
declare(strict_types=1);
namespace Weact;

/** Current, overlapping administrative counts, including existing public available-tab membership. */
final class DomainAnimalDashboard
{
    private static function error(string $code,int $status): \WP_Error {return new \WP_Error($code,'개체 현황을 불러올 수 없습니다.',['status'=>$status]);}
    private static function headers(): array {return ['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff'];}
    private static function response(array|\WP_Error $value): \WP_REST_Response {return $value instanceof \WP_Error?new \WP_REST_Response(['code'=>$value->get_error_code()],$value->get_error_data()['status'],self::headers()):new \WP_REST_Response($value,200,self::headers());}
    private static function authority(array $session): array
    {
        $id=$session['actor']['id'];$user=get_userdata($id);if(!$user instanceof \WP_User)throw new \RuntimeException();
        return ['id'=>$id,'role'=>weact_role(),'roles'=>$user->roles,'caps'=>$user->allcaps];
    }
    private static function count(mixed $value): int
    {
        if(is_int($value)){if($value<0 || $value>9007199254740991)throw new \RuntimeException();return$value;}
        if(!is_string($value) || !preg_match('/^(?:0|[1-9][0-9]{0,15})$/D',$value) || (strlen($value)===16 && strcmp($value,'9007199254740991')>0))throw new \RuntimeException();
        return(int)$value;
    }
    public static function summary(array $query=[]): array|\WP_Error
    {
        try{
            $session=DomainAnimalBridge::session();if($session instanceof \WP_Error)return$session;$before=self::authority($session);
            if($query!==[])return self::error('INVALID_REQUEST',400);
            global $wpdb;if(!is_string($wpdb->prefix) || !preg_match('/^[a-zA-Z0-9_]+$/D',$wpdb->prefix))throw new \RuntimeException();
            $prefix=$wpdb->prefix.'weact_';$where='a.deleted_at IS NULL';
            if($before['role']==='operator')$where.=" AND a.protection_status<>'deceased'";
            elseif($before['role']!=='admin')return self::error('FORBIDDEN',403);
            $recruiting=Policy::publicTabWhere('available','a');
            $row=$wpdb->get_row("SELECT COUNT(*) AS total, COALESCE(SUM(a.protection_status='in_care'),0) AS inCare, COALESCE(SUM(a.adoption_status='adopted'),0) AS adopted, COALESCE(SUM(a.application_status='under_review'),0) AS underReview, COALESCE(SUM($recruiting),0) AS recruiting FROM {$prefix}animals a JOIN {$prefix}species s ON s.id=a.species_id WHERE $where",ARRAY_A);
            // Inspect the aggregate's own error before session refresh can run another query.
            if(($wpdb->last_error??'')!=='' || !is_array($row))throw new \RuntimeException();
            $keys=array_keys($row);sort($keys);if($keys!==['adopted','inCare','recruiting','total','underReview'])throw new \RuntimeException();
            $counts=[];foreach(['total','inCare','adopted','underReview','recruiting']as$key)$counts[$key]=self::count($row[$key]);
            foreach(['inCare','adopted','underReview','recruiting']as$key)if($counts[$key]>$counts['total'])throw new \RuntimeException();
            $current=DomainAnimalBridge::session();if($current instanceof \WP_Error)return$current;
            if(self::authority($current)!==$before)return self::error('FORBIDDEN',403);
            return ['counts'=>$counts,'asOf'=>gmdate('Y-m-d\TH:i:s\Z')];
        }catch(\Throwable $e){return self::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function register(): void
    {
        if(getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')!=='1')return;
        // Also wrap native cookie/nonce/permission failures, which precede the callback.
        add_filter('rest_post_dispatch',static function($response,$server,$request){
            if(preg_match('#^/weact/v1/next-cms/animal-dashboard/?$#D',$request->get_route()))foreach(self::headers()as$key=>$value)$response->header($key,$value);
            return$response;
        },10,3);
        add_action('rest_api_init',static function(){
            register_rest_route('weact/v1','/next-cms/animal-dashboard',['methods'=>'GET','permission_callback'=>[DomainAnimalBridge::class,'permission'],'callback'=>static function($request){
                // WordPress matches HEAD against GET routes; do not perform its aggregate.
                if($request->get_method()!=='GET'){$response=self::response(self::error('INVALID_REQUEST',405));$response->header('Allow','GET');return$response;}
                return self::response(self::summary($request->get_query_params()));
            }]);
        });
    }
}
