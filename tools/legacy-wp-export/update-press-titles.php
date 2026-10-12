<?php
// wp eval-file scripts/migration/update-press-titles.php. Updates truncated press titles to full titles.
global $wpdb;
if (wp_get_environment_type() !== 'staging' || getenv('WEACT_DATA_SCOPE') !== 'weact-new' || $wpdb->prefix !== 'weactnew_') {
    throw new RuntimeException('Staging environment required');
}

$titlesFile = __DIR__ . '/press_full_titles.json';
if (!file_exists($titlesFile)) {
    throw new RuntimeException('Titles file not found');
}
$titles = json_decode(file_get_contents($titlesFile), true, 512, JSON_THROW_ON_ERROR);

$updated = 0;
$skipped = 0;

foreach ($titles as $idx => $fullTitle) {
    $idx = (int)$idx;
    $post = $wpdb->get_row($wpdb->prepare(
        "SELECT p.ID, p.post_title FROM {$wpdb->prefix}posts p JOIN {$wpdb->prefix}postmeta m ON m.post_id = p.ID WHERE p.post_type = 'weact_story' AND m.meta_key = '_weact_source_url' AND m.meta_value LIKE %s",
        '%com_board_idx=' . $idx . '&com_board_id=19%'
    ));
    if (!$post) {
        continue;
    }
    if ($post->post_title !== $fullTitle) {
        $wpdb->update(
            $wpdb->prefix . 'posts',
            ['post_title' => $fullTitle],
            ['ID' => $post->ID]
        );
        $attachments = $wpdb->get_results($wpdb->prepare(
            "SELECT ID FROM {$wpdb->prefix}posts WHERE post_type = 'attachment' AND post_parent = %d",
            $post->ID
        ));
        foreach ($attachments as $att) {
            $wpdb->update($wpdb->prefix . 'posts', ['post_title' => $fullTitle . ' 보도 사진'], ['ID' => $att->ID]);
            update_post_meta($att->ID, '_wp_attachment_image_alt', $fullTitle . ' 보도 사진');
            clean_post_cache($att->ID);
        }
        clean_post_cache($post->ID);
        $updated++;
        echo "Updated [idx: {$idx}, ID: {$post->ID}]: '{$post->post_title}' -> '{$fullTitle}'\n";
    } else {
        $skipped++;
    }
}
echo json_encode(['updated' => $updated, 'skipped' => $skipped], JSON_UNESCAPED_UNICODE) . "\n";
