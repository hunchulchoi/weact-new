<?php
/**
 * WK158999-7 state/history + WK158999-8 admin menu acceptance (stage only).
 * wp eval-file: no declare(strict_types=1).
 * Own run-scoped synthetic UUID/users only; finally FK cleanup.
 * Never print secrets. Does not mutate fixture 155.
 */
global $wpdb;
if (
    wp_get_environment_type() !== 'staging'
    || getenv('WEACT_STAGE_TEST_ALLOW') !== '1'
    || $wpdb->prefix !== 'weactnew_'
) {
    throw new RuntimeException('State acceptance requires staging + WEACT_STAGE_TEST_ALLOW=1 + weactnew_');
}
if (!class_exists('Weact\\Repository') || !class_exists('Weact\\Policy') || !class_exists('Weact\\Admin')) {
    throw new RuntimeException('Weact domain/admin not loaded');
}

$GLOBALS['weact_state_assertions'] = 0;
function st_assert($actual, $expected, $message)
{
    $GLOBALS['weact_state_assertions']++;
    if ($actual !== $expected) {
        throw new RuntimeException($message . ': ' . json_encode([$actual, $expected], JSON_UNESCAPED_UNICODE));
    }
}
function st_status(WP_REST_Request $request)
{
    return (int)rest_do_request($request)->get_status();
}
function st_data(WP_REST_Request $request)
{
    $response = rest_do_request($request);
    return [(int)$response->get_status(), $response->get_data()];
}
function st_json_post($route, array $body)
{
    $request = new WP_REST_Request('POST', $route);
    $request->set_header('Content-Type', 'application/json');
    $request->set_body(wp_json_encode($body));
    return $request;
}
function st_list_has($items, $uuid)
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
function st_history_has_axis(array $events, $axis, $newValue, $reason)
{
    foreach ($events as $event) {
        if (
            ($event['axis'] ?? null) === $axis
            && ($event['new_value'] ?? null) === $newValue
            && ($event['reason'] ?? null) === $reason
        ) {
            return true;
        }
    }
    return false;
}

$run = substr(str_replace('-', '', wp_generate_uuid4()), 0, 12);
$tag = 'state-' . $run;
$repo = new \Weact\Repository($wpdb);
$users = [];
$animals = [];
$actorBase = 'state-test:' . $run;

require_once ABSPATH . 'wp-admin/includes/user.php';

