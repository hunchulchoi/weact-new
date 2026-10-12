<?php
declare(strict_types=1);
namespace Weact;

/** Recover committed fixture search effects without changing canonical content. */
final class CmsEffects
{
    public const MARKER = '_weact_next_cms_effect_pending';
    public const HOOK = 'weact_next_cms_reconcile_effect';
    private const UUID = '/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D';

    public static function register(): void
    {
        add_action('init', [self::class, 'reconcile'], 31);
        add_action(self::HOOK, static function ($id, $version): void {
            if (is_int($id) && is_string($version)) self::run($id, $version);
        }, 10, 2);
    }

    /** Exact current marker only. Customer posts and malformed/duplicate metadata fail closed. */
    private static function candidate(int $id, ?string $expected = null): ?array
    {
        if ($id < 1 || !CmsMutation::enabled()) return null;
        global $wpdb;
        $wpdb->last_error = '';
        clean_post_cache($id);
        wp_cache_delete($id, 'post_meta');
        $post = get_post($id);
        if (!$post instanceof \WP_Post || $post->post_type !== 'weact_story'
            || (int)$post->post_author < 1 || $post->post_password !== ''
            || !in_array($post->post_status, ['draft', 'publish', 'private', 'future', 'trash'], true)
            || !in_array(CmsCategory::category($post), ['rescue', 'animal_updates', 'press', 'notice', 'report'], true)) return null;
        $run = get_post_meta($id, '_weact_next_cms_fixture_run', false);
        $public = get_post_meta($id, '_weact_public_id', false);
        $board = get_post_meta($id, '_weact_board_tab', false);
        $marker = get_post_meta($id, self::MARKER, false);
        if (count($run) !== 1 || !is_string($run[0]) || !preg_match(self::UUID, $run[0])
            || count($public) !== 1 || !is_string($public[0]) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $public[0])
            || count($board) !== 1 || !is_string($board[0]) || !isset(CmsCategory::TABS[$board[0]])
            || CmsCategory::category($post) !== $board[0]
            || count($marker) !== 1 || !is_string($marker[0]) || !preg_match('/^sha256:[a-f0-9]{64}$/D', $marker[0])
            || ($expected !== null && $marker[0] !== $expected) || CmsBridge::version($post) !== $marker[0]
            || $wpdb->last_error !== '') return null;
        return [$post, $marker[0]];
    }

    private static function schedule(int $id, string $version, int $delay): bool
    {
        if (!self::candidate($id, $version)) return false;
        $args = [$id, $version];
        if (wp_next_scheduled(self::HOOK, $args) !== false) return true;
        $result = wp_schedule_single_event(time() + $delay, self::HOOK, $args, true);
        return $result !== false && !is_wp_error($result) && wp_next_scheduled(self::HOOK, $args) !== false;
    }

    /** Called only after canonical COMMIT. Scheduling is not a completion acknowledgement. */
    public static function enqueue(int $id): bool
    {
        try {
            $candidate = self::candidate($id);
            return $candidate !== null && self::schedule($id, $candidate[1], 1);
        } catch (\Throwable $error) { return false; }
    }

    private static function verified(\WP_Post $post): bool
    {
        global $wpdb;
        $wpdb->last_error = '';
        $digest = get_post_meta($post->ID, '_weact_search_digest', true);
        $pending = get_post_meta($post->ID, '_weact_search_pending', true);
        if ($wpdb->last_error !== '') return false;
        if (Cms::isPublicPost($post)) {
            return $pending === '' && is_string($digest) && hash_equals(CmsSearch::digest($post), $digest);
        }
        if ($digest !== '' || $pending !== '') return false;
        // Native Relevanssi uses doc for posts and item for other document types.
        $count = $wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$wpdb->prefix}relevanssi WHERE doc=%d OR item=%d", $post->ID, $post->ID
        ));
        return $wpdb->last_error === '' && ($count === '0' || $count === 0);
    }

    public static function run(int $id, string $version): bool
    {
        $complete = false;
        try {
            if (!self::candidate($id, $version)) return false;
            // The native service serializes public indexing and private removal with the same lock.
            if (!CmsSearch::service()->index($id)) return false;
            $fresh = self::candidate($id, $version);
            if (!$fresh || !self::verified($fresh[0]) || !self::candidate($id, $version)) return false;
            global $wpdb;
            $wpdb->last_error = '';
            // This is a coordination acknowledgement, not a canonical WP post write.
            // delete_post_meta(value) first selects IDs, so its later ID DELETE is not a CAS.
            $deleted = $wpdb->query($wpdb->prepare(
                "DELETE FROM {$wpdb->postmeta} WHERE post_id=%d AND BINARY meta_key=%s AND BINARY meta_value=%s",
                $id, self::MARKER, $version
            ));
            wp_cache_delete($id, 'post_meta');
            if ($deleted !== 1 || $wpdb->last_error !== '') return false;
            $complete = true;
            // Only this old version's event is removed; a newer canonical marker/job is untouched.
            wp_clear_scheduled_hook(self::HOOK, [$id, $version]);
            return true;
        } catch (\Throwable $error) { return false; }
        finally {
            if (!$complete) {
                try { self::schedule($id, $version, 30); } catch (\Throwable $ignored) {}
            }
        }
    }

    /** No persistent cursor: bounded pages rotate so later IDs also recover missing events. */
    public static function reconcile(): void
    {
        if (!CmsMutation::enabled()) return;
        try {
            global $wpdb;
            $wpdb->last_error = '';
            $query = ['post_type' => 'weact_story', 'post_status' => ['draft', 'publish', 'private', 'future', 'trash'],
                'fields' => 'ids', 'posts_per_page' => 1, 'orderby' => 'ID', 'order' => 'ASC',
                'cache_results' => false, 'update_post_meta_cache' => false, 'update_post_term_cache' => false,
                'suppress_filters' => true, 'meta_query' => [
                    ['key' => self::MARKER, 'compare' => 'EXISTS'],
                    ['key' => '_weact_next_cms_fixture_run', 'compare' => 'EXISTS']]];
            $count = new \WP_Query($query);
            if ($wpdb->last_error !== '' || $count->found_posts < 1) return;
            $pages = (int)ceil($count->found_posts / 100);
            $query['posts_per_page'] = 100;
            $query['numberposts'] = 100;
            $query['offset'] = ((int)floor(time() / 30) % $pages) * 100;
            $query['no_found_rows'] = true;
            $ids = get_posts($query);
            if ($wpdb->last_error !== '') return;
            foreach (array_slice($ids, 0, 100) as $id) if (is_int($id) || ctype_digit((string)$id)) self::enqueue((int)$id);
        } catch (\Throwable $ignored) { /* Durable markers remain for a later request. */ }
    }
}
