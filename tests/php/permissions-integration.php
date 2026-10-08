<?php
/**
 * WK158999-17 permissions matrix on stage namespace only.
 * wp eval-file wrapper: no declare(strict_types=1).
 * Creates synthetic UUID animals + role users; cleans only those in finally.
 * Never prints secrets.
 */
global $wpdb;
if (
    wp_get_environment_type() !== 'staging'
    || getenv('WEACT_STAGE_TEST_ALLOW') !== '1'
    || $wpdb->prefix !== 'weactnew_'
) {
    throw new RuntimeException('Permissions suite requires staging + WEACT_STAGE_TEST_ALLOW=1 + weactnew_');
}
if (!class_exists('Weact\\Repository') || !class_exists('Weact\\Policy')) {
    throw new RuntimeException('Weact domain not loaded');
}

$GLOBALS['weact_perm_assertions'] = 0;
function perm_assert($actual, $expected, $message)
{
    $GLOBALS['weact_perm_assertions']++;
    if ($actual !== $expected) {
        throw new RuntimeException($message . ': ' . json_encode([$actual, $expected], JSON_UNESCAPED_UNICODE));
    }
}
function perm_status(WP_REST_Request $request)
{
    return (int)rest_do_request($request)->get_status();
}
function perm_data(WP_REST_Request $request)
{
    $response = rest_do_request($request);
    return [$response->get_status(), $response->get_data()];
}
function perm_json_post($route, array $body)
{
    $request = new WP_REST_Request('POST', $route);
    $request->set_header('Content-Type', 'application/json');
    $request->set_body(wp_json_encode($body));
    return $request;
}
function perm_list_has($items, $uuid)
{
    if (!is_array($items)) {
        return false;
    }
    foreach ($items as $item) {
        if (($item['public_id'] ?? null) === $uuid) {
            return true;
        }
    }
    return false;
}
function perm_body_has_original($payload)
{
    $json = wp_json_encode($payload);
    if (!is_string($json)) {
        return false;
    }
    return str_contains($json, 'original_key')
        || str_contains($json, '/originals/')
        || str_contains($json, 'originals/');
}

$run = substr(str_replace('-', '', wp_generate_uuid4()), 0, 12);
$tag = 'perm-' . $run;
$repo = new \Weact\Repository($wpdb);
$users = [];
$animals = []; // name => ['uuid'=>,'id'=>]
$asset = null;
$actorBase = 'perm-test:' . $run;

require_once ABSPATH . 'wp-admin/includes/user.php';

