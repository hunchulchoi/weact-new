<?php
// wp eval-file scripts/migration/update-posts-titles.php. Updates truncated story titles to full titles.
global $wpdb;
if (wp_get_environment_type() !== 'staging' || getenv('WEACT_DATA_SCOPE') !== 'weact-new' || $wpdb->prefix !== 'weactnew_') {
    throw new RuntimeException('Staging environment required');
}

$titlesFile = __DIR__ . '/posts_diff_titles.json';
if (!file_exists($titlesFile)) {
    throw new RuntimeException('Titles file not found');
}
$diffs = json_decode(file_get_contents($titlesFile), true, 512, JSON_THROW_ON_ERROR);

$updated = 0;
foreach ($diffs as $url => $pair) {
    [$oldTitle, $newTitle] = $pair;
    $post = $wpdb->get_row($wpdb->prepare(
        "SELECT p.ID, p.post_title FROM {$wpdb->prefix}posts p JOIN {$wpdb->prefix}postmeta m ON m.post_id = p.ID WHERE p.post_type = 'weact_story' AND m.meta_key = '_weact_source_url' AND m.meta_value = %s",
        $url
    ));
    if (!$post) {
        continue;
    }
    if ($post->post_title !== $newTitle) {
        $wpdb->update(
            $wpdb->prefix . 'posts',
            ['post_title' => $newTitle],
            ['ID' => $post->ID]
        );
        clean_post_cache($post->ID);
        $updated++;
        echo "Updated post {$post->ID}: '{$post->post_title}' -> '{$newTitle}'\n";
    }
}
echo json_encode(['posts_updated' => $updated], JSON_UNESCAPED_UNICODE) . "\n";
