<?php
declare(strict_types=1);
namespace Weact;

/** Client presentation only. Server permissions remain the policy service's responsibility. */
final class CmsEditor
{
    private const BASIC=['core/paragraph','core/heading','core/list','core/list-item','core/image','core/gallery',
        'core/table','core/quote','core/pullquote','core/buttons','core/button','core/separator'];
    private const CATEGORIES=['rescue','animal_updates','press','notice','report'];

    public static function register(): void
    {
        add_action('enqueue_block_editor_assets',[self::class,'enqueue'],20);
        add_filter('block_editor_settings_all',[self::class,'settings'],100,2);
        add_filter('admin_body_class',[self::class,'bodyClass']);
    }
    private static function client(): bool
    {
        $client=class_exists(ClientPolicy::class)?ClientPolicy::isClient():
            (class_exists(AdminChrome::class) && AdminChrome::isClient());
        if($client)return true;
        $user=wp_get_current_user();
        return $user instanceof \WP_User && in_array('weact_operator',(array)$user->roles,true)
            && !in_array('administrator',(array)$user->roles,true);
    }
    private static function scoped($post=null): bool
    {
        if($post!==null)return isset($post->post_type) && in_array($post->post_type,Cms::TYPES,true);
        $screen=get_current_screen();
        return $screen && in_array($screen->post_type??'',Cms::TYPES,true);
    }
    public static function settings(array $settings,$context): array
    {
        if(!self::client() || !self::scoped($context->post??null))return $settings;
        $settings['codeEditingEnabled']=false;
        $settings['enableOpenverseMediaCategory']=false;
        $settings['__experimentalBlockPatterns']=[];
        $settings['__experimentalBlockPatternCategories']=[];
        $settings['allowedBlockTypes']=self::BASIC;
        return $settings;
    }
    private static function label($value,int $limit=160): string
    {return is_string($value)?mb_substr(wp_strip_all_tags($value),0,$limit):'';}
    private static function url($value): string
    {
        if(!is_string($value) || strlen($value)>4096 || preg_match('/[\\\\\x00-\x20\x7f]/',$value))return '';
        $url=parse_url($value);$home=parse_url(home_url('/'));
        if(!is_array($url) || isset($url['user']) || isset($url['pass']) || !in_array($url['scheme']??'',['http','https'],true)
            || ($url['scheme']??null)!==($home['scheme']??null) || strtolower($url['host']??'')!==strtolower($home['host']??'')
            || ($url['port']??null)!==($home['port']??null))return '';
        return $value;
    }
    public static function context($post): array
    {
        $defaults=['resource'=>'','label'=>'콘텐츠 편집','public_url'=>'','back_url'=>'',
            'operations'=>['view'=>false,'create'=>false,'edit'=>false,'delete'=>false],'categories'=>[]];
        // The toolbar can accompany existing native CMS editors independently
        // of the new workspace. Native capabilities still authorize every write.
        if($post instanceof \WP_Post && in_array($post->post_type,Cms::TYPES,true) && (int)$post->ID>0){
            $editable=Cms::canManage() && current_user_can('edit_post',(int)$post->ID);
            $defaults['label']=$post->post_type==='weact_story'?'소식 편집':'페이지 편집';
            $defaults['operations']['edit']=$editable;
            $defaults['operations']['view']=$editable;
            $defaults['back_url']=admin_url('edit.php?post_type='.$post->post_type);
            if($editable && Cms::isPublicPost($post))$defaults['public_url']=Cms::link($post);
            if($post->post_type==='weact_story'){
                $defaults['resource']='stories.'.CmsCategory::category($post);
                if($editable)foreach(CmsCategory::TABS as$value=>$label)$defaults['categories'][]=compact('value','label');
            }
        }
        $raw=apply_filters('weact_cms_editor_context',$defaults,$post);
        if(!is_array($raw))$raw=[];
        $out=['enabled'=>true,'resource'=>'','label'=>self::label($raw['label']??'콘텐츠 편집'),
            'public_url'=>self::url($raw['public_url']??''),'back_url'=>self::url($raw['back_url']??''),'operations'=>[],'categories'=>[]];
        if(is_string($raw['resource']??null) && preg_match('/^[a-zA-Z0-9:._\/-]{1,80}$/D',$raw['resource']))$out['resource']=$raw['resource'];
        foreach(['view','create','edit','delete']as$key)$out['operations'][$key]=($raw['operations'][$key]??false)===true;
        foreach(is_array($raw['categories']??null)?$raw['categories']:[]as$category){
            if(!is_array($category) || !in_array($category['value']??null,self::CATEGORIES,true))continue;
            if(in_array($category['value'],array_column($out['categories'],'value'),true))continue;
            $out['categories'][]=['value'=>$category['value'],'label'=>self::label($category['label']??$category['value'])];
        }
        return $out;
    }
    public static function enqueue(): void
    {
        if(!self::scoped())return;
        global $post;$target=$post??get_post();if(!self::scoped($target))return;
        $base=dirname(__DIR__);$file=$base.'/weact-core.php';
        $script=$base.'/assets/cms-simple-editor.js';$style=$base.'/assets/cms-simple-editor.css';
        wp_enqueue_style('weact-cms-simple-editor',plugins_url('assets/cms-simple-editor.css',$file),[],hash_file('sha256',$style));
        wp_enqueue_script('weact-cms-simple-editor',plugins_url('assets/cms-simple-editor.js',$file),
            ['wp-element','wp-components','wp-data','wp-blocks','wp-api-fetch'],hash_file('sha256',$script),true);
        $handle=wp_script_is('weact-cms-editor','enqueued')?'weact-cms-editor':'weact-cms-simple-editor';
        wp_add_inline_script($handle,'window.WEACTCmsEditor='.wp_json_encode(self::context($target),JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT).';','before');
    }
    public static function bodyClass(string $classes): string
    {return self::scoped()?$classes.' weact-blog-editor'.(self::client()?' weact-simple-editor':''):$classes;}
}
