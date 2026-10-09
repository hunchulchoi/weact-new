<?php
declare(strict_types=1);
namespace Weact;

/** Source dates and board sequence replace insertion time in public CMS lists. */
final class CmsOrder
{
    public static function register(): void
    {
        add_filter('posts_clauses',[self::class,'clauses'],100,2);
    }
    public static function clauses(array $clauses,$query): array
    {
        if($query->get('weact_cms_public_order')!=='source-v1' || $query->get('post_type')!=='weact_story')return $clauses;
        global $wpdb;
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$wpdb->prefix))throw new \DomainException('Unsafe CMS prefix');
        $posts=$wpdb->prefix.'posts';$meta=$wpdb->prefix.'postmeta';$alias='weact_cms_source_sort';
        // One aggregate row per post prevents joins from duplicating pagination rows.
        $clauses['join'].=" LEFT JOIN (SELECT post_id,MAX(CASE WHEN meta_key='_weact_cms_import_source_url' THEN meta_value END) import_url,MAX(CASE WHEN meta_key='_weact_source_url' THEN meta_value END) source_url,MAX(CASE WHEN meta_key='_weact_cms_imported' THEN meta_value END) imported,MAX(CASE WHEN meta_key='_weact_source_published_at' THEN meta_value END) source_date FROM $meta WHERE meta_key IN ('_weact_cms_import_source_url','_weact_source_url','_weact_cms_imported','_weact_source_published_at') GROUP BY post_id) $alias ON $alias.post_id=$posts.ID";
        $source="CASE WHEN $alias.import_url IS NULL OR OCTET_LENGTH($alias.import_url)=0 THEN COALESCE($alias.source_url,'') ELSE $alias.import_url END";
        $matches=[];
        foreach(CmsCategory::sourcePatterns() as$pattern)$matches[]=$wpdb->prepare("BINARY ($source) REGEXP %s",$pattern);
        $index="CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(CONCAT(($source),'&'),'com_board_idx=',-1),'&',1) AS UNSIGNED)";
        $board="CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(CONCAT(($source),'&'),'com_board_id=',-1),'&',1) AS UNSIGNED)";
        $valid='(('.implode(' OR ',$matches).") AND $index BETWEEN 1 AND ".PHP_INT_MAX.')';
        $sourceDate="$alias.source_date";
        $verified="CASE WHEN BINARY $sourceDate REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$' AND STR_TO_DATE($sourceDate,'%Y-%m-%d %H:%i:%s') IS NOT NULL AND $sourceDate>'1000-01-01 00:00:00' AND $sourceDate<=UTC_TIMESTAMP() THEN CAST($sourceDate AS DATETIME) ELSE NULL END";
        $date="CASE WHEN COALESCE($alias.imported,'')<>'' AND BINARY $alias.imported<>'0' THEN ($verified) ELSE $posts.post_date_gmt END";
        // Unknown source dates are last. Their board/idx order never uses import time.
        $clauses['orderby']="($date IS NULL) ASC,$date DESC,CASE WHEN $valid THEN $board ELSE 0 END DESC,CASE WHEN $valid THEN $index ELSE 0 END DESC,$posts.ID DESC";
        return $clauses;
    }
}
