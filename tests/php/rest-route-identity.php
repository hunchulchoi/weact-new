<?php
declare(strict_types=1);

namespace {
    // -------------------------------------------------------------------------
    // Global WordPress Environment Stubs
    // -------------------------------------------------------------------------
    if (!defined('ARRAY_A')) {
        define('ARRAY_A', 'ARRAY_A');
    }
    $registeredRoutes = [];

    function register_rest_route(string $namespace, string $route, array $args): bool {
        global $registeredRoutes;
        $method = $args['methods'] ?? 'GET';
        $registeredRoutes["{$method} {$route}"] = $args['callback'];
        return true;
    }

    function add_filter(string $tag, callable $function_to_add, int $priority = 10, int $accepted_args = 1): bool {
        return true;
    }

    function current_user_can(string $capability, ...$args): bool {
        return true;
    }

    function is_user_logged_in(): bool {
        return true;
    }

    function get_current_user_id(): int {
        return 1001;
    }

    function weact_role(): string {
        return 'operator';
    }

    function __return_true(): bool {
        return true;
    }

    function rest_ensure_response($response) {
        return $response;
    }

    class WP_Error {
        public string $code;
        public string $message;
        public array $data;
        public function __construct(string $code = '', string $message = '', array $data = []) {
            $this->code = $code;
            $this->message = $message;
            $this->data = $data;
        }
    }

    class WP_REST_Response {
        public $data;
        public int $status;
        public array $headers;
        public function __construct($data = null, int $status = 200, array $headers = []) {
            $this->data = $data;
            $this->status = $status;
            $this->headers = $headers;
        }
        public function get_data() { return $this->data; }
        public function get_status(): int { return $this->status; }
        public function get_headers(): array { return $this->headers; }
    }

    class WP_REST_Request implements \ArrayAccess {
        private string $method;
        private string $route;
        private array $url_params = [];
        private array $query_params = [];
        private array $body_params = [];
        private array $json_params = [];
        private array $headers = [];
        private array $file_params = [];

        public function __construct(string $method = 'GET', string $route = '') {
            $this->method = $method;
            $this->route = $route;
        }

        public function set_url_params(array $params): void { $this->url_params = $params; }
        public function get_url_params(): array { return $this->url_params; }

        public function set_query_params(array $params): void { $this->query_params = $params; }
        public function get_query_params(): array { return $this->query_params; }

        public function set_body_params(array $params): void { $this->body_params = $params; }
        public function get_body_params(): array { return $this->body_params; }

        public function set_json_params(array $params): void { $this->json_params = $params; }
        public function get_json_params(): ?array { return $this->json_params; }

        public function set_header(string $name, string $value): void { $this->headers[strtolower($name)] = $value; }
        public function get_header(string $name): ?string { return $this->headers[strtolower($name)] ?? null; }

        public function set_file_params(array $files): void { $this->file_params = $files; }
        public function get_file_params(): array { return $this->file_params; }

        public function get_method(): string { return $this->method; }
        public function get_route(): string { return $this->route; }

        public function get_param(string $key) {
            // WordPress request parameter merge hierarchy:
            // JSON body and query parameters are merged with URL captures.
            if (array_key_exists($key, $this->json_params)) return $this->json_params[$key];
            if (array_key_exists($key, $this->body_params)) return $this->body_params[$key];
            if (array_key_exists($key, $this->query_params)) return $this->query_params[$key];
            if (array_key_exists($key, $this->url_params)) return $this->url_params[$key];
            return null;
        }

        public function get_params(): array {
            return array_merge($this->url_params, $this->query_params, $this->body_params, $this->json_params);
        }

        public function offsetExists($offset): bool {
            return $this->get_param((string)$offset) !== null;
        }

        public function offsetGet($offset): mixed {
            return $this->get_param((string)$offset);
        }

        public function offsetSet($offset, $value): void {}
        public function offsetUnset($offset): void {}
    }

    class MockWpdb {
        public string $prefix = 'wp_';
        public function prepare(string $query, ...$args): string {
            return vsprintf(str_replace('%d', '%d', str_replace('%s', "'%s'", $query)), $args);
        }
        public function get_results(string $query, $output = 'ARRAY_A'): array {
            return [];
        }
    }
    $GLOBALS['wpdb'] = new MockWpdb();
}