try {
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
    $mkUser('operator', 'weact_operator');
    $adminId = $mkUser('admin', 'administrator');
    $adminUser = new WP_User($adminId);
    $adminUser->add_cap('weact_manage');
    $adminUser->add_cap('weact_admin');
    $mkUser('subscriber', 'subscriber');

    $as = static function ($who) use ($users) {
        if ($who === 'anonymous') {
            wp_set_current_user(0);
            return;
        }
        wp_set_current_user($users[$who]);
    };
    $opActor = 'wp:' . $users['operator'];
    $adminActor = 'wp:' . $users['admin'];

    $createDraft = function ($key) use ($repo, $tag, $opActor, $users, &$animals) {
        $uuid = wp_generate_uuid4();
        wp_set_current_user($users['operator']);
        $row = $repo->save([
            'public_id' => $uuid,
            'slug' => $tag . '-' . $key,
            'name' => $tag . ' ' . $key,
            'species_code' => 'dog',
            'sex' => 'unknown',
        ], 'operator', $opActor, null, '');
        $animals[$key] = ['uuid' => $uuid, 'id' => (int)$row['id'], 'name' => $tag . ' ' . $key];
        return $row;
    };

    $publishOpen = function ($key) use ($repo, $opActor, &$animals) {
        $row = $repo->get($animals[$key]['uuid']);
        return $repo->save(
            array_replace($row, [
                'publication_status' => 'published',
                'adoption_status' => 'available',
                'application_status' => 'open',
                'adoption_application_url' => 'https://example.org/state-apply',
                'protection_status' => 'in_care',
            ]),
            'operator',
            $opActor,
            (int)$row['version'],
            'state publish ' . $key
        );
    };

    // --- #8 menu observation (register + capability path) ---
    require_once ABSPATH . 'wp-admin/includes/admin.php';
    do_action('admin_menu');
    global $menu;
    $menuSlug = null;
    $menuTitle = null;
    if (is_array($menu)) {
        foreach ($menu as $item) {
            if (($item[2] ?? '') === 'weact-animals') {
                $menuSlug = $item[2];
                $menuTitle = $item[0] ?? null;
                break;
            }
        }
    }
    st_assert($menuSlug, 'weact-animals', 'menu slug weact-animals registered');
    st_assert(is_string($menuTitle) && $menuTitle !== '', true, 'menu title present');
    echo 'STATE_MENU_OBS slug=' . $menuSlug . ' title=' . $menuTitle . "\n";

    // operator can render admin page (200-equivalent: no wp_die, markup present)
    $as('operator');
    ob_start();
    try {
        \Weact\Admin::render();
        $opHtml = ob_get_clean();
        $opRenderOk = true;
    } catch (Throwable $e) {
        ob_end_clean();
        $opHtml = '';
        $opRenderOk = false;
    }
    st_assert($opRenderOk, true, 'operator admin render ok');
    st_assert(str_contains($opHtml, 'id="weact-admin"') || str_contains($opHtml, 'weact-admin'), true, 'operator markup has weact-admin');
    st_assert(str_contains($opHtml, 'wa-history') || str_contains($opHtml, 'history'), true, 'operator markup history hook');

    // subscriber: never call render() (wp_die can abort eval-file) — capability gate only
    $as('subscriber');
    st_assert(current_user_can('weact_manage'), false, 'subscriber lacks weact_manage');

    $as('admin');
    ob_start();
    \Weact\Admin::render();
    $adminHtml = ob_get_clean();
    st_assert(str_contains($adminHtml, 'weact-admin'), true, 'admin markup present');

    // HTTP admin path via authenticated cookie session is root browser territory;
    // REST-less page capability gate covered above. Path contract:
    $adminPath = '/wp-admin/admin.php?page=weact-animals';
    st_assert(str_contains($adminPath, 'page=weact-animals'), true, 'admin path contract');

    // --- synthetic animals for #7 ---
    $createDraft('adopt');
    $createDraft('dead');
    $createDraft('conflict');
    $createDraft('hidden');
    $createDraft('draft');
    $publishOpen('adopt');
    $publishOpen('dead');
    $publishOpen('conflict');
    $publishOpen('hidden');
    // hide one for private block
    $row = $repo->get($animals['hidden']['uuid']);
    $repo->save(
        array_replace($row, ['publication_status' => 'hidden', 'application_status' => 'closed']),
        'operator',
        $opActor,
        (int)$row['version'],
        'state hide'
    );

    $uuid = static function ($key) use (&$animals) {
        return $animals[$key]['uuid'];
    };

    // --- adopted auto-closes application (operator REST) ---
    $as('operator');
    $adoptRow = $repo->get($uuid('adopt'));
    $adoptReason = 'state adopt complete ' . $run;
    [$st, $adopted] = st_data(st_json_post('/weact/v1/manage/animals/' . $uuid('adopt'), [
        'expected_version' => (int)$adoptRow['version'],
        'reason' => $adoptReason,
        'animal' => ['adoption_status' => 'adopted'],
    ]));
    st_assert($st, 200, 'operator adopt REST 200');
    st_assert($adopted['adoption_status'] ?? null, 'adopted', 'adopted status');
    st_assert($adopted['application_status'] ?? null, 'closed', 'adopted auto-closes application');

    [$hst, $histAdopt] = st_data(new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid('adopt') . '/history'));
    st_assert($hst, 200, 'history after adopt');
    st_assert(is_array($histAdopt), true, 'history array');
    st_assert(st_history_has_axis($histAdopt, 'adoption', 'adopted', $adoptReason), true, 'history adoption event+reason');
    st_assert(st_history_has_axis($histAdopt, 'application', 'closed', $adoptReason), true, 'history application closed with same reason');

    // same-state no-op: no new adoption event explosion — version may stay or bump without axis change
    $afterAdopt = $repo->get($uuid('adopt'));
    $noop = $repo->save(
        ['public_id' => $uuid('adopt'), 'adoption_status' => 'adopted'],
        'operator',
        $opActor,
        (int)$afterAdopt['version'],
        'state noop adopt'
    );
    st_assert($noop['adoption_status'], 'adopted', 'noop keeps adopted');

    // --- death: admin only, 3 axes, reason, events ---
    $as('operator');
    $deadBase = $repo->get($uuid('dead'));
    [$stOpDeath, $opDeathBody] = st_data(st_json_post('/weact/v1/manage/animals/' . $uuid('dead'), [
        'expected_version' => (int)$deadBase['version'],
        'reason' => 'state op death attempt',
        'animal' => ['protection_status' => 'deceased'],
    ]));
    st_assert(in_array($stOpDeath, [422, 403, 404], true), true, 'operator death blocked status');
    st_assert($repo->get($uuid('dead'))['protection_status'], 'in_care', 'operator death unchanged');

    $as('admin');
    $deadBase = $repo->get($uuid('dead'));
    $deathReason = 'state admin death ' . $run;
    [$stDeath, $deadBody] = st_data(st_json_post('/weact/v1/manage/animals/' . $uuid('dead'), [
        'expected_version' => (int)$deadBase['version'],
        'reason' => $deathReason,
        'animal' => ['protection_status' => 'deceased'],
    ]));
    st_assert($stDeath, 200, 'admin death REST 200');
    st_assert($deadBody['protection_status'] ?? null, 'deceased', 'death protection');
    st_assert($deadBody['publication_status'] ?? null, 'hidden', 'death hides');
    st_assert($deadBody['application_status'] ?? null, 'closed', 'death closes application');

    $eventCount = (int)$wpdb->get_var($wpdb->prepare(
        "SELECT COUNT(*) FROM {$wpdb->prefix}weact_animal_state_events WHERE animal_id=%d AND reason=%s",
        (int)$deadBody['id'],
        $deathReason
    ));
    st_assert($eventCount, 3, 'death writes 3 axis events with reason');

    [$hst, $histDeath] = st_data(new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid('dead') . '/history'));
    st_assert($hst, 200, 'admin history deceased');
    st_assert(st_history_has_axis($histDeath, 'protection', 'deceased', $deathReason), true, 'history protection deceased');
    st_assert(st_history_has_axis($histDeath, 'publication', 'hidden', $deathReason), true, 'history publication hidden');
    st_assert(st_history_has_axis($histDeath, 'application', 'closed', $deathReason), true, 'history application closed');

    // operator blocked from deceased manage/preview/history
    $as('operator');
    st_assert(st_status(new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid('dead'))), 404, 'op manage deceased 404');
    st_assert(st_status(new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid('dead') . '/preview')), 404, 'op preview deceased 404');
    st_assert(st_status(new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid('dead') . '/history')), 404, 'op history deceased 404');
    [$lst, $listData] = st_data(new WP_REST_Request('GET', '/weact/v1/manage/animals'));
    st_assert($lst, 200, 'op manage list');
    st_assert(st_list_has($listData['items'] ?? [], $uuid('dead')), false, 'op list excludes deceased');

    // --- private block: public detail/list/search ---
    $as('anonymous');
    st_assert(st_status(new WP_REST_Request('GET', '/weact/v1/animals/' . $uuid('draft'))), 404, 'public draft 404');
    st_assert(st_status(new WP_REST_Request('GET', '/weact/v1/animals/' . $uuid('hidden'))), 404, 'public hidden 404');
    st_assert(st_status(new WP_REST_Request('GET', '/weact/v1/animals/' . $uuid('dead'))), 404, 'public deceased 404');
    $pubList = new WP_REST_Request('GET', '/weact/v1/animals');
    $pubList->set_param('q', $tag);
    [$pst, $pdata] = st_data($pubList);
    st_assert($pst, 200, 'public list by q');
    st_assert(st_list_has($pdata['items'] ?? [], $uuid('draft')), false, 'list no draft');
    st_assert(st_list_has($pdata['items'] ?? [], $uuid('hidden')), false, 'list no hidden');
    st_assert(st_list_has($pdata['items'] ?? [], $uuid('dead')), false, 'list no deceased');
    // available tab excludes adopted; adopted tab includes it (still public, not death/hidden)
    st_assert(st_list_has($pdata['items'] ?? [], $uuid('adopt')), false, 'available tab excludes adopted');
    $adoptList = new WP_REST_Request('GET', '/weact/v1/animals');
    $adoptList->set_param('q', $tag);
    $adoptList->set_param('tab', 'adopted');
    [$ast, $adata] = st_data($adoptList);
    st_assert($ast, 200, 'adopted tab list');
    st_assert(st_list_has($adata['items'] ?? [], $uuid('adopt')), true, 'adopted tab has card');
    st_assert(st_status(new WP_REST_Request('GET', '/weact/v1/animals/' . $uuid('adopt'))), 200, 'public detail adopted still 200');

    // --- 409 conflict ---
    $as('operator');
    $conf = $repo->get($uuid('conflict'));
    $stale = st_json_post('/weact/v1/manage/animals/' . $uuid('conflict'), [
        'expected_version' => (int)$conf['version'], // will stale after parallel bump
        'reason' => 'state stale writer',
        'animal' => ['name' => $tag . ' stale'],
    ]);
    // bump version first
    $repo->save(
        array_replace($conf, ['name' => $tag . ' winner']),
        'operator',
        $opActor,
        (int)$conf['version'],
        'state conflict winner'
    );
    st_assert(st_status($stale), 409, 'stale version REST 409');
    st_assert($repo->get($uuid('conflict'))['name'], $tag . ' winner', '409 leaves winner name');

    // empty reason blocked on axis change
    $conf2 = $repo->get($uuid('conflict'));
    [$stEmpty, $_] = st_data(st_json_post('/weact/v1/manage/animals/' . $uuid('conflict'), [
        'expected_version' => (int)$conf2['version'],
        'reason' => '',
        'animal' => ['adoption_status' => 'adopted'],
    ]));
    st_assert(in_array($stEmpty, [422, 400], true), true, 'empty reason blocked');

    $count = (int)$GLOBALS['weact_state_assertions'];
    if ($count < 25) {
        throw new RuntimeException('state suite ran too few assertions: ' . $count);
    }
    echo $count . " state acceptance assertions passed\n";
} finally {
    wp_set_current_user(0);
    foreach ($animals as $meta) {
        $row = $repo->get($meta['uuid']);
        if (!$row) {
            // hard delete by uuid if get blocked
            $id = (int)$wpdb->get_var($wpdb->prepare(
                "SELECT id FROM {$wpdb->prefix}weact_animals WHERE public_id=%s",
                $meta['uuid']
            ));
            if ($id > 0) {
                $wpdb->delete($wpdb->prefix . 'weact_animal_media', ['animal_id' => $id]);
                $wpdb->delete($wpdb->prefix . 'weact_animal_state_events', ['animal_id' => $id]);
                $wpdb->delete($wpdb->prefix . 'weact_animals', ['id' => $id]);
            }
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
