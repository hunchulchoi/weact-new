<?php
// WK158999-11/12 public contents contract — wp eval-file inside wpcli.
// Explicit stage scope; only this run's synthetic rows (slug prefix pct-<key>-*).
// WEACT_TEST_MODE: full (default) | setup | hide | cleanup.
global $wpdb;
$run = getenv('WEACT_TEST_RUN_ID');
if (wp_get_environment_type() !== 'staging'
    || getenv('WEACT_STAGE_TEST_ALLOW') !== '1'
    || $wpdb->prefix !== 'weactnew_'
    || !preg_match('/^[0-9a-f-]{36}$/D', $run ?: '')) {
    throw new RuntimeException('Explicit WEACT stage scope required');
}
$mode = getenv('WEACT_TEST_MODE') ?: 'full';
$prefix = $wpdb->prefix . 'weact_';
$key = substr(str_replace('-', '', $run), 0, 12);
$tag = 'pct-' . $key;
global $assertions;
$assertions = 0;
function weact_assert($actual, $expected, $message) {
    global $assertions;
    $assertions++;
    if ($actual !== $expected) {
        throw new RuntimeException($message . ': ' . json_encode([$actual, $expected], JSON_UNESCAPED_UNICODE));
    }
}

function contents_cleanup($wpdb, $prefix, $tag, $animalUuid) {
    $animal = null;
    if ($animalUuid) {
        if (!preg_match('/^[0-9a-f-]{36}$/D', $animalUuid)) throw new RuntimeException('Invalid cleanup identity');
        $animal = $wpdb->get_row($wpdb->prepare(
            "SELECT id,slug,name FROM {$prefix}animals WHERE public_id=%s", $animalUuid), ARRAY_A);
        if ($wpdb->last_error) throw new RuntimeException('Cleanup query failed');
        if ($animal && ($animal['slug'] !== 'animal-' . $tag || $animal['name'] !== '합성 소식-' . substr($tag, 4))) {
            throw new RuntimeException('Cleanup target is not owned by this run');
        }
    }
    $ids = $wpdb->get_col($wpdb->prepare(
        "SELECT id FROM {$prefix}contents WHERE slug LIKE %s AND author_ref=%s",
        $wpdb->esc_like($tag) . '-%', 'test:' . $tag));
    if ($wpdb->last_error) throw new RuntimeException('Cleanup query failed');
    foreach ($ids as $cid) {
        foreach (['animal_content','content_media','external_links'] as $table) {
            if ($wpdb->delete($prefix . $table, ['content_id' => $cid]) === false) throw new RuntimeException('Cleanup operation failed');
        }
        if ($wpdb->delete($prefix . 'contents', ['id' => $cid, 'author_ref' => 'test:' . $tag]) === false) throw new RuntimeException('Cleanup operation failed');
    }
    if ($animal) {
        foreach (['animal_content','animal_media','animal_state_events','external_links'] as $table) {
            if ($wpdb->delete($prefix . $table, ['animal_id' => $animal['id']]) === false) throw new RuntimeException('Cleanup operation failed');
        }
        if ($wpdb->delete($prefix . 'animals', ['id' => $animal['id'], 'slug' => 'animal-' . $tag]) === false) throw new RuntimeException('Cleanup operation failed');
    }
}

if ($mode === 'cleanup') {
    $uuid = getenv('WEACT_TEST_UUID') ?: null;
    contents_cleanup($wpdb, $prefix, $tag, $uuid);
    $left = (int) $wpdb->get_var($wpdb->prepare(
        "SELECT COUNT(*) FROM {$prefix}contents WHERE slug LIKE %s",
        $wpdb->esc_like($tag) . '-%'));
    if ($left !== 0) {
        throw new RuntimeException('cleanup left contents rows: ' . $left);
    }
    if ($uuid && $wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$prefix}animals WHERE public_id=%s",
            $uuid)) > 0) {
        throw new RuntimeException('cleanup left animal row');
    }
    echo "public-contents cleanup done\n";
    return;
}

if ($mode === 'hide') {
    $uuid = getenv('WEACT_TEST_UUID');
    if (!preg_match('/^[0-9a-f-]{36}$/D', $uuid ?: '')) {
        throw new RuntimeException('WEACT_TEST_UUID required for hide');
    }
    $slug = $wpdb->get_var($wpdb->prepare(
        "SELECT slug FROM {$prefix}contents WHERE public_id=%s", $uuid));
    if (!$slug || !str_starts_with($slug, $tag . '-')) {
        throw new RuntimeException('hide target is not owned by this run');
    }
    $updated = $wpdb->update($prefix . 'contents',
        ['publication_status' => 'hidden'], ['public_id' => $uuid]);
    if ($updated === false || $updated === 0) {
        throw new RuntimeException('hide update failed');
    }
    echo "hidden\n";
    return;
}

