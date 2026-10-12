<?php
// scripts/migration/apply-harvested-details.php
// Import harvested animal details, story full content, and observed schedules into staging DB.

global $wpdb;
if (wp_get_environment_type() !== 'staging' || getenv('WEACT_DATA_SCOPE') !== 'weact-new' || $wpdb->prefix !== 'weactnew_') {
    throw new RuntimeException('Staging environment required (scope: weact-new)');
}

echo "=== 1. Importing Enriched Animal Details into DB ===\n";
$animalsFile = '/workspace/collection/prepared-animals-enriched.json';
if (!file_exists($animalsFile)) {
    throw new RuntimeException("Animals file not found: {$animalsFile}");
}
$animalsData = json_decode(file_get_contents($animalsFile), true, 512, JSON_THROW_ON_ERROR);
$animalRecords = $animalsData['records'] ?? [];

$animalsUpdated = 0;
$animalsSkipped = 0;

foreach ($animalRecords as $rec) {
    $a = $rec['animal'] ?? [];
    $publicId = $a['public_id'] ?? null;
    if (!$publicId) continue;

    $rescueBg = $a['rescue_background'] ?? null;
    $personality = $a['personality_text'] ?? null;
    $careNotes = $a['care_notes'] ?? null;
    $healthText = $a['health_text'] ?? null;

    $fields = [];
    if ($rescueBg !== null) $fields['rescue_background'] = $rescueBg;
    if ($personality !== null) $fields['personality_text'] = $personality;
    if ($careNotes !== null) $fields['care_notes'] = $careNotes;
    if ($healthText !== null) $fields['health_text'] = $healthText;

    if (!empty($fields)) {
        $fields['updated_at'] = current_time('mysql', 1);
        $res = $wpdb->update("{$wpdb->prefix}weact_animals", $fields, ['public_id' => $publicId]);
        if ($res !== false) {
            $animalsUpdated++;
        } else {
            $animalsSkipped++;
        }
    }
}
echo "Animals: updated={$animalsUpdated}, skipped={$animalsSkipped} (total {$animalsUpdated}/" . count($animalRecords) . ")\n\n";

echo "=== 2. Importing Full Story & Press Contents into DB ===\n";
// Index details by source_url
$detailsByUrl = [];

// 2.1 Harvested story details (JSONL)
$harvestedFile = '/workspace/collection/harvested-story-details.jsonl';
if (file_exists($harvestedFile)) {
    $fp = fopen($harvestedFile, 'r');
    if ($fp) {
        while (($line = fgets($fp)) !== false) {
            $line = trim($line);
            if ($line === '') continue;
            $row = json_decode($line, true);
            if (!is_array($row)) continue;
            $u = $row['source_url'] ?? '';
            $t = $row['body_text'] ?? '';
            if ($u && $t) {
                $detailsByUrl[$u] = [
                    'text' => $t,
                    'summary' => $row['summary'] ?? '',
                ];
            }
        }
        fclose($fp);
    }
}

// 2.2 Press details (JSON)
$pressFile = '/workspace/collection/cms-press-details.json';
if (file_exists($pressFile)) {
    $pressData = json_decode(file_get_contents($pressFile), true, 512, JSON_THROW_ON_ERROR);
    foreach ($pressData['records'] ?? [] as $row) {
        $u = $row['source_url'] ?? '';
        $html = $row['body_html'] ?? $row['content'] ?? '';
        if ($u && $html) {
            $detailsByUrl[$u] = [
                'html' => $html,
                'summary' => $row['summary'] ?? '',
            ];
        }
    }
}

// 2.3 Posts detail enrichment (JSON)
$enrichFile = '/workspace/collection/cms-posts-detail-enrichment.json';
if (file_exists($enrichFile)) {
    $enrichData = json_decode(file_get_contents($enrichFile), true, 512, JSON_THROW_ON_ERROR);
    foreach ($enrichData['records'] ?? [] as $row) {
        $u = $row['source_url'] ?? '';
        $html = $row['body_html'] ?? $row['content'] ?? '';
        if ($u && $html) {
            $detailsByUrl[$u] = [
                'html' => $html,
                'summary' => $row['summary'] ?? '',
            ];
        }
    }
}
echo "Loaded detail sources for " . count($detailsByUrl) . " unique URLs.\n";

// Fetch all weact_story posts in DB
$posts = $wpdb->get_results(
    "SELECT p.ID, p.post_content, p.post_excerpt, m.meta_value as source_url
     FROM {$wpdb->prefix}posts p
     JOIN {$wpdb->prefix}postmeta m ON m.post_id = p.ID
     WHERE p.post_type = 'weact_story' AND m.meta_key = '_weact_source_url'",
    ARRAY_A
);

