<?php
declare(strict_types=1);
namespace Weact;

/** Pure EditorSaveInput validation. No I/O, auth, or persistence. */
final class CmsMutationInput
{
    private const RESOURCES = [
        'about' => null,
        'volunteer' => null,
        'donate' => null,
        'stories.intro' => null,
        'stories.rescue' => 'rescue',
        'stories.animal_updates' => 'animal_updates',
        'stories.press' => 'press',
        'stories.notice' => 'notice',
        'stories.report' => 'report',
    ];
    private const INTENTS = ['draft', 'save', 'publish', 'unpublish'];
    private const MAX_SAFE_INT = 9007199254740991;
    private const MAX_HTML_BYTES = 2097152;
    private const REQUIRED = ['id', 'resource', 'version', 'title', 'html', 'category', 'intent'];

    public static function validate(array $input): array|\WP_Error
    {
        $keys = array_keys($input);
        sort($keys);
        $allowed = self::REQUIRED;
        if (array_key_exists('mutationId', $input)) {
            $allowed[] = 'mutationId';
        }
        if(array_key_exists('featuredMedia',$input))$allowed[]='featuredMedia';
        sort($allowed);
        if ($keys !== $allowed) {
            return self::invalid();
        }
        foreach (self::REQUIRED as $key) {
            if (!array_key_exists($key, $input)) {
                return self::invalid();
            }
        }

        $id = $input['id'];
        if (!is_string($id) || !preg_match('/^wp:([1-9][0-9]{0,14})$/D', $id, $match)) {
            return self::invalid();
        }
        $sourceId = (int) $match[1];
        if ($sourceId < 1 || $sourceId > self::MAX_SAFE_INT || (string) $sourceId !== $match[1]) {
            return self::invalid();
        }

        $resource = $input['resource'];
        if (!is_string($resource) || !array_key_exists($resource, self::RESOURCES)) {
            return self::invalid();
        }

        $version = $input['version'];
        if (!is_string($version) || !preg_match('/^sha256:[a-f0-9]{64}$/D', $version)) {
            return self::invalid();
        }

        $title = $input['title'];
        if (!is_string($title) || !mb_check_encoding($title, 'UTF-8')) {
            return self::invalid();
        }
        $title = trim($title);
        if ($title === '' || mb_strlen($title, 'UTF-8') > 300 || strlen($title) > 1200) {
            return self::invalid();
        }

        $html = $input['html'];
        if (!is_string($html) || !mb_check_encoding($html, 'UTF-8') || strlen($html) > self::MAX_HTML_BYTES) {
            return self::invalid();
        }

        $category = $input['category'];
        $expected = self::RESOURCES[$resource];
        if ($expected === null) {
            if ($category !== null) {
                return self::invalid();
            }
        } elseif ($category !== $expected) {
            return self::invalid();
        }

        $intent = $input['intent'];
        if (!is_string($intent) || !in_array($intent, self::INTENTS, true)) {
            return self::invalid();
        }

        $out = [
            'id' => $id,
            'resource' => $resource,
            'version' => $version,
            'title' => $title,
            'html' => $html,
            'category' => $category,
            'intent' => $intent,
        ];

        if (array_key_exists('mutationId', $input)) {
            $mutationId = $input['mutationId'];
            if (!is_string($mutationId) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $mutationId)) {
                return self::invalid();
            }
            $out['mutationId'] = $mutationId;
        }

        if(array_key_exists('featuredMedia',$input)){
            $featured=$input['featuredMedia'];
            if($featured!==null){
                if(!is_array($featured) || count($featured)!==7 || array_diff(array_keys($featured),['resource','id','attachment','uuid','version','sha','variant'])
                    || ($featured['resource']??null)!==$resource || ($featured['id']??null)!==$id || ($featured['variant']??null)!=='detail_960'
                    || !is_int($featured['attachment']??null) || $featured['attachment']<1 || $featured['attachment']>self::MAX_SAFE_INT
                    || !is_int($featured['version']??null) || $featured['version']<1 || $featured['version']>self::MAX_SAFE_INT
                    || !is_string($featured['uuid']??null) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$featured['uuid'])
                    || !is_string($featured['sha']??null) || !preg_match('/^[a-f0-9]{64}$/D',$featured['sha']))return self::invalid();
            }
            $out['featuredMedia']=$featured;
        }
        return $out;
    }

    private static function invalid(): \WP_Error
    {
        return new \WP_Error('INVALID_REQUEST', '요청 형식을 확인해 주세요.', ['status' => 400]);
    }
}
