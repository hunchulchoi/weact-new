<?php
declare(strict_types=1);
namespace Weact;

/** Read-only reuse check for trusted, immutable CMS source image identities. */
final class CmsImportMedia
{
    public static function existing(string $sourceUrl): ?int
    {
        // Two rows suffice to detect ambiguity without scanning the media library.
        $matches=get_posts(['post_type'=>'attachment','post_status'=>'inherit','numberposts'=>2,
            'meta_key'=>'_weact_cms_source_url','meta_value'=>$sourceUrl]);
        if(!$matches)return null;
        if(count($matches)!==1)throw new \RuntimeException('CMS source image unavailable');
        $post=$matches[0];$id=(int)($post->ID??0);
        if($id<1 || ($post->post_type??'')!=='attachment' || ($post->post_status??'')!=='inherit'
            || get_post_meta($id,'_weact_cms_source_url',true)!==$sourceUrl
            || get_post_meta($id,'_weact_cms_media_fenced',true)!==''
            || !(new CmsMedia())->metadata([],$id)){
            // A recorded source with invalid private storage is an integrity
            // failure, never permission to reuse it or silently upload a duplicate.
            throw new \RuntimeException('CMS source image unavailable');
        }
        return $id;
    }
}
