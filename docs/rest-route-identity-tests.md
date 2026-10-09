# REST Route Identity 단위 계약 테스트 명세서 (Plane #20 / CP22 TDD)

## 1. 개요 및 보안 배경

- **목적**: `Weact\RestApi` 클래스에 등록된 REST 엔드포인트에서 URL 경로 캡처 파라미터(`get_url_params()`)가 쿼리 파라미터나 JSON 요청 본문에 의해 오염/변조(Parameter Poisoning / Identity Spoofing)되지 않도록 보장하는 오프라인 순수 TDD 계약 테스트 스위트 정의.
- **취약점 배경**:
  - WordPress의 `WP_REST_Request`는 `get_param()` 및 `ArrayAccess`(`$request[...]`) 호출 시 URL 경로 파라미터와 쿼리 스트링, JSON 요청 본문을 병합합니다.
  - 라우트 콜백이 `$request['uuid']` 또는 `$request['owner']` 등을 직접 참조하면, 악의적인 공격자가 전달한 쿼리 파라미터(`?uuid=...`)나 JSON 본문 필드(`{"uuid": "..."}`)가 URL 경로의 정체성(Identity)을 덮어쓰거나, 생성 라우트를 수정 라우트로 둔갑시키거나(또는 역으로 변조) 할 수 있습니다.
- **해결 방안 및 선행 조치**:
  - 공개 미디어 엔드포인트(`/weact/v1/media/animal/...`)는 이미 `$request->get_url_params()`를 직접 참조하도록 수정되어 안전성이 확보되어 있습니다(베이스라인 통과).
  - 본 계약 테스트는 나머지 모든 엔드포인트(Contents, Animals 공개/관리 GET, Animals POST 생성/수정, 미디어 처리/권한 승인, 갤러리 수정, 변경 이력, 프리뷰 미디어, 업로드 정적 계약)에 대해 URL 경로 정체성 강제 규칙을 검증합니다.
- **테스트 환경**:
  - 도커 고정 런타임: `wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a`
  - 격리 옵션: `--network none`, `-v $(pwd):/app:ro -w /app` (DB/S3/네트워크 완전 무의존)
  - PHP 단위 테스트 파일: `tests/php/rest-route-identity.php`
  - 파이썬 단독 러너: `tests/test_rest_route_identity.py`
  - 모의 환경 파라미터: 실질적인 운영 권한(`operator`/`admin`), `ImageProcessor::LIMIT = 20971520` (20MiB), 권한 상태 `authorized` (실제 허용 상태)

> [!IMPORTANT]
> **권한 인가(Authorization) 모의 및 검증 범위 한계**:
> 본 테스트 스위트는 URL 경로 파라미터 정체성(Path Parameter Identity) 격리를 오프라인 순수 단위에서 검증하기 위해 운영자 역할(`operator`)과 capability를 인메모리 스텁으로 모의(mock)하여 콜백을 실행합니다. 본 테스트는 권한 검사 로직 자체를 대체하거나 권한 우회(Authorization Bypass) 여부를 증명/판정하는 것이 아닙니다. 실제 스테이징 환경의 엔드투엔드 API 권한 및 HTTP 계층 커버리지는 root가 전체 CP21 회귀 완료 후 별도 러너를 통해 병행 검증합니다.

---

## 2. 단위 계약 명세 및 검증 항목 (총 36개 단언)

### 2.1 베이스라인 검증 (공개 미디어 라우트)
- **대상**: `GET /media/animal/(?P<owner>[0-9a-f-]{36})/...`
- **검증**: URL 경로 파라미터(`owner`, `revision`, `asset`, `version`, `variant`)와 쿼리 스트링에 전달된 스푸핑 값이 불일치할 때, 반드시 URL 경로 값이 `Media::serve()`에 전달됨을 확인 (현재 구현에서도 통과).

### 2.2 GET 엔드포인트 경로 정체성 강제
1. **`GET /contents/(?P<uuid>[0-9a-fA-F-]{36})`**:
   - 쿼리 `?uuid=spoofed`가 주어져도 `Contents::publicGet()`은 반드시 URL 경로의 `uuid`로 호출되어야 함.
2. **`GET /animals/(?P<uuid>[0-9a-fA-F-]{36})`**:
   - 쿼리 `?uuid=spoofed`가 주어져도 `Repository::get()`은 반드시 URL 경로의 `uuid`로 호출되어야 함.
3. **`GET /manage/animals(?:/(?P<uuid>[0-9a-fA-F-]{36}))?` (상세)**:
   - 쿼리 `?uuid=spoofed`가 주어져도 `Repository::get()`은 반드시 URL 경로의 `uuid`로 호출되어야 함.
4. **`GET /manage/animals` (목록 모드)**:
   - URL 경로에 `uuid`가 없는 목록 요청의 경우, 쿼리에 `?uuid=spoofed`가 포함되어 있더라도 단일 상세 `get()`을 호출하지 않고 `Repository::manageList()`를 호출해야 함.
5. **`GET /manage/animals/(?P<uuid>[0-9a-fA-F-]{36})/preview`**:
   - 쿼리 `?uuid=spoofed`가 주어져도 `Repository::get()`은 반드시 URL 경로의 `uuid`로 호출되어야 함.