namespace Weact {
    const ARRAY_A = 'ARRAY_A';

    class ImageProcessor {
        public const LIMIT = 20971520;
    }

    class Conflict extends \RuntimeException {}

    class Policy {
        public static function canRead(string $role, array $row): bool { return true; }
        public static function isPublic(array $row): bool { return true; }
        public static function previewProjection(string $role, array $row): array { return $row; }
    }

    class Storage {}

    class Contents {
        public static ?string $lastGetUuid = null;
        public function __construct($wpdb) {}
        public function publicGet(string $uuid): ?array {
            self::$lastGetUuid = $uuid;
            return ['uuid' => $uuid, 'title' => 'Sample'];
        }
        public function publicList(int $limit): array {
            return [];
        }
    }

    class Repository {
        public static ?string $lastGetUuid = null;
        public static ?array $lastSaveInput = null;
        public static bool $manageListCalled = false;
        public function __construct($wpdb) {}
        public function get(string $uuid): ?array {
            self::$lastGetUuid = $uuid;
            return ['id' => 1, 'public_id' => $uuid, 'name' => 'Animal ' . $uuid, 'is_public' => 1];
        }
        public function save(array $input, string $role, string $actor, ?int $version, string $reason): array {
            self::$lastSaveInput = $input;
            return ['public_id' => $input['public_id'] ?? 'created-uuid', 'name' => $input['name'] ?? ''];
        }
        public function publicAnimal(array $row): array {
            return $row;
        }
        public function manageList(string $role, array $params): array {
            self::$manageListCalled = true;
            return [];
        }
        public function publicList(array $params): array {
            return [];
        }
        public function videos(array $row): array {
            return [];
        }
    }

    class Media {
        public static ?string $lastProcessAsset = null;
        public static ?string $lastApproveAsset = null;
        public static ?string $lastGalleryOwner = null;
        public static ?array $lastPreviewParams = null;
        public static ?array $lastServeParams = null;
        public function __construct($wpdb, $storage) {}
        public function manageGallery(array $row, string $role): array { return []; }
        public function pendingUploads(string $publicId, string $role, string $actor): array { return []; }
        public function process(string $asset, string $role, string $actor): array {
            self::$lastProcessAsset = $asset;
            return ['asset' => $asset];
        }
        public function approveRights(string $asset, string $status, string $evidence, string $role, string $actor): array {
            self::$lastApproveAsset = $asset;
            return ['asset' => $asset];
        }
        public function setGallery(string $owner, array $photos, string $role, string $actor, int $expected_version): array {
            self::$lastGalleryOwner = $owner;
            return ['owner' => $owner, 'photos' => $photos];
        }
        public function previewServe(string $owner, string $asset, string $variant, int $version, int $revision, string $role, string $actor): array {
            self::$lastPreviewParams = compact('owner', 'asset', 'variant', 'version', 'revision');
            return ['bytes' => 'RIFF....WEBP'];
        }
        public function serve(string $owner, string $asset, string $variant, int $version, int $revision, ?string $digest = null): array {
            self::$lastServeParams = compact('owner', 'asset', 'variant', 'version', 'revision', 'digest');
            return ['bytes' => 'RIFF....WEBP', 'cache_status' => 'HIT', 'etag' => 'abc'];
        }
        public static function summary(array $asset): array {
            return ['asset_id' => $asset['asset'] ?? ''];
        }
    }
}

namespace {
    require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/RestApi.php';

    \Weact\RestApi::register();

    global $registeredRoutes;
    $assertions = 0;
    function verify(bool $condition, string $message): void {
        global $assertions;
        $assertions++;
        if (!$condition) {
            throw new RuntimeException("Assertion failed: {$message}");
        }
    }

    // =========================================================================
    // 1. Baseline: Public Media route already enforces URL path identity
    // =========================================================================
    $publicMediaRoute = 'GET /media/animal/(?P<owner>[0-9a-f-]{36})/(?P<revision>[0-9]+)/(?P<asset>[0-9a-f-]{36})/v(?P<version>[0-9]+)/(?:(?P<digest>[0-9a-f]{64})/)?(?P<variant>card_320|card_640|detail_960|detail_1600)\.webp';
    verify(isset($registeredRoutes[$publicMediaRoute]), 'Public media route must be registered');

