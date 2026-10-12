<?php
declare(strict_types=1);
namespace Weact;

/** Preserve validated plaintext; only reverse the known KSES entity normalization for this owner. */
final class CmsEditorTitle
{
    public static function filter(callable $owns): callable
    {
        return static function(array $data,array $postarr,array $raw,bool $update)use($owns): array{
            if(!$owns($data,$raw,$update) || !is_string($raw['post_title']??null))return$data;
            $title=wp_unslash($raw['post_title']);
            if(!mb_check_encoding($title,'UTF-8') || mb_strlen($title,'UTF-8')>300 || strlen($title)>1200
                || preg_match('/[\x00-\x1f\x7f<>]|\[(?:\/?[a-z][\w-]*)(?:\s|\])/i',$title))return$data;
            $plain=wp_slash($title);$normalized=wp_slash(wp_kses($title,[]));
            if(($data['post_title']??null)===$plain || ($data['post_title']??null)===$normalized)$data['post_title']=$plain;
            return$data;
        };
    }
}
