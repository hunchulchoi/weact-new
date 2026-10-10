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
        return ['present'=>metadata_exists('user',$actor,self::META),'raw'=>get_user_meta($actor,self::META,true)];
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
        $seen=[];$count=0;
        foreach($value['resources']as$resource=>$ids){
            if(!is_string($resource)||!in_array($resource,self::RESOURCES,true)||!is_array($ids))return false;
            foreach($ids as$id=>$uuid){
                // PHP converts canonical decimal object keys to int on unserialization.
                $key=(string)$id;$number=filter_var($key,FILTER_VALIDATE_INT);
                if(!preg_match('/^[1-9][0-9]*$/D',$key)||$number===false||$number<1||(string)$number!==$key
                    ||isset($seen[$key])||!is_string($uuid)||!preg_match(self::UUID,$uuid)||++$count>20)return false;
                $seen[$key]=true;
            }
        }
        return $value;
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