    $reqPublicMedia = new WP_REST_Request('GET', '/weact/v1/media/animal/...');
    $reqPublicMedia->set_url_params([
        'owner' => '11111111-1111-4000-8000-000000000001',
        'revision' => '1',
        'asset' => 'aaaaaaaa-aaaa-4000-8000-000000000001',
        'version' => '1',
        'variant' => 'card_320',
        'digest' => null,
    ]);
    $reqPublicMedia->set_query_params([
        'owner' => '99999999-9999-4000-8000-000000000009',
        'revision' => '99',
        'asset' => 'ffffffff-ffff-4000-8000-000000000009',
        'version' => '99',
        'variant' => 'detail_1600',
    ]);
    $cb = $registeredRoutes[$publicMediaRoute];
    $cb($reqPublicMedia);
    verify(\Weact\Media::$lastServeParams['owner'] === '11111111-1111-4000-8000-000000000001', 'Public media selects PATH owner');
    verify(\Weact\Media::$lastServeParams['asset'] === 'aaaaaaaa-aaaa-4000-8000-000000000001', 'Public media selects PATH asset');
    verify(\Weact\Media::$lastServeParams['variant'] === 'card_320', 'Public media selects PATH variant');
    verify(\Weact\Media::$lastServeParams['version'] === 1, 'Public media selects PATH version');
    verify(\Weact\Media::$lastServeParams['revision'] === 1, 'Public media selects PATH revision');

    // =========================================================================
    // 2. Remaining GET Routes Identity Enforcement
    // =========================================================================

    // 2.1 GET /contents/{uuid}
    $contentsRoute = 'GET /contents/(?P<uuid>[0-9a-fA-F-]{36})';
    verify(isset($registeredRoutes[$contentsRoute]), 'Contents detail route must be registered');
    $reqContents = new WP_REST_Request('GET', '/weact/v1/contents/11111111-1111-4000-8000-000000000001');
    $reqContents->set_url_params(['uuid' => '11111111-1111-4000-8000-000000000001']);
    $reqContents->set_query_params(['uuid' => '99999999-9999-4000-8000-000000000009']);
    \Weact\Contents::$lastGetUuid = null;
    $cbContents = $registeredRoutes[$contentsRoute];
    $cbContents($reqContents);
    verify(\Weact\Contents::$lastGetUuid === '11111111-1111-4000-8000-000000000001', 'Contents publicGet must use URL path parameter, not spoofed query');

    // 2.2 GET /animals/{uuid}
    $animalsPublicRoute = 'GET /animals/(?P<uuid>[0-9a-fA-F-]{36})';
    verify(isset($registeredRoutes[$animalsPublicRoute]), 'Animals public detail route must be registered');
    $reqAnimalPublic = new WP_REST_Request('GET', '/weact/v1/animals/22222222-2222-4000-8000-000000000002');
    $reqAnimalPublic->set_url_params(['uuid' => '22222222-2222-4000-8000-000000000002']);
    $reqAnimalPublic->set_query_params(['uuid' => '99999999-9999-4000-8000-000000000009']);
    \Weact\Repository::$lastGetUuid = null;
    $cbAnimalPublic = $registeredRoutes[$animalsPublicRoute];
    $cbAnimalPublic($reqAnimalPublic);
    verify(\Weact\Repository::$lastGetUuid === '22222222-2222-4000-8000-000000000002', 'Animals public detail must use URL path parameter, not spoofed query');

    // 2.3 GET /manage/animals/{uuid}
    $animalsManageRoute = 'GET /manage/animals(?:/(?P<uuid>[0-9a-fA-F-]{36}))?';
    verify(isset($registeredRoutes[$animalsManageRoute]), 'Animals manage route must be registered');
    $reqAnimalManage = new WP_REST_Request('GET', '/weact/v1/manage/animals/33333333-3333-4000-8000-000000000003');
    $reqAnimalManage->set_url_params(['uuid' => '33333333-3333-4000-8000-000000000003']);
    $reqAnimalManage->set_query_params(['uuid' => '99999999-9999-4000-8000-000000000009']);
    \Weact\Repository::$lastGetUuid = null;
    $cbAnimalManage = $registeredRoutes[$animalsManageRoute];
    $cbAnimalManage($reqAnimalManage);
    verify(\Weact\Repository::$lastGetUuid === '33333333-3333-4000-8000-000000000003', 'Animals manage detail must use URL path parameter, not spoofed query');