function insert_content($wpdb, $prefix, $tag, $suffix, $fields) {
    $wpdb->insert($prefix . 'contents', array_replace([
        'public_id' => wp_generate_uuid4(),
        'kind' => 'story',
        'slug' => $tag . '-' . $suffix,
        'title' => '합성 소식 ' . $tag . '-' . $suffix,
        'summary' => '합성 요약 ' . $tag . '-' . $suffix,
        'body_html' => '<p>본문 ' . $suffix . '</p>',
        'publication_status' => 'published',
        'author_ref' => 'test:' . $tag,
    ], $fields));
    $id = $wpdb->insert_id;
    weact_assert($id > 0, true, 'content insert failed: ' . $suffix);
    return [$id, $wpdb->get_var($wpdb->prepare(
        "SELECT public_id FROM {$prefix}contents WHERE id=%d", $id))];
}

if (!class_exists('Weact\Repository')) {
    throw new RuntimeException('Repository not implemented');
}

// Fixture: published animal + related story + assorted contents.
$repo = new \Weact\Repository($wpdb);
$animalUuid = wp_generate_uuid4();
$animal = null;
$setupDone = false;
try {
    $animal = $repo->save([
        'name' => '합성 소식-' . $key, 'species_code' => 'dog',
        'public_id' => $animalUuid, 'slug' => 'animal-' . $tag,
    ], 'operator', 'test:' . $tag, null);

    [$cOld, $uOld] = insert_content($wpdb, $prefix, $tag, 'old', [
        'source_published_at' => '2024-01-01 00:00:00']);
    [$cMid, $uMid] = insert_content($wpdb, $prefix, $tag, 'mid', [
        'kind' => 'notice', 'source_published_at' => '2024-06-01 00:00:00']);
    [$cNew, $uNew] = insert_content($wpdb, $prefix, $tag, 'new', [
        'source_published_at' => '2025-01-01 00:00:00',
        'body_html' => '<p>본문</p><script>alert(1)</script><style>x{}</style>']);
    [$cRep, $uRep] = insert_content($wpdb, $prefix, $tag, 'rep', [
        'kind' => 'report', 'source_published_at' => '2024-09-01 00:00:00']);
    [$cHtml, $uHtml] = insert_content($wpdb, $prefix, $tag, 'html', [
        'title' => '합성 <em>제목</em> ' . $tag,
        'summary' => '요약 <b>태그</b>',
        'source_published_at' => '2024-03-01 00:00:00']);
    insert_content($wpdb, $prefix, $tag, 'page', ['kind' => 'page',
        'source_published_at' => '2025-02-01 00:00:00']);
    insert_content($wpdb, $prefix, $tag, 'faq', ['kind' => 'faq',
        'source_published_at' => '2025-03-01 00:00:00']);
    [$cDraft, $uDraft] = insert_content($wpdb, $prefix, $tag, 'draft', [
        'publication_status' => 'draft']);
    insert_content($wpdb, $prefix, $tag, 'gone', [
        'deleted_at' => current_time('mysql', true)]);
    insert_content($wpdb, $prefix, $tag, 'future', [
        'source_published_at' => '2999-01-01 00:00:00']);
    [$cHide, $uHide] = insert_content($wpdb, $prefix, $tag, 'hide', [
        'source_published_at' => '2024-04-01 00:00:00']);
    $wpdb->insert($prefix . 'animal_content', [
        'animal_id' => $animal['id'], 'content_id' => $cNew,
        'relation' => 'update']);

    if ($mode === 'setup') {
        $current = $repo->get($animalUuid);
        $repo->save(array_replace($current, ['publication_status' => 'published',
            'application_status' => 'open']), 'operator', 'test:' . $tag,
            $current['version'], 'setup for browser checks');
        echo 'WEACT_TEST_ANIMAL=' . $animalUuid . "\n";
        echo 'WEACT_TEST_CONTENT=' . $uNew . "\n";
        echo 'WEACT_TEST_DRAFT=' . $uDraft . "\n";
        echo 'WEACT_TEST_HIDE=' . $uHide . "\n";
        echo 'WEACT_TEST_HTML=' . $uHtml . "\n";
        $setupDone = true;
        return;
    }

    // ---- full mode assertions -------------------------------------------
    weact_assert(class_exists('Weact\Contents'), true,
        'Weact\\Contents class exists');
    $contents = new \Weact\Contents($wpdb);

    // publicList: kinds filtered, newest first, limit cap, projection keys.
    $list = $contents->publicList(3);
    weact_assert(count($list['items']), 3, 'publicList honors limit=3');
    $titles = array_column($list['items'], 'title');
    foreach (['page','faq','draft','gone','future'] as $bad) {
        weact_assert(count(array_filter($titles,
            fn($t) => str_contains($t, $tag . '-' . $bad))), 0,
            'excluded content leaked: ' . $bad);
    }
    $mine = array_values(array_filter($list['items'],
        fn($i) => str_contains($i['title'] ?? '', $tag)));
    if ($mine) {
        $stamps = array_column($mine, 'published_at');
        $expected = $stamps;
        rsort($expected);
        weact_assert($stamps, $expected,
            'items ordered by published date desc');
    }
    foreach ($list['items'] as $item) {
        weact_assert(count(array_diff_key($item, array_flip(
            ['public_id', 'kind', 'title', 'summary', 'body_text',
             'published_at','source_reference']))), 0,
            'projection leaks internal keys');
        if(isset($item['source_reference'])){
            $ref=$item['source_reference'];
            weact_assert(count(array_diff_key($ref,array_flip(['url','observed_at']))),0,'Source reference exposes only public URL/time');
            weact_assert(Weact\Contents::sourceReference($ref['url']??null,$ref['observed_at']??null),$ref,'Source reference must be trusted official URL');
        }
        weact_assert(strpos($item['body_text'] ?? '', '<'), false,
            'body_text contains markup');
    }
    foreach ([0, 7] as $bad) {
        $threw = false;
        try {
            $contents->publicList($bad);
        } catch (\Throwable $expected) {
            $threw = true;
        }
        weact_assert($threw, true, 'publicList rejects limit ' . $bad);
    }

    // publicGet: published returns projection; draft/unknown null.
    $got = $contents->publicGet($uNew);
    weact_assert($got['public_id'] ?? null, $uNew, 'publicGet published');
    weact_assert($contents->publicGet($uDraft), null, 'publicGet draft null');
    weact_assert($contents->publicGet(wp_generate_uuid4()), null,
        'publicGet unknown null');

    // related(): [] while the animal is not public; after publish the
    // linked story appears with its relation.
    weact_assert($contents->related($animal), [],
        'related of non-public animal is empty');
    $current = $repo->get($animalUuid);
    $animal = $repo->save(array_replace($current,
        ['publication_status' => 'published',
         'application_status' => 'open']), 'operator', 'test:' . $tag,
        $current['version'], 'publish for related check');
    $related = $contents->related($animal);
    $relIds = array_column($related, 'public_id');
    weact_assert(in_array($uNew, $relIds), true, 'related includes linked story');
    weact_assert(in_array($uOld, $relIds), false,
        'unlinked story not in related');
    weact_assert(count($related) <= 6, true, 'related capped at 6');
    weact_assert($related[0]['relation'] ?? null, 'update',
        'related carries relation');
    // A stale public projection cannot expose links once the DB record is hidden.
    $stale = $animal;
    $hidden = $repo->save(array_replace($animal, ['publication_status'=>'hidden']),
        'operator', 'test:' . $tag, $animal['version'], 'hide stale related check');
    weact_assert($contents->related($stale), [], 'Stale public animal links blocked by current DB state');
    $animal = $repo->save(array_replace($hidden, ['publication_status'=>'published']),
        'operator', 'test:' . $tag, $hidden['version'], 'restore related fixture');

    // Stale published array + hidden DB row: related() re-checks live state.
    $wpdb->update($prefix . 'animals',
        ['publication_status' => 'hidden'], ['id' => $animal['id']]);
    weact_assert($contents->related($animal), [],
        'related must re-check current DB state (stale array -> hidden)');
    $wpdb->update($prefix . 'animals',
        ['publication_status' => 'published'], ['id' => $animal['id']]);
    $animal = $repo->get($animalUuid);

    $draftAnimal = $repo->save(['name' => '합성 비공개-' . $key,
        'species_code' => 'cat', 'public_id' => wp_generate_uuid4(),
        'slug' => 'hidden-animal-' . $tag], 'operator', 'test:' . $tag, null);
    weact_assert($contents->related($draftAnimal), [],
        'related of draft animal is empty');
    $wpdb->delete($prefix . 'animals', ['id' => $draftAnimal['id']]);

    // REST: /contents list + detail + status filtering.
    wp_set_current_user(0);
    $request = new WP_REST_Request('GET', '/weact/v1/contents');
    $request->set_param('limit', 3);
    $resp = rest_do_request($request);
    weact_assert($resp->get_status(), 200, 'GET /contents 200');
    weact_assert(count($resp->get_data()['items'] ?? []), 3,
        'REST list limit=3');
    $request = new WP_REST_Request('GET', '/weact/v1/contents/' . $uNew);
    weact_assert(rest_do_request($request)->get_status(), 200,
        'REST content detail 200');
    $request = new WP_REST_Request('GET', '/weact/v1/contents/' . $uDraft);
    weact_assert(rest_do_request($request)->get_status(), 404,
        'REST draft detail 404');
    $request = new WP_REST_Request('GET', '/weact/v1/contents');
    $request->set_param('limit', 99);
    weact_assert(rest_do_request($request)->get_status(), 422,
        'REST rejects out-of-range limit with 422');

    // hidden transition: immediately absent + no-store.
    $wpdb->update($prefix . 'contents', ['publication_status' => 'hidden'],
        ['public_id' => $uHide]);
    weact_assert($contents->publicGet($uHide), null,
        'hidden publicGet null immediately');
    $request = new WP_REST_Request('GET', '/weact/v1/contents/' . $uHide);
    $resp = rest_do_request($request);
    weact_assert($resp->get_status(), 404, 'REST hidden detail 404');
    // no-store is asserted at HTTP layer in test_public_contents.py;
    // rest_do_request does not carry plugin headers on error responses.
} finally {
    if (!($mode === 'setup' && $setupDone)) {
        contents_cleanup($wpdb, $prefix, $tag, $animalUuid);
    }
    wp_set_current_user(0);
}
echo "$assertions public contents assertions passed\n";
