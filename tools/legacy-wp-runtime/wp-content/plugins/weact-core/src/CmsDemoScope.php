<?php
declare(strict_types=1);
namespace Weact;

/** Opt-in Next CMS fixture read restriction. It never supplies a native grant. */
final class CmsDemoScope
{
    public const META='_weact_next_cms_demo_scope';
    private const RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
    private const UUID='/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/D';
    private const RUN='/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D';

    /** Internal snapshot only: distinguish an absent opt-in from invalid empty metadata. */
    public static function authority(): array
    {
        $actor=get_current_user_id();
        $present=metadata_exists('user',$actor,self::META);$rows=get_user_meta($actor,self::META,false);
        if(!is_array($rows)||count($rows)>1||($present&&count($rows)!==1))return ['present'=>true,'raw'=>false];
        return ['present'=>$present||count($rows)===1,'raw'=>count($rows)===1?$rows[0]:''];
    }
    public static function present(): bool {return metadata_exists('user',get_current_user_id(),self::META);}
    private static function keys(array $value,array $expected): bool
    {
        $keys=array_keys($value);sort($keys);sort($expected);return $keys===$expected;
    }
    /** null is the unchanged policy; false is a present but unusable scope. */
    private static function scope(): array|false|null
    {
        $actor=get_current_user_id();$authority=self::authority();if(!$authority['present'])return null;
        $value=$authority['raw'];$now=time();
        if(!is_array($value)||!self::keys($value,['version','actor','run','expiresAt','resources'])
            ||$value['version']!==1||!is_int($value['actor'])||$value['actor']!==$actor||$actor<1
            ||!is_string($value['run'])||!preg_match(self::RUN,$value['run'])
            ||!is_int($value['expiresAt'])||$value['expiresAt']<=$now||$value['expiresAt']>$now+86400
            ||!is_array($value['resources']))return false;
        $seen=[];$seenUuid=[];$count=0;
        foreach($value['resources']as$resource=>$ids){
            if(!is_string($resource)||!in_array($resource,self::RESOURCES,true)||!is_array($ids))return false;
            foreach($ids as$id=>$uuid){
                // PHP converts canonical decimal object keys to int on unserialization.
                $key=(string)$id;$number=filter_var($key,FILTER_VALIDATE_INT);
                if(!preg_match('/^[1-9][0-9]*$/D',$key)||$number===false||$number<1||(string)$number!==$key
                    ||$number>9007199254740991||isset($seen[$key])||!is_string($uuid)||!preg_match(self::UUID,$uuid)||isset($seenUuid[$uuid])||++$count>20)return false;
                $seen[$key]=true;$seenUuid[$uuid]=true;
            }
        }
        return $value;
    }
    /** Fresh native multiple-row read: the first duplicate row is never authority. */
    private static function freshScope(int $actor): array|false|null
    {
        wp_cache_delete($actor,'user_meta');
        return self::scope();
    }
    private static function createdProof(\WP_Post $expected,string $resource,string $run,int $actor): array|false
    {
        global $wpdb;
        wp_cache_delete($expected->ID,'posts');wp_cache_delete($expected->ID,'post_meta');
        $post=get_post($expected->ID);
        if(($wpdb->last_error??'')!==''||!$post instanceof \WP_Post||get_current_user_id()!==$actor
            ||!is_int($post->ID)||$post->ID<1||$post->ID>9007199254740991
            ||$post->post_type!=='weact_story'||$post->post_status!=='draft'||$post->post_password!==''
            ||(string)$post->post_parent!=='0'||(string)$post->post_author!==(string)$actor)return false;
        // Reject stale caller objects too; this method never changes native content.
        foreach(['ID','post_author','post_parent','post_type','post_status','post_password','post_title','post_content']as$key)
            if($post->$key!==$expected->$key)return false;
        $metadata=[];
        foreach(['_weact_public_id','_weact_next_cms_fixture_run','_weact_board_tab','_weact_next_cms_created']as$key){
            $rows=get_post_meta($post->ID,$key,false);
            if(($wpdb->last_error??'')!==''||!is_array($rows)||count($rows)!==1)return false;
            $metadata[$key]=$rows[0];
        }
        $uuid=$metadata['_weact_public_id'];$origin=$metadata['_weact_next_cms_created'];
        if(!is_string($uuid)||!preg_match(self::UUID,$uuid)||$metadata['_weact_next_cms_fixture_run']!==$run
            ||$metadata['_weact_board_tab']!==substr($resource,8)||!is_array($origin)
            ||!self::keys($origin,['version','actor','run','resource','mutationId','requestHash'])
            ||$origin['version']!==1||$origin['actor']!==$actor||$origin['run']!==$run||$origin['resource']!==$resource
            ||!is_string($origin['mutationId'])||!preg_match(self::RUN,$origin['mutationId'])
            ||!is_string($origin['requestHash'])||!preg_match('/^[a-f0-9]{64}$/D',$origin['requestHash']))return false;
        return ['uuid'=>$uuid,'origin'=>$origin];
    }
    /** @internal CmsCreate transaction only. Scope membership is never a write grant.
     * No transaction control or compensation here: false requires caller rollback.
     */
    public static function recordCreated(\WP_Post $post,string $resource,string $run): bool
    {
        try{
            global $wpdb;$actor=get_current_user_id();$old=self::freshScope($actor);
            if($old===null)return true;
            if($old===false||!in_array($resource,self::RESOURCES,true)||$old['run']!==$run)return false;
            if(!isset($wpdb)||($wpdb->last_error??'')!=='')return false;
            $active=$wpdb->get_var('SELECT @@session.in_transaction');
            if(($wpdb->last_error??'')!==''||!in_array($active,[1,'1'],true)||get_current_user_id()!==$actor)return false;
            $proof=self::createdProof($post,$resource,$run,$actor);if($proof===false)return false;
            $key=(string)$post->ID;$uuid=$proof['uuid'];$count=0;$already=false;
            foreach($old['resources']as$existingResource=>$ids)foreach($ids as$id=>$existingUuid){
                ++$count;
                if((string)$id===$key){if($existingResource!==$resource||$existingUuid!==$uuid)return false;$already=true;}
                elseif($existingUuid===$uuid)return false;
            }
            if(!$already&&$count>=20)return false;
            if(get_current_user_id()!==$actor||self::freshScope($actor)!==$old
                ||self::createdProof($post,$resource,$run,$actor)!==$proof)return false;
            if($already)return self::freshScope($actor)===$old&&get_current_user_id()===$actor;
            $next=$old;$next['resources'][$resource][$key]=$uuid;
            $wpdb->last_error='';$updated=update_user_meta($actor,self::META,$next,$old);
            if(($updated!==true&&(!is_int($updated)||$updated<1))||($wpdb->last_error??'')!=='')return false;
            if(get_current_user_id()!==$actor||self::freshScope($actor)!==$next
                ||self::createdProof($post,$resource,$run,$actor)!==$proof)return false;
            // Post/meta hooks may revoke the scope: no successful return from an old row.
            return get_current_user_id()===$actor&&self::freshScope($actor)===$next
                &&($wpdb->last_error??'')==='';
        }catch(\Throwable $ignored){return false;}
    }
    public static function allowsResource(string $resource): bool
    {
        $scope=self::scope();return $scope===null||is_array($scope)&&!empty($scope['resources'][$resource]);
    }
    public static function allowsPost(\WP_Post $post,string $resource): bool
    {
        $scope=self::scope();if($scope===null)return true;if($scope===false)return false;
        $uuid=$scope['resources'][$resource][(string)$post->ID]??null;
        return is_string($uuid)&&$post->post_type==='weact_story'&&(int)$post->post_author===get_current_user_id()
            &&$resource==='stories.'.CmsCategory::category($post)
            &&get_post_meta($post->ID,'_weact_board_tab',true)===substr($resource,8)
            &&get_post_meta($post->ID,'_weact_next_cms_fixture_run',true)===$scope['run']
            &&get_post_meta($post->ID,'_weact_public_id',true)===$uuid;
    }
}