    // 2.4 GET /manage/animals (list mode) with spoofed query uuid: absent path uuid MUST invoke manageList, NOT detail get()
    $reqAnimalList = new WP_REST_Request('GET', '/weact/v1/manage/animals');
    $reqAnimalList->set_url_params([]);
    $reqAnimalList->set_query_params(['uuid' => '99999999-9999-4000-8000-000000000009']);
    \Weact\Repository::$lastGetUuid = null;
    \Weact\Repository::$manageListCalled = false;
    $cbAnimalManage($reqAnimalList);
    verify(\Weact\Repository::$manageListCalled === true, 'Manage animals without path uuid must call manageList even if query has spoofed uuid');
    verify(\Weact\Repository::$lastGetUuid === null, 'Manage animals without path uuid must not call single animal get');

    // 2.5 GET /manage/animals/{uuid}/preview
    $animalPreviewRoute = 'GET /manage/animals/(?P<uuid>[0-9a-fA-F-]{36})/preview';
    verify(isset($registeredRoutes[$animalPreviewRoute]), 'Animal manage preview route must be registered');
    $reqAnimalPreview = new WP_REST_Request('GET', '/weact/v1/manage/animals/44444444-4444-4000-8000-000000000004/preview');
    $reqAnimalPreview->set_url_params(['uuid' => '44444444-4444-4000-8000-000000000004']);
    $reqAnimalPreview->set_query_params(['uuid' => '99999999-9999-4000-8000-000000000009']);
    \Weact\Repository::$lastGetUuid = null;
    $cbAnimalPreview = $registeredRoutes[$animalPreviewRoute];
    $cbAnimalPreview($reqAnimalPreview);
    verify(\Weact\Repository::$lastGetUuid === '44444444-4444-4000-8000-000000000004', 'Animal manage preview must use URL path parameter, not spoofed query');

    // 2.6 GET /manage/animals/{owner}/history
    $historyRoute = 'GET /manage/animals/(?P<owner>[0-9a-f-]{36})/history';
    verify(isset($registeredRoutes[$historyRoute]), 'Animals history route must be registered');
    $reqHistory = new WP_REST_Request('GET', '/weact/v1/manage/animals/aaaaaaa1-aaaa-4000-8000-00000000000a/history');
    $reqHistory->set_url_params(['owner' => 'aaaaaaa1-aaaa-4000-8000-00000000000a']);
    $reqHistory->set_query_params(['owner' => '99999999-9999-4000-8000-000000000009']);
    \Weact\Repository::$lastGetUuid = null;
    $cbHistory = $registeredRoutes[$historyRoute];
    $cbHistory($reqHistory);
    verify(\Weact\Repository::$lastGetUuid === 'aaaaaaa1-aaaa-4000-8000-00000000000a', 'Animal history must use URL path owner, not spoofed query');

