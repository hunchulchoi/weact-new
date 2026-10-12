<?php
declare(strict_types=1);
namespace Weact;

/** Dedicated, short-lived draft pilot. This never enables the generic fixture writer. */
final class CmsDraftPilot
{
    public const MARKER='_weact_next_cms_write_pilot_run';
    private const RESOURCE='stories.rescue';
    private const RUN='/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D';
    public static function configured(): bool {return getenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW')==='1';}
    private static function keys(array $a,array $keys): bool {$actual=array_keys($a);sort($actual);sort($keys);return $actual===$keys;}
    private static function frame(): bool
    {
        global $wpdb;$run=getenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN');
        return self::configured()&&is_string($run)&&preg_match(self::RUN,$run)===1
            &&getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='disabled'&&getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED')==='1'
            &&getenv('WEACT_WORKER_ENABLED')==='0'&&getenv('WEACT_DATA_SCOPE')==='weact-new'
            &&wp_get_environment_type()==='staging'&&$wpdb->prefix==='weactnew_'
            &&home_url('/')==='https://weact-new.devfor.link/';
    }
    /** Private RAM authority, never serialized. No call to CmsBridge::session (avoids recursion). */
    public static function authority(): array|\WP_Error|null
    {
        if(!self::configured())return null;
        try{
            global $wpdb;$actor=get_current_user_id();wp_cache_delete($actor,'user_meta');$wpdb->last_error='';
            $marker=get_user_meta($actor,self::MARKER,false);
            if($wpdb->last_error!==''||!is_array($marker)||!array_is_list($marker))return CmsMutation::error('SOURCE_UNAVAILABLE',503);
            if($marker===[])return metadata_exists('user',$actor,self::MARKER)?CmsMutation::error('FORBIDDEN',403):null;
            if(!self::frame()||$marker!==[getenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN')])return CmsMutation::error('FORBIDDEN',403);
            $cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;clean_user_cache($actor);$user=get_userdata($actor);
            $parts=is_string($cookie)&&strlen($cookie)<=4096?wp_parse_auth_cookie($cookie,'logged_in'):false;
            if(!is_string($cookie)||!$user instanceof \WP_User||wp_validate_auth_cookie($cookie,'logged_in')!==$actor
                ||!is_string($parts['expiration']??null)||!ctype_digit($parts['expiration'])||(int)$parts['expiration']<=time())return CmsMutation::error('AUTH_REQUIRED',401);
            if($actor<1||$actor>9007199254740991||(int)$user->ID!==$actor||$user->roles!==['weact_client']||!user_can($user,'read'))return CmsMutation::error('FORBIDDEN',403);
            foreach((array)$user->allcaps as$cap=>$allow)if($allow&&!in_array($cap,['read','weact_client'],true))return CmsMutation::error('FORBIDDEN',403);
            $values=[];
            foreach(['_weact_client_disabled','_weact_client_permissions','_weact_next_cms_fixture_create_grant',CmsDemoScope::META]as$key){
                $wpdb->last_error='';$values[$key]=get_user_meta($actor,$key,false);
                if($wpdb->last_error!==''||!is_array($values[$key])||!array_is_list($values[$key])||count($values[$key])>1)return CmsMutation::error('SOURCE_UNAVAILABLE',503);
            }
            if(!in_array($values['_weact_client_disabled'],[[],[''],['0']],true))return CmsMutation::error('AUTH_REQUIRED',401);
            $policy=['version'=>1,'resources'=>[self::RESOURCE=>['view'=>true,'create'=>true,'edit'=>true,'publish'=>false,'delete'=>false]]];
            if($values['_weact_client_permissions']!==[$policy])return CmsMutation::error('FORBIDDEN',403);
            $grant=$values['_weact_next_cms_fixture_create_grant'][0]??null;$scope=$values[CmsDemoScope::META][0]??null;$run=$marker[0];
            if(!is_array($grant)||!self::keys($grant,['version','run','resources','expiresAt'])||$grant['version']!==1||$grant['run']!==$run
                ||$grant['resources']!==[self::RESOURCE]||!is_int($grant['expiresAt'])||$grant['expiresAt']<=time()||$grant['expiresAt']>time()+1800
                ||!is_array($scope)||!self::keys($scope,['version','actor','run','expiresAt','resources'])||$scope['version']!==1
                ||$scope['actor']!==$actor||$scope['run']!==$run||$scope['expiresAt']!==$grant['expiresAt']
                ||!is_array($scope['resources'])||array_keys($scope['resources'])!==[self::RESOURCE]
                ||!CmsDemoScope::allowsResource(self::RESOURCE))return CmsMutation::error('FORBIDDEN',403);
            // Each membership is an existing native draft owned by this actor/run.
            foreach($scope['resources'][self::RESOURCE] as$id=>$uuid){
                clean_post_cache((int)$id);wp_cache_delete((int)$id,'post_meta');$post=get_post((int)$id);
                if(!$post instanceof \WP_Post||$post->post_type!=='weact_story'||$post->post_status!=='draft'
                    ||(int)$post->post_author!==$actor||(int)$post->post_parent!==0||$post->post_password!==''
                    ||get_post_meta((int)$id,'_weact_next_cms_fixture_run',false)!==[$run]
                    ||get_post_meta((int)$id,'_weact_public_id',false)!==[$uuid]
                    ||get_post_meta((int)$id,'_weact_board_tab',false)!==['rescue'])return CmsMutation::error('FORBIDDEN',403);
            }
            // CmsDemoScope validates every ID/UUID and the bounded membership set.
            $finalMarker=get_user_meta($actor,self::MARKER,false);
            if($wpdb->last_error!=='')return CmsMutation::error('SOURCE_UNAVAILABLE',503);
            if($finalMarker!==$marker)return CmsMutation::error('FORBIDDEN',403);
            return ['actor'=>$actor,'run'=>$run,'expiresAt'=>$grant['expiresAt'],'cookie'=>hash('sha256',$cookie),
                'roles'=>$user->roles,'caps'=>$user->allcaps,'marker'=>$marker,'values'=>$values];
        }catch(\Throwable $ignored){return CmsMutation::error('SOURCE_UNAVAILABLE',503);}
    }
    public static function sessionProof(): array|\WP_Error|null
    {
        $a=self::authority();if(!is_array($a))return $a;$b=self::authority();
        if($b!==$a)return $b instanceof \WP_Error?$b:CmsMutation::error('FORBIDDEN',403);
        return ['version'=>1,'actorId'=>$a['actor'],'run'=>$a['run'],'resource'=>self::RESOURCE,'expiresAt'=>$a['expiresAt']*1000];
    }
    /** Creation may append exactly its new owner via CmsDemoScope::recordCreated. */
    public static function matches(array $expected,bool $creating=false): bool
    {
        $current=self::authority();if(!is_array($current))return false;
        if($creating){
            $old=$expected['values'][CmsDemoScope::META][0];$next=$current['values'][CmsDemoScope::META][0];
            $oldIds=$old['resources'][self::RESOURCE];$nextIds=$next['resources'][self::RESOURCE];
            foreach($oldIds as$id=>$uuid)if(($nextIds[$id]??null)!==$uuid)return false;
            $added=array_diff_key($nextIds,$oldIds);if(count($added)>1)return false;
            foreach($added as$id=>$uuid){
                $rows=get_post_meta((int)$id,'_weact_next_cms_created',false);$origin=$rows[0]??null;
                if(count($rows)!==1||!is_array($origin)||($origin['actor']??null)!==$expected['actor']
                    ||($origin['run']??null)!==$expected['run']||($origin['resource']??null)!==self::RESOURCE)return false;
            }
            unset($old['resources'],$next['resources']);if($old!==$next)return false;
            unset($expected['values'][CmsDemoScope::META],$current['values'][CmsDemoScope::META]);
        }
        return $current===$expected;
    }
    public static function allowsCreate(string $resource): bool {return $resource===self::RESOURCE&&is_array(self::authority());}
    public static function allowsPost(\WP_Post $post): bool
    {
        $a=self::authority();if(!is_array($a))return false;
        if($post->post_type!=='weact_story'||$post->post_status!=='draft'||$post->post_password!==''||(int)$post->post_parent!==0
            ||(int)$post->post_author!==$a['actor']||get_post_meta($post->ID,'_weact_next_cms_fixture_run',false)!==[$a['run']]
            ||get_post_meta($post->ID,'_weact_board_tab',false)!==['rescue']||get_post_meta($post->ID,'_thumbnail_id',false)!==[]
            ||count(get_post_meta($post->ID,'_weact_public_id',false))!==1||!CmsDemoScope::allowsPost($post,self::RESOURCE)||!self::bodySupported($post->post_content))return false;
        return self::matches($a);
    }
    public static function bodySupported(string $html): bool
    {
        if(strlen($html)>2097152)return false;
        if(CmsMutation::basicSupported($html))return true;
        $prose='';$rebuilt='';$tables=0;
        foreach(parse_blocks($html)as$block){
            if(($block['blockName']??null)===null){$prose.=$block['innerHTML']??'';$rebuilt.=$block['innerHTML']??'';}
            elseif(($block['blockName']??null)==='core/table'&&CmsEditorTable::supportedBlock($block)){$rebuilt.=serialize_block($block);++$tables;}
            else return false;
        }
        return $tables>0&&$rebuilt===$html&&CmsMutation::basicSupported($prose);
    }
}
