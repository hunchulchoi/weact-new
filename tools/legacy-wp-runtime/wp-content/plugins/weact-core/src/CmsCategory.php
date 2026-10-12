<?php
declare(strict_types=1);
namespace Weact;

/** Editorial boards retain the source distinction independently of display mode. */
final class CmsCategory
{
    public const TABS=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고'];
    private const SOURCES=['rescue'=>['/base/board/act_read.php',16],'animal_updates'=>['/base/board/thehome_read.php',18],
        'press'=>['/base/board/press_read.php',19],'notice'=>['/base/board/news_read.php',7],'report'=>['/default/board/donateHistory_read.php',8]];
    public static function normalizeTab(string $tab): string
    {
        $tab=[''=>'all','story'=>'rescue','donations'=>'report'][$tab]??$tab;
        if($tab!=='all' && !isset(self::TABS[$tab]))throw new \DomainException('Invalid CMS board category');
        return $tab;
    }
    public static function sourcePatterns(): array
    {
        $out=[];
        foreach(self::SOURCES as$tab=>[$path,$board]){
            $parts=['com_board_basic=read_form','com_board_idx=[1-9][0-9]*','com_board_id='.$board];$orders=[];
            foreach([[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]as$order)$orders[]=implode('&',array_map(static fn($n)=>$parts[$n],$order));
            $out[$tab]='^https://weactkorea[.]org'.str_replace('.','[.]',$path).'[?]('.implode('|',$orders).')$';
        }
        return $out;
    }
    public static function fromSource(string $url): ?string
    {
        foreach(self::sourcePatterns()as$tab=>$pattern)if(preg_match('~'.$pattern.'~D',$url))return$tab;
        return null;
    }
    /** Exact composite identity; idx alone is shared by unrelated boards. */
    public static function sourceIdentity(string $url): ?array
    {
        $tab=self::fromSource($url);
        if($tab===null)return null;
        parse_str((string)parse_url($url,PHP_URL_QUERY),$query);
        $idx=filter_var($query['com_board_idx']??null,FILTER_VALIDATE_INT);
        if($idx===false || $idx<1)return null;
        [$path,$board]=self::SOURCES[$tab];
        return ['board'=>$board,'idx'=>$idx,'url'=>'https://weactkorea.org'.$path.'?com_board_basic=read_form&com_board_idx='.$idx.'&com_board_id='.$board];
    }
    public static function category(\WP_Post $post): string
    {
        $explicit=get_post_meta($post->ID,'_weact_board_tab',true);
        if(is_string($explicit) && isset(self::TABS[$explicit]) && $explicit!=='all')return$explicit;
        $source=get_post_meta($post->ID,'_weact_cms_import_source_url',true)?:get_post_meta($post->ID,'_weact_source_url',true);
        $inferred=is_string($source)?self::fromSource($source):null;
        if($inferred)return$inferred;
        $kind=get_post_meta($post->ID,'_weact_content_kind',true);
        return in_array($kind,['notice','report'],true)?$kind:'rescue';
    }
    public static function kind(string $tab): string
    {
        $tab=self::normalizeTab($tab);
        if($tab==='all')throw new \DomainException('All is not a post category');
        return in_array($tab,['notice','report'],true)?$tab:'story';
    }
    /** Membership is selected before LIMIT/OFFSET; native WP still gates publication. */
    public static function matchingIds(string $tab): array
    {
        global $wpdb;$tab=self::normalizeTab($tab);
        if($tab==='all')throw new \DomainException('All does not require a category query');
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$wpdb->prefix))throw new \DomainException('Unsafe CMS prefix');
        $posts=$wpdb->prefix.'posts';$meta=$wpdb->prefix.'postmeta';
        $url="COALESCE(NULLIF(import_source.meta_value,''),source.meta_value,'')";
        $sourceCase="CASE";$params=[];
        foreach(self::sourcePatterns()as$key=>$pattern){$sourceCase.=" WHEN BINARY $url REGEXP %s THEN %s";$params[]=$pattern;$params[]=$key;}
        $sourceCase.=" ELSE CASE WHEN BINARY kind.meta_value IN ('notice','report') THEN kind.meta_value ELSE 'rescue' END END";
        $category="CASE WHEN BINARY board.meta_value IN ('rescue','animal_updates','press','notice','report') THEN board.meta_value ELSE $sourceCase END";
        $sql="SELECT DISTINCT p.ID FROM $posts p LEFT JOIN $meta board ON board.post_id=p.ID AND board.meta_key='_weact_board_tab' LEFT JOIN $meta import_source ON import_source.post_id=p.ID AND import_source.meta_key='_weact_cms_import_source_url' LEFT JOIN $meta source ON source.post_id=p.ID AND source.meta_key='_weact_source_url' LEFT JOIN $meta kind ON kind.post_id=p.ID AND kind.meta_key='_weact_content_kind' WHERE p.post_type='weact_story' AND $category=%s";
        $params[]=$tab;$ids=$wpdb->get_col($wpdb->prepare($sql,...$params));
        if(!is_array($ids) || $wpdb->last_error)throw new \RuntimeException('CMS category query failed');
        return array_values(array_unique(array_map('intval',$ids)));
    }
}