    // 2.7 GET /manage/preview-media/{owner}/{revision}/{asset}/v{version}/{variant}.webp
    $previewMediaRoute = 'GET /manage/preview-media/(?P<owner>[0-9a-f-]{36})/(?P<revision>[0-9]+)/(?P<asset>[0-9a-f-]{36})/v(?P<version>[0-9]+)/(?P<variant>card_320|card_640|detail_960|detail_1600)\.webp';
    verify(isset($registeredRoutes[$previewMediaRoute]), 'Manage preview media route must be registered');
    $reqPreviewMedia = new WP_REST_Request('GET', '/weact/v1/manage/preview-media/...');
    $reqPreviewMedia->set_url_params([
        'owner' => 'bbbbbbb1-bbbb-4000-8000-00000000000b',
        'revision' => '2',
        'asset' => 'bbbbbbb2-bbbb-4000-8000-00000000000b',
        'version' => '3',
        'variant' => 'card_320',
    ]);
    $reqPreviewMedia->set_query_params([
        'owner' => '99999999-9999-4000-8000-000000000009',
        'revision' => '99',
        'asset' => 'ffffffff-ffff-4000-8000-000000000009',
        'version' => '99',
        'variant' => 'detail_1600',
    ]);
    \Weact\Media::$lastPreviewParams = null;
    $cbPreviewMedia = $registeredRoutes[$previewMediaRoute];
    $cbPreviewMedia($reqPreviewMedia);
    verify(\Weact\Media::$lastPreviewParams['owner'] === 'bbbbbbb1-bbbb-4000-8000-00000000000b', 'Preview media selects PATH owner');
    verify(\Weact\Media::$lastPreviewParams['asset'] === 'bbbbbbb2-bbbb-4000-8000-00000000000b', 'Preview media selects PATH asset');
    verify(\Weact\Media::$lastPreviewParams['revision'] === 2, 'Preview media selects PATH revision');
    verify(\Weact\Media::$lastPreviewParams['version'] === 3, 'Preview media selects PATH version');
    verify(\Weact\Media::$lastPreviewParams['variant'] === 'card_320', 'Preview media selects PATH variant');

    // =========================================================================
    // 3. POST / PUT State Modification Routes Identity Enforcement
    // =========================================================================

    // 3.1 POST /manage/animals: CREATE route (absent path uuid means create even spoofed body/query)
    $postAnimalRoute = 'POST /manage/animals(?:/(?P<uuid>[0-9a-fA-F-]{36}))?';
    verify(isset($registeredRoutes[$postAnimalRoute]), 'Manage animals POST route must be registered');
    $reqCreateAnimal = new WP_REST_Request('POST', '/weact/v1/manage/animals');
    $reqCreateAnimal->set_url_params([]);
    $reqCreateAnimal->set_json_params([
        'animal' => ['name' => 'New Pup'],
        'uuid' => 'victim-0000-4000-8000-000000000001',
    ]);
    $reqCreateAnimal->set_query_params(['uuid' => 'victim-0000-4000-8000-000000000001']);
    \Weact\Repository::$lastSaveInput = null;
    $cbPostAnimal = $registeredRoutes[$postAnimalRoute];
    $cbPostAnimal($reqCreateAnimal);
    verify(
        !isset(\Weact\Repository::$lastSaveInput['public_id']),
        'CREATE route (absent path uuid) must NEVER set public_id from spoofed body or query'
    );

    // 3.2 POST /manage/animals/{uuid}: UPDATE route (mismatched body/query selects PATH)
    $reqUpdateAnimal = new WP_REST_Request('POST', '/weact/v1/manage/animals/55555555-5555-4000-8000-000000000005');
    $reqUpdateAnimal->set_url_params(['uuid' => '55555555-5555-4000-8000-000000000005']);
    $reqUpdateAnimal->set_json_params([
        'animal' => ['name' => 'Updated Dog'],
        'uuid' => 'spoofed-9999-4000-8000-000000000009',
    ]);
    $reqUpdateAnimal->set_query_params(['uuid' => 'spoofed-9999-4000-8000-000000000009']);
    \Weact\Repository::$lastSaveInput = null;
    $cbPostAnimal($reqUpdateAnimal);
    verify(
        (\Weact\Repository::$lastSaveInput['public_id'] ?? null) === '55555555-5555-4000-8000-000000000005',
        'UPDATE route must select PATH uuid, ignoring spoofed body or query uuid'
    );

    // 3.3 POST /manage/animals/{uuid}: UPDATE route with empty body uuid cannot turn update into create
    $reqEmptySpoof = new WP_REST_Request('POST', '/weact/v1/manage/animals/55555555-5555-4000-8000-000000000005');
    $reqEmptySpoof->set_url_params(['uuid' => '55555555-5555-4000-8000-000000000005']);
    $reqEmptySpoof->set_json_params([
        'animal' => ['name' => 'Updated Dog'],
        'uuid' => '',
    ]);
    \Weact\Repository::$lastSaveInput = null;
    $cbPostAnimal($reqEmptySpoof);
    verify(
        (\Weact\Repository::$lastSaveInput['public_id'] ?? null) === '55555555-5555-4000-8000-000000000005',
        'Empty body uuid spoof cannot turn route update into create'
    );