6. **`GET /manage/animals/(?P<owner>[0-9a-f-]{36})/history`**:
   - 쿼리 `?owner=spoofed`가 주어져도 `Repository::get()`은 반드시 URL 경로의 `owner`로 호출되어야 함.
7. **`GET /manage/preview-media/(?P<owner>...)/(?P<revision>...)/(?P<asset>...)/v(?P<version>...)/(?P<variant>...).webp`**:
   - 쿼리 스트링의 스푸핑 파라미터가 URL 경로의 `owner`, `revision`, `asset`, `version`, `variant`를 덮어쓰지 못함을 검증.

### 2.3 POST / PUT 상태 변경 엔드포인트 정체성 강제
1. **`POST /manage/animals` (생성 엔드포인트)**:
   - URL 경로에 `uuid`가 없는 경우, 본문이나 쿼리에 `{"uuid": "victim-id"}`가 전달되더라도 `public_id`가 절대 설정되지 않아야 함 (`public_id` 누락 유지 -> 신규 생성 보장).
2. **`POST /manage/animals/{uuid}` (수정 엔드포인트)**:
   - 본문/쿼리에 다른 `uuid`가 전달되더라도 무조건 URL 경로의 `uuid`가 저장 객체의 `public_id`로 선택되어야 함.
3. **`POST /manage/animals/{uuid}` (빈 본문 uuid 스푸핑)**:
   - 본문에 `{"uuid": ""}`가 전달되더라도 수정을 생성으로 변조할 수 없으며 URL 경로의 `uuid`가 보존되어야 함.
4. **`POST /manage/media/(?P<asset>[0-9a-f-]{36})/process`**:
   - 본문/쿼리의 `asset` 필드가 URL 경로의 `asset`을 덮어쓰지 못하고 경로의 `asset`으로 `Media::process()`가 호출되어야 함.
5. **`POST /manage/media/(?P<asset>[0-9a-f-]{36})/rights`**:
   - 본문/쿼리의 `asset` 필드가 URL 경로의 `asset`을 덮어쓰지 못하고 경로의 `asset`으로 `Media::approveRights()`가 호출되어야 함.
6. **`PUT /manage/animals/(?P<owner>[0-9a-f-]{36})/gallery`**:
   - 본문/쿼리의 `owner` 필드가 URL 경로의 `owner`를 덮어쓰지 못하고 경로의 `owner`로 `Media::setGallery()`가 호출되어야 함.

### 2.4 업로드 라우트 정적 계약 (`POST /manage/uploads/(?P<owner>[0-9a-f-]{36})`)
- CLI 단위 테스트 환경에서는 PHP 내장 `is_uploaded_file()` 제약으로 인해 런타임 콜백 실행이 제한되므로, 리플렉션을 통해 콜백 구현이 머지된 요청 파라미터가 아닌 `$request->get_url_params()`로부터 `owner`를 추출하는지 소스 코드 계약을 정적 검증.

---

## 3. 실행 결과 및 검증 증거

### 3.1 초기 코어 실행 결과 (RED 검증 증거)
Root의 코어 수정 전, `RestApi.php`가 `$request[...]`를 직접 참조하던 시점에 계약 테스트를 실행하여 예상대로 RED 실패가 발생함을 확인하였습니다.
```text
[09-Oct-2026 00:09:16 UTC] PHP Fatal error:  Uncaught RuntimeException: Assertion failed: Contents publicGet must use URL path parameter, not spoofed query in /app/tests/php/rest-route-identity.php:245
Exit code: 255
```

### 3.2 코어 반영 및 최종 순수 실행 결과 (GREEN 완료)
Root가 CP22 코어 배선(모든 잔여 라우트에 대해 `get_url_params()` 강제)을 완료하고 테스트 스텁의 `ARRAY_A` 상수를 보정한 후, 전체 36개 계약 단언이 정상 GREEN으로 통과했습니다.

#### Docker PHP 러너 실행 결과
```bash
docker run --rm --network none --entrypoint php -v $(pwd):/app:ro -w /app \
  wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a \
  tests/php/rest-route-identity.php
```
**출력**:
```text
36 rest route identity contract assertions passed
```

#### 파이썬 단위 테스트 스위트 실행 결과
```bash
python3 -m unittest -v tests/test_rest_route_identity.py
```
**출력**:
```text
test_rest_route_identity_contract (tests.test_rest_route_identity.RestRouteIdentityContractTests.test_rest_route_identity_contract) ... ok

----------------------------------------------------------------------
Ran 1 test in 0.231s

OK
```

---

## 4. 격리 및 의존성 규칙 준수

1. **외부 의존성 완전 배제**:
   - MySQL DB, AWS S3/MinIO, 외부 네트워크 연결 없이 인메모리 스텁 및 모의 객체로만 구성.
2. **테스트 디스커버리 오염 방지**:
   - `tests/test_rest_route_identity.py`는 `DomainTests`를 직접 상속하지 않고 `import test_domain`을 통해 정적 메서드 `run_php()`만 위임 호출.
3. **코어 코드 수정 동결 유지**:
   - root의 CP21 전체 회귀 완료 및 알림 전까지 `RestApi.php`를 포함한 코어 파일, 스테이징, 커밋, 서비스 재시작 일체 금지.
