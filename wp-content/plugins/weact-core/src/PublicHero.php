<?php
declare(strict_types=1);
namespace Weact;
/** Hero photos use the current real collection's revocable public derivative gateway. */
final class PublicHero
{
    public static function image($db): ?array
    {
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$db->prefix))return null;
        $p=$db->prefix.'weact_';$public=Policy::publicTabWhere('available');
        $row=$db->get_row("SELECT a.public_id owner,a.version revision,a.name,m.public_id asset,m.asset_version,
            am.alt_text,v.variant,v.width_px,v.height_px,v.sha256
            FROM {$p}animals a JOIN {$p}animal_media am ON am.animal_id=a.id
            JOIN {$p}media_assets m ON m.id=am.asset_id JOIN {$p}media_variants v ON v.asset_id=m.id AND v.version=m.asset_version
            WHERE $public AND m.rights_status='authorized' AND m.processing_status='ready' AND m.deleted_at IS NULL
            AND v.variant='detail_1600' AND EXISTS (SELECT 1 FROM {$p}source_records s WHERE s.animal_id=a.id AND s.source_system='weact_public' AND s.mapping_status='mapped')
            ORDER BY (v.width_px>=v.height_px) DESC,a.name,a.id,am.position LIMIT 1",ARRAY_A);
        if(!$row || $db->last_error)return null;
        foreach(['owner','asset']as$key)if(!is_string($row[$key]??null) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$row[$key]))return null;
        if(!preg_match('/^[0-9a-f]{64}$/D',$row['sha256']??'') || $row['variant']!=='detail_1600' || (int)$row['revision']<1 || (int)$row['asset_version']<1 || (int)$row['width_px']<1 || (int)$row['height_px']<1)return null;
        return ['src'=>rest_url('weact/v1/media/animal/'.$row['owner'].'/'.(int)$row['revision'].'/'.$row['asset'].'/v'.(int)$row['asset_version'].'/'.$row['sha256'].'/detail_1600.webp'),
            'alt'=>$row['alt_text']?:$row['name'],'width'=>(int)$row['width_px'],'height'=>(int)$row['height_px']];
    }
}