    // 3.4 POST /manage/media/{asset}/process
    $mediaProcessRoute = 'POST /manage/media/(?P<asset>[0-9a-f-]{36})/process';
    verify(isset($registeredRoutes[$mediaProcessRoute]), 'Media process route must be registered');
    $reqProcess = new WP_REST_Request('POST', '/weact/v1/manage/media/66666666-6666-4000-8000-000000000006/process');
    $reqProcess->set_url_params(['asset' => '66666666-6666-4000-8000-000000000006']);
    $reqProcess->set_query_params(['asset' => '99999999-9999-4000-8000-000000000009']);
    $reqProcess->set_json_params(['asset' => '99999999-9999-4000-8000-000000000009']);
    \Weact\Media::$lastProcessAsset = null;
    $cbProcess = $registeredRoutes[$mediaProcessRoute];
    $cbProcess($reqProcess);
    verify(
        \Weact\Media::$lastProcessAsset === '66666666-6666-4000-8000-000000000006',
        'Media process must select PATH asset, ignoring query/body spoof'
    );

    // 3.5 POST /manage/media/{asset}/rights
    $mediaRightsRoute = 'POST /manage/media/(?P<asset>[0-9a-f-]{36})/rights';
    verify(isset($registeredRoutes[$mediaRightsRoute]), 'Media rights route must be registered');
    $reqRights = new WP_REST_Request('POST', '/weact/v1/manage/media/77777777-7777-4000-8000-000000000007/rights');
    $reqRights->set_url_params(['asset' => '77777777-7777-4000-8000-000000000007']);
    $reqRights->set_json_params([
        'asset' => '99999999-9999-4000-8000-000000000009',
        'status' => 'authorized',
        'evidence' => 'written permission',
    ]);
    \Weact\Media::$lastApproveAsset = null;
    $cbRights = $registeredRoutes[$mediaRightsRoute];
    $cbRights($reqRights);
    verify(
        \Weact\Media::$lastApproveAsset === '77777777-7777-4000-8000-000000000007',
        'Media rights approval must select PATH asset, ignoring body spoof'
    );

    // 3.6 PUT /manage/animals/{owner}/gallery
    $galleryRoute = 'PUT /manage/animals/(?P<owner>[0-9a-f-]{36})/gallery';
    verify(isset($registeredRoutes[$galleryRoute]), 'Gallery route must be registered');
    $reqGallery = new WP_REST_Request('PUT', '/weact/v1/manage/animals/88888888-8888-4000-8000-000000000008/gallery');
    $reqGallery->set_url_params(['owner' => '88888888-8888-4000-8000-000000000008']);
    $reqGallery->set_json_params([
        'owner' => '99999999-9999-4000-8000-000000000009',
        'photos' => [],
        'expected_version' => 1,
    ]);
    \Weact\Media::$lastGalleryOwner = null;
    $cbGallery = $registeredRoutes[$galleryRoute];
    $cbGallery($reqGallery);
    verify(
        \Weact\Media::$lastGalleryOwner === '88888888-8888-4000-8000-000000000008',
        'Gallery update must select PATH owner, ignoring body spoof'
    );

    // =========================================================================
    // 4. Static Contract: Upload route resolves owner from get_url_params
    // =========================================================================
    $uploadRoute = 'POST /manage/uploads/(?P<owner>[0-9a-f-]{36})';
    verify(isset($registeredRoutes[$uploadRoute]), 'Upload route must be registered');
    $refUpload = new ReflectionFunction($registeredRoutes[$uploadRoute]);
    $uploadFile = $refUpload->getFileName();
    $uploadLines = array_slice(file($uploadFile), $refUpload->getStartLine() - 1, $refUpload->getEndLine() - $refUpload->getStartLine() + 1);
    $uploadSource = implode('', $uploadLines);
    verify(
        str_contains($uploadSource, 'get_url_params'),
        'Upload callback must resolve owner from get_url_params path capture'
    );

    echo "{$assertions} rest route identity contract assertions passed\n";
}