$storiesUpdated = 0;
$storiesUnchanged = 0;

foreach ($posts as $p) {
    $url = $p['source_url'];
    if (!isset($detailsByUrl[$url])) {
        $storiesUnchanged++;
        continue;
    }

    $detail = $detailsByUrl[$url];
    $currentContent = $p['post_content'];

    // Preserve gallery / image block prefix if present
    $galleryPrefix = '';
    if (preg_match('/^(<!-- wp:(?:gallery|image)\b.*?<!-- \/wp:(?:gallery|image) -->\s*)/s', $currentContent, $m)) {
        $galleryPrefix = $m[1] . "\n\n";
    }

    // Build Gutenberg paragraph blocks
    $blocks = '';
    if (!empty($detail['html'])) {
        // Parse <p> tags from html
        preg_match_all('/<p>(.*?)<\/p>/s', $detail['html'], $pMatches);
        if (!empty($pMatches[1])) {
            foreach ($pMatches[1] as $pText) {
                $pClean = trim($pText);
                if ($pClean !== '') {
                    $blocks .= "<!-- wp:paragraph -->\n<p>{$pClean}</p>\n<!-- /wp:paragraph -->\n\n";
                }
            }
        } else {
            $cleanText = trim(strip_tags($detail['html']));
            if ($cleanText !== '') {
                $blocks .= "<!-- wp:paragraph -->\n<p>" . nl2br(esc_html($cleanText)) . "</p>\n<!-- /wp:paragraph -->\n\n";
            }
        }
    } elseif (!empty($detail['text'])) {
        $paragraphs = array_filter(array_map('trim', explode("\n", $detail['text'])));
        foreach ($paragraphs as $para) {
            $blocks .= "<!-- wp:paragraph -->\n<p>" . esc_html($para) . "</p>\n<!-- /wp:paragraph -->\n\n";
        }
    }

    if (empty($blocks)) {
        $storiesUnchanged++;
        continue;
    }

    $finalContent = trim($galleryPrefix . $blocks);
    if ($finalContent === $currentContent) {
        $storiesUnchanged++;
        continue;
    }

    $updateData = ['post_content' => $finalContent];
    if (!empty($detail['summary']) && $p['post_excerpt'] !== $detail['summary']) {
        $updateData['post_excerpt'] = $detail['summary'];
    }

    $wpdb->update($wpdb->prefix . 'posts', $updateData, ['ID' => $p['ID']]);
    clean_post_cache((int)$p['ID']);
    $storiesUpdated++;
}

echo "Stories: updated={$storiesUpdated}, unchanged={$storiesUnchanged} (total DB stories: " . count($posts) . ")\n\n";

echo "=== 3. Registering Observed Schedules as Drafts ===\n";
// Record observed schedules into next CMS schedules option
$schedulesOptionKey = 'weact_next_cms_observed_schedules';
$nowUtc = gmdate('Y-m-d\TH:i:s\Z');
$observedSchedules = [
    [
        'id' => '01927e10-1234-789a-bcde-000000000001',
        'title' => '위액트마켓 (제1회 유기동물 바자회)',
        'description' => "학대받은 동물들의 치료비를 마련하기 위한 제 1회 위액트마켓.\n99개 브랜드 참여, 반려동물 용품, 원데이 클래스 및 체험 부스 운영.",
        'startsAt' => '2026-09-12T02:00:00Z', // 2026-09-12 11:00 KST
        'endsAt' => '2026-09-12T09:00:00Z',   // 2026-09-12 18:00 KST
        'location' => '파크먼트 연희 (서울 서대문구 연희로11가길 42)',
        'detailsUrl' => 'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=62&com_board_id=7',
        'publication' => 'draft',
        'version' => 1,
        'updatedAt' => $nowUtc
    ],
    [
        'id' => '01927e10-1234-789a-bcde-000000000002',
        'title' => '전국동시입양선거 캠페인',
        'description' => "선거 콘셉트의 구조견 입양 캠페인 포스터 및 온라인 홍보 (한국일보 보도자료).",
        'startsAt' => '2022-07-01T00:00:00Z',
        'endsAt' => '2022-07-22T00:00:00Z',
        'location' => '온라인 / 위액트 공식 채널',
        'detailsUrl' => 'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=7&com_board_id=19',
        'publication' => 'draft',
        'version' => 1,
        'updatedAt' => $nowUtc
    ]
];

update_option($schedulesOptionKey, $observedSchedules, false);
echo "Schedules: registered " . count($observedSchedules) . " draft events in option '{$schedulesOptionKey}'\n";

echo "\n=== All Import Operations Completed Successfully! ===\n";
