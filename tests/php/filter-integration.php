<?php
/**
 * WK158999-10 public filter boundaries + leak isolation (stage only).
 * wp eval-file: no declare(strict_types=1).
 * Own run-scoped synthetic UUIDs only; finally cleanup. Never print secrets.
 * Does not mutate seeded fixture 155 animals.
 */
global $wpdb;
if (
    wp_get_environment_type() !== 'staging'
    || getenv('WEACT_STAGE_TEST_ALLOW') !== '1'
    || $wpdb->prefix !== 'weactnew_'
) {
    throw new RuntimeException('Filter suite requires staging + WEACT_STAGE_TEST_ALLOW=1 + weactnew_');
}
if (!class_exists('Weact\\Repository') || !class_exists('Weact\\Animal')) {
    throw new RuntimeException('Weact domain not loaded');
}

$GLOBALS['weact_filt_assertions'] = 0;
function filt_assert($actual, $expected, $message)
{
    $GLOBALS['weact_filt_assertions']++;
    if ($actual !== $expected) {
        throw new RuntimeException($message . ': ' . json_encode([$actual, $expected], JSON_UNESCAPED_UNICODE));
    }
}

function filt_ids(array $listing)
{
    $ids = [];
    foreach (($listing['items'] ?? []) as $item) {
        if (isset($item['public_id'])) {
            $ids[] = $item['public_id'];
        }
    }
    sort($ids);
    return $ids;
}

function filt_has(array $listing, $uuid)
{
    return in_array($uuid, filt_ids($listing), true);
}

function filt_rest(array $params)
{
    $request = new WP_REST_Request('GET', '/weact/v1/animals');
    foreach ($params as $key => $value) {
        $request->set_param($key, $value);
    }
    $response = rest_do_request($request);
    return [(int)$response->get_status(), $response->get_data()];
}

function filt_sql_age($uuid)
{
    global $wpdb;
    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Seoul')))->format('Y-m-d');
    $age = "CASE WHEN a.birth_date IS NOT NULL THEN TIMESTAMPDIFF(MONTH,a.birth_date,'$today')"
        . " WHEN a.age_observed_on IS NOT NULL THEN a.age_observed_months+TIMESTAMPDIFF(MONTH,a.age_observed_on,'$today')"
        . ' ELSE NULL END';
    $sql = $wpdb->prepare(
        "SELECT ($age) FROM {$wpdb->prefix}weact_animals a WHERE a.public_id=%s",
        $uuid
    );
    $value = $wpdb->get_var($sql);
    return $value === null ? null : (int)$value;
}

