<?php
declare(strict_types=1);
namespace Weact;

/** Fixture-only native attachment upload; owner content and public references stay untouched. */
final class CmsUpload
{
    public const RECEIPTS = '_weact_next_cms_upload_receipts';
    public const PENDING = '_weact_next_cms_pending_media';
    private const CAPACITY = 20;
    private const LIFETIME = 1800;
    private $storageFactory;

    public function __construct(?callable $storageFactory = null)
    {
        $this->storageFactory = $storageFactory ?? static fn() => new Storage();
    }

    private static function exact(array $value, array $keys): bool
    {
        $actual = array_keys($value);
        sort($actual);
        sort($keys);
        return $actual === $keys;
    }

    private static function fresh(int $id): void
    {
        clean_post_cache($id);
        wp_cache_delete($id, 'post_meta');
    }

    private static function gate(string $resource, int $id, int $actor, string $version): \WP_Post|\WP_Error
    {
        $session = CmsBridge::refreshSession();
        if ($session instanceof \WP_Error) {
            return $session;
        }
        self::fresh($id);
        $post = CmsBridge::postFor($resource, $id, 'edit');
        if ($post instanceof \WP_Error) {
            return $post;
        }
        if (get_current_user_id() !== $actor || !CmsMutation::editable($post)) {
            return CmsMutation::error('FORBIDDEN', 403);
        }
        if (!hash_equals(CmsBridge::version($post), $version)) {
            return CmsMutation::error('CONFLICT', 409);
        }
        return $post;
    }

    /** Pending bytes remain visible only to the current fixture owner with a live edit grant. */
    public static function mayReadPending(\WP_Post $post, int $attachment, string $resource): bool
    {
        try {
            if (!CmsMutation::enabled() || !CmsMutation::editable($post) || $attachment < 1) {
                return false;
            }
            self::fresh($post->ID);
            $owner = CmsBridge::postFor($resource, $post->ID, 'edit');
            if (!$owner instanceof \WP_Post || !CmsMutation::editable($owner)) {
                return false;
            }
            $actor = get_current_user_id();
            self::fresh($attachment);
            $asset = get_post($attachment);
            $pending = get_post_meta($attachment, self::PENDING, true);
            if (!$asset instanceof \WP_Post || $asset->post_type !== 'attachment' || $asset->post_status !== 'inherit'
                || (int) $asset->post_parent !== $owner->ID || (int) $asset->post_author !== $actor
                || get_post_meta($attachment, '_weact_cms_media_fenced', true) !== ''
                || !is_array($pending) || !self::exact($pending, ['version', 'owner', 'resource', 'actor', 'fixtureRun', 'expiresAt', 'mutationId', 'requestHash', 'state'])) {
                return false;
            }
            $now = time() * 1000;
            if (($pending['version'] ?? null) !== 1 || ($pending['owner'] ?? null) !== $owner->ID
                || ($pending['actor'] ?? null) !== $actor || ($pending['resource'] ?? null) !== $resource
                || ($pending['state'] ?? null) !== 'pending' || !is_int($pending['expiresAt'] ?? null)
                || $pending['expiresAt'] <= $now || $pending['expiresAt'] > $now + self::LIFETIME * 1000
                || !is_string($pending['fixtureRun'] ?? null)
                || $pending['fixtureRun'] !== get_post_meta($owner->ID, '_weact_next_cms_fixture_run', true)
                || !is_string($pending['mutationId'] ?? null)
                || !preg_match('/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/D', $pending['mutationId'])
                || !is_string($pending['requestHash'] ?? null) || !preg_match('/^[0-9a-f]{64}$/D', $pending['requestHash'])) {
                return false;
            }
            $receipts = get_post_meta($owner->ID, self::RECEIPTS, true);
            $receipt = is_array($receipts) ? ($receipts[$pending['mutationId']] ?? null) : null;
            return is_array($receipt) && self::exact($receipt, ['actor', 'requestHash', 'attachment', 'version'])
                && ($receipt['actor'] ?? null) === $actor && ($receipt['attachment'] ?? null) === $attachment
                && ($receipt['requestHash'] ?? null) === $pending['requestHash']
                && ($receipt['version'] ?? null) === CmsBridge::version($owner);
        } catch (\Throwable $e) {
            return false;
        }
    }

    private static function meta(int $id, string $key, array $value): void
    {
        global $wpdb;
        $wpdb->last_error = '';
        update_post_meta($id, $key, wp_slash($value));
        if ($wpdb->last_error !== '' || get_post_meta($id, $key, true) !== $value) {
            throw new \RuntimeException('Upload metadata write failed');
        }
    }

    private static function response(CmsMedia $media, \WP_Post $owner, string $resource, int $attachment, string $mutationId): array
    {
        if (!self::mayReadPending($owner, $attachment, $resource)) {
            throw new \RuntimeException('Pending attachment unavailable');
        }
        $asset = $media->bridgeAsset($owner, $resource, $attachment);
        $pending = get_post_meta($attachment, self::PENDING, true);
        if (!is_array($asset)) {
            throw new \RuntimeException('Attachment identity unavailable');
        }
        return ['resource' => $resource, 'id' => 'wp:'.$owner->ID, 'mutationId' => $mutationId,
            'expiresAt' => $pending['expiresAt'], 'pending' => true, 'asset' => $asset];
    }