try {
    // --- users (own logins only) ---
    $mkUser = static function ($suffix, $role) use ($tag, &$users) {
        $login = $tag . '-' . $suffix;
        $id = wp_insert_user([
            'user_login' => $login,
            'user_pass' => wp_generate_password(32, true, true),
            'user_email' => $login . '@example.invalid',
            'role' => $role,
        ]);
        if (is_wp_error($id)) {
            throw new RuntimeException('user create failed: ' . $suffix);
        }
        $users[$suffix] = (int)$id;
        return (int)$id;
    };
    $mkUser('subscriber', 'subscriber');
    $mkUser('operator', 'weact_operator');
    $adminId = $mkUser('admin', 'administrator');
    // ensure admin caps (activation may already have set them)
    $adminUser = new WP_User($adminId);
    $adminUser->add_cap('weact_manage');
    $adminUser->add_cap('weact_admin');

    $as = static function ($who) use ($users) {
        if ($who === 'anonymous') {
            wp_set_current_user(0);
            return;
        }
        wp_set_current_user($users[$who]);
    };

    // --- synthetic animals ---
    $createDraft = function ($key) use ($repo, $tag, $actorBase, $users, &$animals) {
        $uuid = wp_generate_uuid4();
        $slug = $tag . '-' . $key;
        $asOp = 'wp:' . $users['operator'];
        wp_set_current_user($users['operator']);
        $row = $repo->save([
            'public_id' => $uuid,
            'slug' => $slug,
            'name' => $tag . ' ' . $key,
            'species_code' => 'dog',
            'sex' => 'unknown',
        ], 'operator', $asOp, null, '');
        $animals[$key] = ['uuid' => $uuid, 'id' => (int)$row['id'], 'slug' => $slug, 'name' => $tag . ' ' . $key];
        return $row;
    };

    $draft = $createDraft('draft');
    $published = $createDraft('published');
    $hidden = $createDraft('hidden');
    $deceased = $createDraft('deceased');

    $opActor = 'wp:' . $users['operator'];
    $adminActor = 'wp:' . $users['admin'];

    // publish published + hidden base
    foreach (['published', 'hidden'] as $key) {
        $row = $repo->get($animals[$key]['uuid']);
        $repo->save(
            array_replace($row, [
                'publication_status' => 'published',
                'application_status' => 'open',
                'adoption_application_url' => 'https://example.org/perm-apply',
            ]),
            'operator',
            $opActor,
            (int)$row['version'],
            'perm publish ' . $key
        );
    }
    $row = $repo->get($animals['hidden']['uuid']);
    $repo->save(
        array_replace($row, ['publication_status' => 'hidden', 'application_status' => 'closed']),
        'operator',
        $opActor,
        (int)$row['version'],
        'perm hide'
    );

    // deceased: publish then admin death (must auto-hide)
    $row = $repo->get($animals['deceased']['uuid']);
    $row = $repo->save(
        array_replace($row, [
            'publication_status' => 'published',
            'application_status' => 'open',
            'adoption_application_url' => 'https://example.org/perm-apply',
        ]),
        'operator',
        $opActor,
        (int)$row['version'],
        'perm publish deceased-base'
    );
    // operator death must reject
    try {
        $repo->save(
            array_replace($row, ['protection_status' => 'deceased']),
            'operator',
            $opActor,
            (int)$row['version'],
            'perm op death'
        );
        throw new RuntimeException('operator death accepted');
    } catch (DomainException $e) {
        perm_assert(true, true, 'operator death DomainException');
    }
    perm_assert($repo->get($animals['deceased']['uuid'])['protection_status'], 'in_care', 'operator death unchanged');

    $dead = $repo->save(
        array_replace($row, ['protection_status' => 'deceased']),
        'admin',
        $adminActor,
        (int)$row['version'],
        'perm admin death'
    );
    perm_assert($dead['protection_status'], 'deceased', 'admin death set');
    perm_assert($dead['publication_status'], 'hidden', 'admin death hides publication');

    // --- REST matrix helpers ---
    $publicGet = static function ($uuid) {
        return new WP_REST_Request('GET', '/weact/v1/animals/' . $uuid);
    };
    $manageGet = static function ($uuid) {
        return new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid);
    };
    $previewGet = static function ($uuid) {
        return new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid . '/preview');
    };
    $historyGet = static function ($uuid) {
        return new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid . '/history');
    };
    $manageList = static function () {
        return new WP_REST_Request('GET', '/weact/v1/manage/animals');
    };
    $publicList = static function ($q) {
        $r = new WP_REST_Request('GET', '/weact/v1/animals');
        $r->set_param('q', $q);
        return $r;
    };

    // Expected public detail: only published
    foreach (['anonymous', 'subscriber'] as $who) {
        $as($who);
        perm_assert(perm_status($publicGet($animals['draft']['uuid'])), 404, "$who draft public");
        perm_assert(perm_status($publicGet($animals['published']['uuid'])), 200, "$who published public");
        perm_assert(perm_status($publicGet($animals['hidden']['uuid'])), 404, "$who hidden public");
        perm_assert(perm_status($publicGet($animals['deceased']['uuid'])), 404, "$who deceased public");
        // manage denied
        perm_assert(perm_status($manageGet($animals['published']['uuid'])), $who === 'anonymous' ? 401 : 403, "$who manage get");
        perm_assert(perm_status($previewGet($animals['published']['uuid'])), $who === 'anonymous' ? 401 : 403, "$who preview");
        perm_assert(perm_status($historyGet($animals['published']['uuid'])), $who === 'anonymous' ? 401 : 403, "$who history");
        perm_assert(perm_status($manageList()), $who === 'anonymous' ? 401 : 403, "$who manage list");
        // public list must not leak private
        [$st, $data] = perm_data($publicList($tag));
        perm_assert($st, 200, "$who public list");
        $items = $data['items'] ?? [];
        perm_assert(perm_list_has($items, $animals['published']['uuid']), true, "$who list has published");
        perm_assert(perm_list_has($items, $animals['draft']['uuid']), false, "$who list no draft");
        perm_assert(perm_list_has($items, $animals['hidden']['uuid']), false, "$who list no hidden");
        perm_assert(perm_list_has($items, $animals['deceased']['uuid']), false, "$who list no deceased");
    }

    // operator: draft/published/hidden ok; deceased manage 404; public same as guest for detail
    $as('operator');
    perm_assert(perm_status($manageGet($animals['draft']['uuid'])), 200, 'op manage draft');
    perm_assert(perm_status($manageGet($animals['published']['uuid'])), 200, 'op manage published');
    perm_assert(perm_status($manageGet($animals['hidden']['uuid'])), 200, 'op manage hidden');
    perm_assert(perm_status($manageGet($animals['deceased']['uuid'])), 404, 'op manage deceased denied');
    perm_assert(perm_status($previewGet($animals['draft']['uuid'])), 200, 'op preview draft');
    perm_assert(perm_status($previewGet($animals['deceased']['uuid'])), 404, 'op preview deceased denied');
    perm_assert(perm_status($historyGet($animals['published']['uuid'])), 200, 'op history published');
    perm_assert(perm_status($historyGet($animals['deceased']['uuid'])), 404, 'op history deceased denied');
    [$st, $data] = perm_data($manageList());
    perm_assert($st, 200, 'op manage list');
    $mitems = $data['items'] ?? [];
    perm_assert(perm_list_has($mitems, $animals['draft']['uuid']), true, 'op list draft');
    perm_assert(perm_list_has($mitems, $animals['deceased']['uuid']), false, 'op list excludes deceased');
    perm_assert(perm_status($publicGet($animals['draft']['uuid'])), 404, 'op public draft still 404');
    perm_assert(perm_status($publicGet($animals['published']['uuid'])), 200, 'op public published');

    // admin: all manage including deceased
    $as('admin');
    perm_assert(perm_status($manageGet($animals['deceased']['uuid'])), 200, 'admin manage deceased');
    perm_assert(perm_status($previewGet($animals['deceased']['uuid'])), 200, 'admin preview deceased');
    perm_assert(perm_status($historyGet($animals['deceased']['uuid'])), 200, 'admin history deceased');
    [$st, $data] = perm_data($manageList());
    perm_assert($st, 200, 'admin manage list');
    perm_assert(perm_list_has($data['items'] ?? [], $animals['deceased']['uuid']), true, 'admin list includes deceased');

    // POST mutations: anonymous 401, subscriber 403
    $as('anonymous');
    $postCreate = perm_json_post('/weact/v1/manage/animals', [
        'animal' => ['name' => $tag . ' spoof', 'species_code' => 'dog', 'role' => 'admin'],
        'reason' => 'spoof',
    ]);
    perm_assert(perm_status($postCreate), 401, 'anonymous POST denied');
    $as('subscriber');
    perm_assert(perm_status($postCreate), 403, 'subscriber POST denied');

    // role spoof: subscriber body claims admin — still forbidden; operator cannot become admin via body
    $as('operator');
    $pub = $repo->get($animals['published']['uuid']);
    $spoof = perm_json_post('/weact/v1/manage/animals/' . $animals['published']['uuid'], [
        'expected_version' => (int)$pub['version'],
        'reason' => 'perm role spoof',
        'role' => 'admin',
        'animal' => [
            'name' => $pub['name'],
            'protection_status' => 'deceased', // would require admin
            'role' => 'admin',
        ],
    ]);
    $spoofStatus = perm_status($spoof);
    // DomainException → 422, or canRead path; either way death must not apply
    perm_assert(in_array($spoofStatus, [422, 403, 404], true), true, 'op spoof death not 200');
    perm_assert($repo->get($animals['published']['uuid'])['protection_status'], 'in_care', 'spoof death unchanged');

    // operator can POST benign update
    $pub = $repo->get($animals['published']['uuid']);
    $okPost = perm_json_post('/weact/v1/manage/animals/' . $animals['published']['uuid'], [
        'expected_version' => (int)$pub['version'],
        'reason' => 'perm op edit',
        'animal' => ['name' => $pub['name'] . ' x'],
    ]);
    perm_assert(perm_status($okPost), 200, 'operator POST update');

    // --- photo gateway (optional path; report hard failures) ---
    if (class_exists('Weact\\Media') && class_exists('Weact\\Storage')) {
        $media = new \Weact\Media($wpdb, new \Weact\Storage());
        $img = imagecreatetruecolor(64, 64);
        imagefill($img, 0, 0, imagecolorallocate($img, 200, 210, 220));
        ob_start();
        imagepng($img);
        $bytes = ob_get_clean();
        imagedestroy($img);
        $draftRow = $repo->get($animals['draft']['uuid']);
        $asset = $media->ingest(
            $animals['draft']['uuid'],
            $bytes,
            'image/png',
            'perm-test.png',
            'operator',
            $opActor,
            $animals['draft']['uuid']
        );
        $asset = $media->process($asset['public_id'], 'operator', $opActor);
        $media->approveRights($asset['public_id'], 'self_created', 'perm matrix synthetic PNG', 'operator', $opActor);
        $draftRow = $repo->get($animals['draft']['uuid']);
        $media->setGallery(
            $animals['draft']['uuid'],
            [['public_id' => $asset['public_id'], 'alt' => '합성 테스트 이미지']],
            'operator',
            $opActor,
            (int)$draftRow['version']
        );

        $as('operator');
        [$st, $manageBody] = perm_data($manageGet($animals['draft']['uuid']));
        perm_assert($st, 200, 'op manage draft with gallery');
        perm_assert(perm_body_has_original($manageBody), false, 'manage body hides original_key');
        [$st, $previewBody] = perm_data($previewGet($animals['draft']['uuid']));
        perm_assert($st, 200, 'op preview draft gallery');
        perm_assert(perm_body_has_original($previewBody), false, 'preview hides original_key');

        // draft: public detail/media unavailable
        $as('anonymous');
        perm_assert(perm_status($publicGet($animals['draft']['uuid'])), 404, 'anon draft public with photo');
        $rev = (int)$repo->get($animals['draft']['uuid'])['version'];
        $mediaReq = new WP_REST_Request(
            'GET',
            '/weact/v1/media/animal/' . $animals['draft']['uuid'] . '/' . $rev . '/'
            . $asset['public_id'] . '/v1/card_320.webp'
        );
        perm_assert(perm_status($mediaReq), 404, 'draft public media gateway 404');

        // publish draft+photo then public gateway ok without originals URL
        $draftRow = $repo->get($animals['draft']['uuid']);
        $repo->save(
            array_replace($draftRow, [
                'publication_status' => 'published',
                'application_status' => 'open',
                'adoption_application_url' => 'https://example.org/perm-apply',
            ]),
            'operator',
            $opActor,
            (int)$draftRow['version'],
            'perm publish draft photo'
        );
        $as('anonymous');
        [$st, $pubBody] = perm_data($publicGet($animals['draft']['uuid']));
        perm_assert($st, 200, 'anon published detail');
        perm_assert(perm_body_has_original($pubBody), false, 'public detail hides originals');
        if (isset($pubBody['gallery']) && is_array($pubBody['gallery'])) {
            foreach ($pubBody['gallery'] as $g) {
                $url = (string)($g['url'] ?? '');
                perm_assert(str_contains($url, 'originals'), false, 'gallery url not originals');
                perm_assert(str_contains($url, '/weact/v1/media/'), true, 'gallery uses media gateway');
            }
        }
        // hide again → public media 404
        $cur = $repo->get($animals['draft']['uuid']);
        $repo->save(
            array_replace($cur, ['publication_status' => 'hidden', 'application_status' => 'closed']),
            'operator',
            $opActor,
            (int)$cur['version'],
            'perm rehide photo animal'
        );
        $rev = (int)$repo->get($animals['draft']['uuid'])['version'];
        $mediaReq = new WP_REST_Request(
            'GET',
            '/weact/v1/media/animal/' . $animals['draft']['uuid'] . '/' . $rev . '/'
            . $asset['public_id'] . '/v1/card_320.webp'
        );
        $as('anonymous');
        perm_assert(perm_status($mediaReq), 404, 'hidden public media gateway 404');
    }

    $count = (int)$GLOBALS['weact_perm_assertions'];
    if ($count < 40) {
        throw new RuntimeException('permissions suite ran too few assertions: ' . $count);
    }
    echo $count . " permissions assertions passed\n";
} finally {
    wp_set_current_user(0);
    // cleanup only this run's synthetic rows/users
    try {
        if ($asset && class_exists('Weact\\Storage')) {
            $storage = new \Weact\Storage();
            foreach (
                $wpdb->get_results(
                    $wpdb->prepare(
                        "SELECT object_key FROM {$wpdb->prefix}weact_media_variants WHERE asset_id=%d",
                        (int)$asset['id']
                    ),
                    ARRAY_A
                ) as $v
            ) {
                try {
                    $storage->delete('derivatives', $v['object_key']);
                } catch (Throwable $e) {
                }
            }
            if (!empty($asset['original_key'])) {
                try {
                    $storage->delete('originals', $asset['original_key']);
                } catch (Throwable $e) {
                }
            }
            foreach (['animal_media', 'media_jobs', 'media_variants', 'upload_sessions'] as $table) {
                $wpdb->delete($wpdb->prefix . 'weact_' . $table, ['asset_id' => (int)$asset['id']]);
            }
            $wpdb->delete($wpdb->prefix . 'weact_media_assets', ['id' => (int)$asset['id']]);
        }
    } catch (Throwable $e) {
        // still continue animal/user cleanup
    }
    foreach ($animals as $meta) {
        $row = $repo->get($meta['uuid']);
        if (!$row) {
            continue;
        }
        $wpdb->delete($wpdb->prefix . 'weact_animal_media', ['animal_id' => (int)$row['id']]);
        $wpdb->delete($wpdb->prefix . 'weact_animal_state_events', ['animal_id' => (int)$row['id']]);
        $wpdb->delete($wpdb->prefix . 'weact_animals', ['id' => (int)$row['id']]);
    }
    foreach ($users as $id) {
        wp_delete_user((int)$id);
    }
}