$run = substr(str_replace('-', '', wp_generate_uuid4()), 0, 12);
$tag = 'filt-' . $run;
$repo = new \Weact\Repository($wpdb);
$users = [];
$animals = [];
$actorBase = 'filt-test:' . $run;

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
    $opActor = 'wp:' . $users['operator'];
    $adminActor = 'wp:' . $users['admin'];

    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Seoul')))->format('Y-m-d');
    // birth ~36 months ago (same day) for inclusive age boundary
    $birthDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Seoul')))
        ->modify('-36 months')
        ->format('Y-m-d');

    $create = function ($key, array $fields) use ($repo, $tag, $opActor, $users, &$animals) {
        $uuid = wp_generate_uuid4();
        $slug = $tag . '-' . $key;
        wp_set_current_user($users['operator']);
        $row = $repo->save(array_replace([
            'public_id' => $uuid,
            'slug' => $slug,
            'name' => $tag . ' ' . $key,
            'species_code' => 'dog',
            'sex' => 'unknown',
        ], $fields), 'operator', $opActor, null, '');
        $animals[$key] = [
            'uuid' => $uuid,
            'id' => (int)$row['id'],
            'name' => $tag . ' ' . $key,
        ];
        return $row;
    };

    $publishOpen = function ($key, array $extra = []) use ($repo, $opActor, &$animals) {
        $row = $repo->get($animals[$key]['uuid']);
        return $repo->save(
            array_replace($row, $extra, [
                'publication_status' => 'published',
                'adoption_status' => 'available',
                'application_status' => 'open',
                'adoption_application_url' => 'https://example.org/filt-apply',
                'protection_status' => 'in_care',
            ]),
            'operator',
            $opActor,
            (int)$row['version'],
            'filt publish ' . $key
        );
    };

    // 1) public available/open — exact birth age + weight boundary
    $create('birth', [
        'species_code' => 'dog',
        'sex' => 'male',
        'birth_date' => $birthDate,
        'birth_precision' => 'exact',
        'weight_kg' => 5.0,
        'weight_measured_on' => $today,
    ]);
    $publishOpen('birth');

    // 2) public available/open — observed age + different species/sex/weight
    $create('obs', [
        'species_code' => 'cat',
        'sex' => 'female',
        'age_observed_months' => 18,
        'age_observed_on' => $today,
        'weight_kg' => 12.25,
        'weight_measured_on' => $today,
    ]);
    $publishOpen('obs');

    // 3) public available/open — unknown age + unknown weight
    $create('unk', [
        'species_code' => 'rabbit',
        'sex' => 'male',
        'birth_date' => null,
        'birth_precision' => 'unknown',
    ]);
    $publishOpen('unk');

    // 4) honorary (hof true) — published/in_care; axes closed (not board inference)
    $create('hof', [
        'species_code' => 'dog',
        'sex' => 'female',
        'weight_kg' => 7.5,
        'weight_measured_on' => $today,
    ]);
    $row = $publishOpen('hof', ['application_status' => 'closed', 'adoption_application_url' => null]);
    // reopen path: publishOpen forced open — fix to closed + hof
    $row = $repo->get($animals['hof']['uuid']);
    $repo->save(
        array_replace($row, [
            'application_status' => 'closed',
            'is_hall_of_fame' => true,
        ]),
        'operator',
        $opActor,
        (int)$row['version'],
        'filt hof classify'
    );

    // 5) draft — stay draft
    $create('draft', ['species_code' => 'goat', 'sex' => 'male']);

    // 6) hidden
    $create('hidden', [
        'species_code' => 'dog',
        'sex' => 'male',
        'weight_kg' => 5.0,
        'weight_measured_on' => $today,
    ]);
    $publishOpen('hidden');
    $row = $repo->get($animals['hidden']['uuid']);
    $repo->save(
        array_replace($row, ['publication_status' => 'hidden', 'application_status' => 'closed']),
        'operator',
        $opActor,
        (int)$row['version'],
        'filt hide'
    );

    // 7) deceased (admin)
    $create('dead', [
        'species_code' => 'dog',
        'sex' => 'male',
        'weight_kg' => 5.0,
        'weight_measured_on' => $today,
    ]);
    $row = $publishOpen('dead');
    $repo->save(
        array_replace($row, ['protection_status' => 'deceased']),
        'admin',
        $adminActor,
        (int)$row['version'],
        'filt admin death'
    );

    // 8) preparing (available + under_review) — must not appear on available/open tab
    $create('prep', [
        'species_code' => 'dog',
        'sex' => 'female',
        'weight_kg' => 6.0,
        'weight_measured_on' => $today,
    ]);
    $row = $repo->get($animals['prep']['uuid']);
    $repo->save(
        array_replace($row, [
            'publication_status' => 'published',
            'adoption_status' => 'available',
            'application_status' => 'under_review',
            'protection_status' => 'in_care',
        ]),
        'operator',
        $opActor,
        (int)$row['version'],
        'filt preparing'
    );

    $uuid = static function ($key) use (&$animals) {
        return $animals[$key]['uuid'];
    };

    $birthAge = filt_sql_age($uuid('birth'));
    $obsAge = filt_sql_age($uuid('obs'));
    $unkAge = filt_sql_age($uuid('unk'));
    filt_assert($birthAge !== null, true, 'birth SQL age present');
    filt_assert($obsAge !== null, true, 'obs SQL age present');
    filt_assert($unkAge, null, 'unk SQL age null');
    filt_assert($birthAge === 36 || $birthAge === 35 || $birthAge === 37, true, 'birth age near 36 months');
    filt_assert($obsAge, 18, 'obs age exact 18');

    wp_set_current_user(0);

    // --- isolation by unique q ---
    [$st, $listing] = filt_rest(['tab' => 'available', 'q' => $tag]);
    filt_assert($st, 200, 'available list status');
    $availIds = filt_ids($listing);
    sort($availIds);
    $expectAvail = [$uuid('birth'), $uuid('obs'), $uuid('unk')];
    sort($expectAvail);
    filt_assert($availIds, $expectAvail, 'available/open public set by q');
    filt_assert((int)$listing['total'], 3, 'available total');
    filt_assert(filt_has($listing, $uuid('hof')), false, 'hof excluded from available');
    filt_assert(filt_has($listing, $uuid('draft')), false, 'draft leak denied');
    filt_assert(filt_has($listing, $uuid('hidden')), false, 'hidden leak denied');
    filt_assert(filt_has($listing, $uuid('dead')), false, 'deceased leak denied');
    filt_assert(filt_has($listing, $uuid('prep')), false, 'preparing excluded from available');

    // honorary tab: only hof among our tag
    [$st, $hofList] = filt_rest(['tab' => 'honorary', 'q' => $tag]);
    filt_assert($st, 200, 'honorary list status');
    filt_assert((int)$hofList['total'], 1, 'honorary total');
    filt_assert(filt_ids($hofList), [$uuid('hof')], 'honorary only hof uuid');
    filt_assert(($hofList['items'][0]['is_hall_of_fame'] ?? null), true, 'honorary flag public');

    // preparing tab includes prep
    [$st, $prepList] = filt_rest(['tab' => 'preparing', 'q' => $tag]);
    filt_assert($st, 200, 'preparing list status');
    filt_assert(filt_has($prepList, $uuid('prep')), true, 'preparing includes prep');
    filt_assert(filt_has($prepList, $uuid('birth')), false, 'open card not on preparing');

    // --- species / sex ---
    [$st, $dogs] = filt_rest(['tab' => 'available', 'q' => $tag, 'species' => 'dog']);
    filt_assert($st, 200, 'species dog status');
    filt_assert(filt_ids($dogs), [$uuid('birth')], 'species dog → birth only');

    [$st, $cats] = filt_rest(['tab' => 'available', 'q' => $tag, 'species' => 'cat']);
    filt_assert($st, 200, 'species cat status');
    filt_assert(filt_ids($cats), [$uuid('obs')], 'species cat → obs only');

    [$st, $males] = filt_rest(['tab' => 'available', 'q' => $tag, 'sex' => 'male']);
    filt_assert($st, 200, 'sex male status');
    $maleExpect = [$uuid('birth'), $uuid('unk')];
    sort($maleExpect);
    filt_assert(filt_ids($males), $maleExpect, 'sex male → birth+unk');

    // --- inclusive age boundaries + unknown exclusion ---
    [$st, $ageBirth] = filt_rest([
        'tab' => 'available',
        'q' => $tag,
        'min_age' => (string)$birthAge,
        'max_age' => (string)$birthAge,
    ]);
    filt_assert($st, 200, 'age equal bounds status');
    filt_assert(filt_ids($ageBirth), [$uuid('birth')], 'inclusive age → birth only');
    filt_assert(filt_has($ageBirth, $uuid('unk')), false, 'unknown age excluded by age filter');

    [$st, $ageObs] = filt_rest([
        'tab' => 'available',
        'q' => $tag,
        'min_age' => (string)$obsAge,
        'max_age' => (string)$obsAge,
    ]);
    filt_assert($st, 200, 'obs age bounds status');
    filt_assert(filt_ids($ageObs), [$uuid('obs')], 'inclusive observed age → obs only');

    // --- inclusive weight + unknown exclusion ---
    [$st, $w5] = filt_rest([
        'tab' => 'available',
        'q' => $tag,
        'min_weight' => '5',
        'max_weight' => '5',
    ]);
    filt_assert($st, 200, 'weight 5 status');
    filt_assert(filt_ids($w5), [$uuid('birth')], 'inclusive weight 5 → birth');
    filt_assert(filt_has($w5, $uuid('unk')), false, 'unknown weight excluded');

    [$st, $wRange] = filt_rest([
        'tab' => 'available',
        'q' => $tag,
        'min_weight' => '5',
        'max_weight' => '12.25',
    ]);
    filt_assert($st, 200, 'weight range status');
    $wExpect = [$uuid('birth'), $uuid('obs')];
    sort($wExpect);
    filt_assert(filt_ids($wRange), $wExpect, 'weight inclusive range birth+obs');

    // --- multi-condition exact UUID ---
    [$st, $multi] = filt_rest([
        'tab' => 'available',
        'q' => $tag,
        'species' => 'dog',
        'sex' => 'male',
        'min_age' => (string)$birthAge,
        'max_age' => (string)$birthAge,
        'min_weight' => '5',
        'max_weight' => '5',
    ]);
    filt_assert($st, 200, 'multi filter status');
    filt_assert((int)$multi['total'], 1, 'multi filter total');
    filt_assert(filt_ids($multi), [$uuid('birth')], 'multi filter uuid');

    // --- empty / no-match ---
    [$st, $emptyQ] = filt_rest(['tab' => 'available', 'q' => $tag . '-nomatch-zzzz']);
    filt_assert($st, 200, 'no-match status');
    filt_assert((int)$emptyQ['total'], 0, 'no-match total 0');
    filt_assert(filt_ids($emptyQ), [], 'no-match items empty');

    // --- invalid params → REST 422 ---
    $invalidCases = [
        'bad tab' => ['tab' => 'not-a-tab', 'q' => $tag],
        'min>max age' => ['tab' => 'available', 'q' => $tag, 'min_age' => '99', 'max_age' => '1'],
        'min>max weight' => ['tab' => 'available', 'q' => $tag, 'min_weight' => '10', 'max_weight' => '1'],
        'age NaN' => ['tab' => 'available', 'q' => $tag, 'min_age' => 'NaN'],
        'age abc' => ['tab' => 'available', 'q' => $tag, 'min_age' => 'abc'],
        'age negative' => ['tab' => 'available', 'q' => $tag, 'min_age' => '-1'],
        'weight negative' => ['tab' => 'available', 'q' => $tag, 'min_weight' => '-0.1'],
        'weight NaN' => ['tab' => 'available', 'q' => $tag, 'max_weight' => 'NaN'],
        'array q' => ['tab' => 'available', 'q' => [$tag, 'x']],
        'array species' => ['tab' => 'available', 'q' => $tag, 'species' => ['dog', 'cat']],
        'array sex' => ['tab' => 'available', 'q' => $tag, 'sex' => ['male', 'female']],
        'bad species' => ['tab' => 'available', 'q' => $tag, 'species' => 'dragon'],
        'bad sex' => ['tab' => 'available', 'q' => $tag, 'sex' => 'alien'],
    ];
    foreach ($invalidCases as $label => $params) {
        [$st, $body] = filt_rest($params);
        filt_assert($st, 422, '422 ' . $label);
    }

    // internal fields must not leak on public filter hits
    [$st, $sample] = filt_rest(['tab' => 'available', 'q' => $tag, 'species' => 'dog']);
    filt_assert($st, 200, 'leak sample status');
    $json = wp_json_encode($sample);
    foreach (['original_key', 'actor_ref', '"version"', 'staging_key', 'upload_session'] as $needle) {
        filt_assert(str_contains((string)$json, $needle), false, 'no leak ' . $needle);
    }
} finally {
    wp_set_current_user(0);
    foreach ($animals as $meta) {
        $row = $repo->get($meta['uuid']);
        if (!$row) {
            continue;
        }
        $wpdb->delete($wpdb->prefix . 'weact_animal_state_events', ['animal_id' => $row['id']]);
        $wpdb->delete($wpdb->prefix . 'weact_animals', ['id' => $row['id']]);
    }
    foreach ($users as $id) {
        wp_delete_user((int)$id);
    }
}

echo $GLOBALS['weact_filt_assertions'] . " filter assertions passed\n";