    public function create(array $query, string $mime, string $bytes): array|\WP_Error
    {
        if (!CmsMutation::enabled()) {
            return CmsMutation::error('WRITE_DISABLED', 503);
        }
        $input = CmsUploadInput::validate($query, $mime, $bytes);
        if ($input instanceof \WP_Error) {
            return $input;
        }
        $id = (int) $input['id'];
        $post = CmsBridge::postFor($input['resource'], $id, 'edit');
        if ($post instanceof \WP_Error) {
            return $post;
        }
        if (!CmsMutation::editable($post)) {
            return CmsMutation::error('FORBIDDEN', 403);
        }
        $actor = get_current_user_id();
        $requestHash = hash('sha256', serialize($input));
        // A previously used UUID cannot be repurposed, even for bytes that would fail decoding.
        // This read only rejects conflicts; the locked receipt check remains authoritative.
        $preflight = get_post_meta($id, self::RECEIPTS, true);
        if (is_array($preflight) && isset($preflight[$input['mutationId']])) {
            $receipt = $preflight[$input['mutationId']];
            if (!is_array($receipt) || ($receipt['actor'] ?? null) !== $actor
                || ($receipt['requestHash'] ?? null) !== $requestHash || ($receipt['version'] ?? null) !== $input['version']) {
                return CmsMutation::error('CONFLICT', 409);
            }
        }
        try {
            // Decode once, after authorization but before taking the owner row lock.
            $variants = ImageProcessor::process($bytes, $mime);
        } catch (\Throwable $e) {
            return CmsMutation::error('UNSUPPORTED_CONTENT', 422);
        }

        global $wpdb;
        $transaction = false;
        $committed = false;
        $commitAttempted = false;
        $driver = null;
        $reportMode = null;
        $connectionGuard = null;
        $store = null;
        $planned = [];
        $writesAttempted = false;
        $createdId = 0;
        try {
            // A reconnect/replayed query cannot preserve the transaction's FOR UPDATE lock.
            if (class_exists('wpdb') && $wpdb instanceof \wpdb) {
                $handle = $wpdb->dbh;
                if (!$handle instanceof \mysqli) {
                    throw new \RuntimeException('Live connection required');
                }
                $connectionId = mysqli_thread_id($handle);
                $driver = new \mysqli_driver();
                $reportMode = $driver->report_mode;
                mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
                $connectionGuard = static function ($sql) use ($wpdb, $handle, $connectionId) {
                    if ($wpdb->dbh !== $handle || mysqli_thread_id($handle) !== $connectionId) {
                        throw new \RuntimeException('Transaction connection changed');
                    }
                    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
                    return $sql;
                };
                add_filter('query', $connectionGuard, PHP_INT_MAX);
            }
            foreach ([$wpdb->posts, $wpdb->postmeta, $wpdb->options] as $table) {
                if ($wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s', $table)) !== 'InnoDB') {
                    throw new \RuntimeException('Transactional storage required');
                }
            }
            // Repeatable-read snapshots would hide policy/token revocation committed by another connection.
            // Apply only to the next transaction; owner FOR UPDATE still serializes uploads and saves.
            if ($wpdb->query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED') === false) {
                throw new \RuntimeException('Fresh authorization reads required');
            }
            if ($wpdb->query('START TRANSACTION') === false) {
                throw new \RuntimeException('Transaction failed');
            }
            $transaction = true;
            if ((int) $wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE ID=%d FOR UPDATE", $id)) !== $id) {
                throw new \RuntimeException('Owner lock unavailable');
            }
            $post = self::gate($input['resource'], $id, $actor, $input['version']);
            if ($post instanceof \WP_Error) {
                return $post;
            }
            $receipts = get_post_meta($id, self::RECEIPTS, true);
            if ($receipts === '') {
                $receipts = [];
            }
            if (!is_array($receipts) || count($receipts) > self::CAPACITY) {
                throw new \RuntimeException('Receipt metadata unavailable');
            }
            $media = new CmsMedia();
            if (isset($receipts[$input['mutationId']])) {
                $receipt = $receipts[$input['mutationId']];
                if (!is_array($receipt) || !self::exact($receipt, ['actor', 'requestHash', 'attachment', 'version'])
                    || ($receipt['actor'] ?? null) !== $actor || ($receipt['requestHash'] ?? null) !== $requestHash
                    || ($receipt['version'] ?? null) !== $input['version'] || !is_int($receipt['attachment'] ?? null)
                    || !self::mayReadPending($post, $receipt['attachment'], $input['resource'])) {
                    return CmsMutation::error('CONFLICT', 409);
                }
                $response = self::response($media, $post, $input['resource'], $receipt['attachment'], $input['mutationId']);
                $gate = self::gate($input['resource'], $id, $actor, $input['version']);
                if ($gate instanceof \WP_Error) {
                    return $gate;
                }
                if ($wpdb->query('ROLLBACK') === false) {
                    throw new \RuntimeException('Read rollback failed');
                }
                $transaction = false;
                return $response;
            }
            if (count($receipts) >= self::CAPACITY) {
                return CmsMutation::error('INVALID_REQUEST', 400);
            }

            $uuid = wp_generate_uuid4();
            if (!is_string($uuid) || !preg_match('/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/D', $uuid)) {
                throw new \RuntimeException('Attachment UUID unavailable');
            }
            $store = ($this->storageFactory)();
            foreach (['originals' => "cms/originals/$uuid/", 'derivatives' => "cms/derivatives/$uuid/"] as $kind => $prefix) {
                $inventory = $store->inventory($kind, $prefix, 1);
                if (!is_array($inventory) || !self::exact($inventory, ['items', 'truncated', 'next_token'])
                    || $inventory['items'] !== [] || $inventory['truncated'] !== false || $inventory['next_token'] !== null) {
                    throw new \RuntimeException('Attachment UUID already occupied');
                }
            }
            $post = self::gate($input['resource'], $id, $actor, $input['version']);
            if ($post instanceof \WP_Error) {
                return $post;
            }
            $extension = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$mime];
            $planned[] = ['originals', "cms/originals/$uuid/v1/source.$extension"];
            foreach (['card_320', 'card_640', 'detail_960', 'detail_1600'] as $name) {
                $planned[] = ['derivatives', "cms/derivatives/$uuid/v1/".ImageProcessor::VERSION."/$name.webp"];
            }
            $pending = ['version' => 1, 'owner' => $id, 'resource' => $input['resource'], 'actor' => $actor,
                'fixtureRun' => get_post_meta($id, '_weact_next_cms_fixture_run', true),
                'expiresAt' => (time() + self::LIFETIME) * 1000, 'mutationId' => $input['mutationId'],
                'requestHash' => $requestHash, 'state' => 'pending'];
            $writesAttempted = true;
            $manifest = $media->storePrepared($bytes, $mime, $uuid, $variants, $store);
            $post = self::gate($input['resource'], $id, $actor, $input['version']);
            if ($post instanceof \WP_Error) {
                return $post;
            }
            $attachment = $media->insertBridgeAttachment($post, $input['resource'], $manifest, $pending, $createdId);
            if ($attachment < 1 || $createdId !== $attachment) {
                throw new \RuntimeException('Native attachment unavailable');
            }
            $receipts[$input['mutationId']] = ['actor' => $actor, 'requestHash' => $requestHash,
                'attachment' => $attachment, 'version' => $input['version']];
            self::meta($id, self::RECEIPTS, $receipts);
            $response = self::response($media, $post, $input['resource'], $attachment, $input['mutationId']);
            $post = self::gate($input['resource'], $id, $actor, $input['version']);
            if ($post instanceof \WP_Error) {
                return $post;
            }
            if (!self::mayReadPending($post, $attachment, $input['resource'])) {
                throw new \RuntimeException('Pending attachment revoked');
            }
            $commitAttempted = true;
            if ($wpdb->query('COMMIT') === false) {
                throw new \RuntimeException('Commit acknowledgement unavailable');
            }
            $transaction = false;
            $committed = true;
            self::fresh($id);
            self::fresh($attachment);
            return $response;
        } catch (\Throwable $e) {
            return CmsMutation::error('SOURCE_UNAVAILABLE', 503);
        } finally {
            if ($transaction) {
                try {
                    $wpdb->query('ROLLBACK');
                } catch (\Throwable $ignored) {
                    // Closed transactions are rolled back by the database, never replayed here.
                }
            }
            // Once COMMIT is sent, acknowledgement loss may hide an accepted attachment.
            // Retain private objects then; the same UUID can recover its persisted receipt.
            if (!$committed && !$commitAttempted && $writesAttempted && is_object($store)) {
                foreach ($planned as [$kind, $key]) {
                    try {
                        $store->delete($kind, $key);
                    } catch (\Throwable $ignored) {
                        // Inaccessible private orphan retention is handled by reconciliation.
                    }
                }
            }
            if (!$committed) {
                try {
                    self::fresh($id);
                    if ($createdId > 0) {
                        self::fresh($createdId);
                        wp_cache_delete($createdId, 'posts');
                    }
                    if (function_exists('wp_cache_set_posts_last_changed')) {
                        wp_cache_set_posts_last_changed();
                    }
                    wp_cache_delete('alloptions', 'options');
                    wp_cache_delete('notoptions', 'options');
                } catch (\Throwable $ignored) {
                    // Cache cleanup cannot expose a failed upload response.
                }
            }
            if ($connectionGuard !== null) {
                remove_filter('query', $connectionGuard, PHP_INT_MAX);
            }
            if ($driver !== null) {
                mysqli_report($reportMode);
            }
        }
    }
}
