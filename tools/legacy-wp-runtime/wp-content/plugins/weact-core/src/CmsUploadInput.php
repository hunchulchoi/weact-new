<?php
declare(strict_types=1);
namespace Weact;

/** Pure upload identity and byte-envelope validation. No decoding, I/O, or persistence. */
final class CmsUploadInput
{
    private const REQUIRED = ['resource', 'id', 'version', 'mutationId'];
    private const RESOURCES = [
        'about',
        'volunteer',
        'donate',
        'stories.intro',
        'stories.rescue',
        'stories.animal_updates',
        'stories.press',
        'stories.notice',
        'stories.report',
    ];
    private const MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
    private const MAX_SAFE_ID = '9007199254740991';
    private const MAX_BYTES = 20971520;

    public static function validate(array $query, string $mime, string $bytes): array|\WP_Error
    {
        $keys = array_keys($query);
        sort($keys);
        $required = self::REQUIRED;
        sort($required);
        if ($keys !== $required) {
            return self::invalid();
        }
        foreach (self::REQUIRED as $key) {
            if (!is_string($query[$key])) {
                return self::invalid();
            }
        }

        $id = $query['id'];
        if (!preg_match('/^[1-9][0-9]{0,15}$/D', $id)
            || (strlen($id) === 16 && strcmp($id, self::MAX_SAFE_ID) > 0)) {
            return self::invalid();
        }
        if (!in_array($query['resource'], self::RESOURCES, true)
            || !preg_match('/^sha256:[a-f0-9]{64}$/D', $query['version'])
            || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $query['mutationId'])) {
            return self::invalid();
        }

        $length = strlen($bytes);
        if ($length < 12 || $length > self::MAX_BYTES) {
            return self::invalid();
        }
        if (!in_array($mime, self::MIME_TYPES, true)) {
            return new \WP_Error('UNSUPPORTED_CONTENT', '지원하는 사진 형식을 확인해 주세요.', ['status' => 422]);
        }

        return [
            'resource' => $query['resource'],
            'id' => $id,
            'version' => $query['version'],
            'mutationId' => $query['mutationId'],
            'mime' => $mime,
            'sha' => hash('sha256', $bytes),
        ];
    }

    private static function invalid(): \WP_Error
    {
        return new \WP_Error('INVALID_REQUEST', '요청 형식을 확인해 주세요.', ['status' => 400]);
    }
}
