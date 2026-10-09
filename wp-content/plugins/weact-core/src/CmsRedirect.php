<?php
declare(strict_types=1);
namespace Weact;

/** Exact legacy board addresses resolve only to a unique, currently public story. */
final class CmsRedirect
{
    private const PATHS=['/base/board/act_read.php'=>16,'/base/board/thehome_read.php'=>18,
        '/base/board/press_read.php'=>19,'/base/board/news_read.php'=>7,'/default/board/donateHistory_read.php'=>8];

    public static function register(): void
    {
        // Core dispatches ?rest_route during parse_request, before template_redirect.
        add_action('parse_request',[self::class,'guardRequest'],0);
        add_action('template_redirect',[self::class,'handle'],0);
    }

    private static function requestPath(): ?string
    {
        $uri=$_SERVER['REQUEST_URI']??'';
        if(!is_string($uri))return null;
        $path=explode('?',$uri,2)[0];
        return isset(self::PATHS[$path])?$path:null;
    }

    private static function missing(): void
    {
        // Extra query args must not let the theme replace this refusal with another page.
        $_GET=['view'=>'missing'];status_header(404);nocache_headers();
        remove_action('template_redirect','redirect_canonical');
        remove_action('template_redirect','wp_old_slug_redirect');
    }

    public static function guardRequest($wp): void
    {
        $path=self::requestPath();if($path===null)return;
        $query=$_SERVER['QUERY_STRING']??'';
        try{
            if(in_array($_SERVER['REQUEST_METHOD']??'',['GET','HEAD'],true) && is_string($query)
                && self::identity($path,$query))return;
        }catch(\Throwable $error){}
        $wp->query_vars=['error'=>'404'];self::missing();
    }

    private static function identity(string $path,string $query): ?array
    {
        if(!isset(self::PATHS[$path]) || strlen($query)>256)return null;
        $args=[];
        foreach(explode('&',$query)as$part){
            $pair=explode('=',$part,2);
            if(count($pair)!==2 || !in_array($pair[0],['com_board_basic','com_board_idx','com_board_id'],true)
                || array_key_exists($pair[0],$args))return null;
            $args[$pair[0]]=$pair[1];
        }
        if(count($args)<2 || !isset($args['com_board_idx'],$args['com_board_id'])
            || $args['com_board_id']!==(string)self::PATHS[$path]
            || (isset($args['com_board_basic']) && $args['com_board_basic']!=='read_form'))return null;
        $query='com_board_basic=read_form&com_board_idx='.$args['com_board_idx'].'&com_board_id='.$args['com_board_id'];
        return CmsCategory::sourceIdentity('https://weactkorea.org'.$path.'?'.$query);
    }

    /** Match canonical identity even when historic stored query order differs. */
    private static function sourceUrls(array $identity): array
    {
        $path=parse_url($identity['url'],PHP_URL_PATH);
        $parts=['com_board_basic=read_form','com_board_idx='.$identity['idx'],'com_board_id='.$identity['board']];
        $urls=[];
        foreach([[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]as$order)
            $urls[]='https://weactkorea.org'.$path.'?'.implode('&',array_map(static fn($n)=>$parts[$n],$order));
        return $urls;
    }

    private static function candidates(array $identity): array
    {
        global $wpdb;
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$wpdb->prefix))throw new \RuntimeException('Legacy source lookup failed');
        $posts=$wpdb->prefix.'posts';$meta=$wpdb->prefix.'postmeta';$urls=self::sourceUrls($identity);
        $slots=implode(',',array_fill(0,count($urls),'%s'));
        // Empty means zero bytes, not collation equality: a space is an immutable value.
        $sql="SELECT DISTINCT p.ID FROM $posts p WHERE p.post_type='weact_story' AND (
            EXISTS (SELECT 1 FROM $meta immutable WHERE immutable.post_id=p.ID
                AND immutable.meta_key='_weact_cms_import_source_url' AND BINARY immutable.meta_value IN ($slots))
            OR (NOT EXISTS (SELECT 1 FROM $meta authority WHERE authority.post_id=p.ID
                AND authority.meta_key='_weact_cms_import_source_url' AND OCTET_LENGTH(authority.meta_value)>0)
                AND EXISTS (SELECT 1 FROM $meta editable WHERE editable.post_id=p.ID
                    AND editable.meta_key='_weact_source_url' AND BINARY editable.meta_value IN ($slots)))
        ) ORDER BY p.ID LIMIT 2";
        $ids=$wpdb->get_col($wpdb->prepare($sql,...array_merge($urls,$urls)));
        if(!is_array($ids) || $wpdb->last_error)throw new \RuntimeException('Legacy source lookup failed');
        return array_values(array_unique(array_map('intval',$ids)));
    }

    private static function sourceMatches(int $id,array $identity): bool
    {
        $values=get_post_meta($id,'_weact_cms_import_source_url',false);
        if(!is_array($values))return false;
        $values=array_values(array_filter($values,static fn($value)=>$value!==''));
        if(!$values)$values=get_post_meta($id,'_weact_source_url',false);
        if(!is_array($values) || !$values)return false;
        foreach($values as$value){
            if(!is_string($value))return false;
            $actual=CmsCategory::sourceIdentity($value);
            if(!$actual || $actual['url']!==$identity['url'])return false;
        }
        return true;
    }

    private static function currentTarget(int $id,array $identity): ?string
    {
        clean_post_cache($id);wp_cache_delete($id,'post_meta');
        $post=get_post($id);
        if(!$post instanceof \WP_Post || $post->post_type!=='weact_story' || !Cms::isPublicPost($post)
            || !self::sourceMatches($id,$identity))return null;
        $uuid=get_post_meta($id,'_weact_public_id',true);
        if(!is_string($uuid) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$uuid))return null;
        $url=Cms::link($post);$target=parse_url($url);$home=parse_url(home_url('/'));
        if(!is_array($target) || !is_array($home) || !in_array($target['scheme']??null,['http','https'],true)
            || ($target['scheme']??null)!==($home['scheme']??null) || ($target['host']??null)!==($home['host']??null)
            || ($target['port']??null)!==($home['port']??null) || isset($target['user']) || isset($target['pass'])
            || isset($target['fragment']) || preg_match('/[\x00-\x20\x7f]/',$url))return null;
        return $url;
    }

    public static function target(string $path,string $rawQuery): ?string
    {
        try{
            $identity=self::identity($path,$rawQuery);if(!$identity)return null;
            $ids=self::candidates($identity);if(count($ids)!==1 || $ids[0]<1)return null;
            $target=self::currentTarget($ids[0],$identity);if(!$target)return null;
            // Recheck membership and publication after both native reads, before emitting Location.
            if(self::candidates($identity)!==$ids)return null;
            return self::currentTarget($ids[0],$identity)===$target?$target:null;
        }catch(\Throwable $error){return null;}
    }

    public static function handle(): void
    {
        $path=self::requestPath();if($path===null)return;
        $query=$_SERVER['QUERY_STRING']??'';
        $target=in_array($_SERVER['REQUEST_METHOD']??'',['GET','HEAD'],true) && is_string($query)?self::target($path,$query):null;
        if($target){
            nocache_headers();
            if(wp_safe_redirect($target,301))exit;
        }
        self::missing();
    }
}
