<?php
declare(strict_types=1);
namespace Weact;

/** Canonical public home weact_page seed (title/excerpt/body). Bootstrap wiring is root-owned. */
final class ClientHome
{
    public const OPTION='_weact_home_initialized';
    public const TITLE="우리는 생명을\n끝까지 지킵니다.";
    public const EXCERPT="구조의 순간부터 새로운 가족을 만나는 날까지.\n모든 생명이 자신만의 일상을 되찾을 수 있도록.";

    public static function register(): void
    {
        add_action('init',[self::class,'ensure'],40);
    }

    public static function ensure(): void
    {
        $existing=get_posts([
            'post_type'=>'weact_page',
            'name'=>'home',
            'post_status'=>'any',
            'numberposts'=>1,
            'suppress_filters'=>true,
        ]);
        if($existing){
            add_option(self::OPTION,1,'',false);
            return;
        }
        if(!add_option(self::OPTION,1,'',false))return;
        $id=wp_insert_post([
            'post_type'=>'weact_page',
            'post_name'=>'home',
            'post_status'=>'publish',
            'post_title'=>self::TITLE,
            'post_excerpt'=>self::EXCERPT,
            'post_content'=>'',
        ],true);
        if(is_wp_error($id) || !(int)$id){
            delete_option(self::OPTION);
        }
    }
}
