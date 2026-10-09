# Next.js 커스텀 CMS 전환을 위한 데이터 구조·DDL·ID/관계·정본 조사 보고서

- **문서 식별자**: `DOC-NEXT-CMS-INVENTORY-01` (Rev 3 - Root Stage 실측 센서스 및 분류 체계 반영)
- **관련 Plane 이슈**: M10 / WK158999-51 (`f412374a-e268-489c-b1bb-f305cd4773ed`)
- **작성일자**: 2026-10-09
- **작성 목적**: Next.js 기반 커스텀 CMS 전환에 따른 기존 MariaDB 스키마, WordPress 정본 및 `contents` 읽기 모델, 개체/콘텐츠/미디어 UUID 체계, 분류·작성자·URL 보존 기준선 및 Stage 실측치 정의

---

## 1. 개요 및 전환 원칙 (Executive Summary)

사용자 요청에 따라 WordPress 기반 관리자 화면을 **Next.js 기반 커스텀 CMS**로 전환하는 작업을 착수합니다. 본 문서는 G0 조사·설계 단계의 기준 문서이며, **Root의 직렬 실행을 통해 실제 Stage 환경의 데이터 센서스가 성공적으로 검증 완료**되었습니다.

> [!IMPORTANT]
> **거버넌스 및 보존 범위 원칙**:
> 본 검증은 Stage 실측 센서스 기준선 확정 릴리스일 뿐이며, **전체 데이터 보존 완료를 주장하지 않습니다**.
> 고객 원문 전수 본문·사진·메타와 원천 수집 파일의 차이는 다음 단계에서 대조합니다. 수집 관찰 건수를 실제 DB 이전 건수로 사용하지 않습니다.

### 핵심 전환 원칙
1. **DB 엔진 및 DDL 보존**: MariaDB 11.4 / InnoDB 테이블 구조와 외래키(FK), 제약조건(CHECK/UNIQUE)을 그대로 유지하며, 불필요한 스키마 전면 변경을 하지 않습니다.
2. **실측 기준선과 CP49 Tombstone 분리**:
   - 구조 동물: 실측 총 310건 중 **155건 active(`published`, `deleted_at IS NULL`)** vs **155건 CP49 tombstone(`hidden`, `deleted_at IS NOT NULL`, `version = 2`)**.
   - 콘텐츠: 655건의 발행 소식 외에 **3건의 CP49 tombstone 합성 시드(`synthetic-content-seed`, `hidden`, `deleted_at IS NOT NULL`)**가 실측에서 상태와 삭제 시각으로 구분됨.
3. **독립 미디어 체계 인정 (100% 일치 가정 배제)**:
   - 도메인 개체 미디어(`media_assets.public_id`, 1,012건)와 WordPress 업로드 미디어(`_weact_cms_media` manifest UUID, 1,196건 attachment)는 별개의 ID 생성 및 라이프사이클을 갖는 독립 시스템입니다.
4. **기존 Canonical URL과 신규 제안 URL 명확한 구분**:
   - 현재 실제 운영 중인 정본 URL은 **쿼리 파라미터 기반**(`/?animal={UUID}`, `/?content={UUID}`, `/?view={key}`)입니다.
   - 계층형 클린 URL(`/animals/:slug`, `/stories/:uuid`, `/:slug`)은 Next.js 전환 시의 **신규 라우팅 제안(미채택 제안)**입니다.
5. **개인정보 및 기밀 절대 보호 (Fail-Closed)**:
   - 모든 조사 문서, 픽스처, 센서스 스크립트 에러 메시지에 비밀번호, 세션 토큰, PII(개인식별정보), Raw SQL을 절대 노출하지 않습니다.
   - DB 쿼리가 `null` 또는 `false`를 반환할 경우 `last_error` 빈값 여부와 무관하게 즉시 fail-closed 처리합니다.

---

## 2. 데이터베이스 스키마 및 테이블 인벤토리 (Database DDL Inventory)

현재 스테이징 환경은 `weactnew_` 접두사를 사용하며, **16개 커스텀 도메인 테이블**과 **WordPress 네이티브 테이블**이 공존하고 있습니다.

### 2.1 커스텀 도메인 테이블 (16개 테이블, 접두사: `weactnew_weact_`)

| 테이블명 (`weact_`) | 주 키 (PK) | 고유 식별자 / 제약 | Stage 실측 (Verified Live) 상태 |
|---|---|---|---|
| `species` | `id` (BIGINT) | `code` (VARCHAR UNIQUE) | 동물 종 코드 (`dog`, `cat`, `rabbit`, `goat`, `unknown`) 및 한글 라벨. |
| `animals` | `id` (BIGINT) | `public_id` (UUID 식별자 / UNIQUE), `slug` (VARCHAR UNIQUE) | 총 310건: **155건 active(`published`)** + **155건 CP49 tombstone(`hidden`, `deleted_at IS NOT NULL`)**. |
| `animal_state_events` | `id` (BIGINT) | FK `animals(id)`, `occurred_at` | 개체 상태 변경 감사 로그 (축: `protection`, `adoption`, `application`, `publication`). |
| `content_categories` | `id` (BIGINT) | `code` (VARCHAR UNIQUE) | 콘텐츠 분류 체계 (계층 구조 지원). |
| `contents` | `id` (BIGINT) | `public_id` (UUID 식별자 / UNIQUE), `slug` (VARCHAR UNIQUE) | 총 658건: **발행 소식 655건 (`published`)** + **3건 CP49 tombstone(`synthetic-content-seed`, `deleted_at IS NOT NULL`, `hidden`)**. |
| `animal_content` | `(animal_id, content_id, relation)` | 복합 PK, FK `animals`, FK `contents` | 개체와 게시글 간 관계 (`rescue`, `update`, `adoption_review`). |
| `media_assets` | `id` (BIGINT) | `public_id` (UUID 식별자 / UNIQUE), `original_key` (VARCHAR UNIQUE) | 원본 미디어 자산: 실측 **1,012건** (SHA256, MIME, 바이트수, 규격, 업로드자, 권리상태). |
| `media_variants` | `id` (BIGINT) | `(asset_id, variant, version)` UNIQUE | 파생 WebP 이미지 4종 (`card_320`, `card_640`, `detail_960`, `detail_1600`). |
| `animal_media` | `(animal_id, asset_id)` | 복합 PK, `(animal_id, position)` UNIQUE | 개체 갤러리 사진 순서 및 대체 텍스트(alt), 캡션. |
| `content_media` | `(content_id, asset_id)` | 복합 PK, `(content_id, position)` UNIQUE | 글별 첨부 미디어 (역할: `cover`, `gallery`, `attachment`). |
| `external_links` | `id` (BIGINT) | FK `animals` OR FK `contents` | 외부 링크 (종류: `video`, `donation`, `application`, `related`). |
| `upload_sessions` | `id` (BIGINT) | `public_id` (UUID 식별자 / UNIQUE), `idempotency_key` | 대용량/직접 업로드 세션 추적 테이블. |
| `media_jobs` | `id` (BIGINT) | `idempotency_key` (VARCHAR UNIQUE) | 미디어 비동기 처리 큐 및 파이프라인 실행 이력. |
| `import_batches` | `id` (BIGINT) | `public_id` (UUID 식별자 / UNIQUE), `manifest_sha256` | 수집/이관 배치 실행 영수증 및 매니페스트 해시. |
| `source_records` | `id` (BIGINT) | `(source_system, source_key)` UNIQUE | 구 원천 데이터 매핑 영수증. |
| `redirects` | `id` (BIGINT) | `source_signature` (SHA256 STORED) | 구 사이트 301/410 리디렉션 매핑을 위한 테이블. 현재 DB 행은 **0건**이며, 수집 source URL이 DB 리디렉션으로 등록되었다고 가정하지 않습니다. |

### 2.2 WordPress 네이티브 테이블군 (접두사: `weactnew_`)

- `weactnew_posts`: 관리자가 작성한 소식(`weact_story`: **655건**), 고정 페이지(`weact_page`: **4건**), 미디어(`attachment`: **1,196건**), 리비전(`revision`: **660건**).
- `weactnew_postmeta`: 글 식별자(`_weact_public_id`), 탭 분류(`_weact_board_tab`), 출처 정보(`_weact_source_url`, `_weact_cms_import_source_url`), 콘텐츠 종류(`_weact_content_kind`), 미디어 메타(`_weact_cms_media`), 격리 플래그(`_weact_cms_media_fenced`).
- `weactnew_users` & `weactnew_usermeta`: 관리자 및 운영자 계정 정보.

### 2.3 Stage 실측 센서스 핵심 지표 (Verified Live Census)

Root 직렬 실행을 통해 측정 및 대사 검증된 Live Stage 수치:

| 항목 | 실측 수량 (Live Count) | 대사 대상 (Read Model / Parent) | 상태 일치 및 비고 |
|---|---|---|---|
| WP `weact_story` | 655건 | `weact_contents` 655건 | **655건 100% 상태 일치** (`published`) |
| WP `weact_page` | 4건 | 고정 페이지 | `about`, `volunteer`, `donate`, `stories` |
| WP `revision` | 660건 | 부모 포스트 (`weact_story`, `weact_page`) | 존재 건수 확인; 본문·메타 이관 및 왕복 검증은 후속 작업 |
| WP `attachment` | 1,196건 | `_wp_attached_file`, `_weact_cms_media` | CMS 소식 첨부 미디어 체계 |
| 도메인 `media_assets` | 1,012건 | 개체 갤러리 미디어 체계 | WP 첨부(1,196)와 독립적인 이원화 체계 |
| 합성 Tombstone | 3건 | `synthetic-content-seed` | `deleted_at IS NOT NULL`, `hidden` 격리 |
| 구조 동물 (`animals`) | 310건 | Active 155건 + Tombstone 155건 | Active 155(`published`) / Tombstone 155(`hidden`) |

---

## 3. 정본(Canonical) WP vs 읽기 모델(Read Model) contents 대사 및 게이팅

### 3.1 `Cms::isPublicPost` 공개 게이팅 원칙
WordPress `save_post` 시 `Cms.php::syncPost`가 호출되어 `weactnew_posts`에서 `weactnew_weact_contents`로 투영될 때, 공개 여부는 단순 `post_status === 'publish'`에만 의존하지 않고 다음 엄격한 조건을 모두 만족해야 합니다:
```php
$isPublic = ($post->post_status === 'publish')
    && ($post->post_password === '')
    && preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/D', $post->post_date_gmt)
    && ($post->post_date_gmt <= gmdate('Y-m-d H:i:s'));
```
- **비밀번호 보호 글 (`post_password !== ''`)**: 공개 상태에서 제외되며, `contents.publication_status = 'draft'`로 게이팅.
- **미래 예약 발행 글 (`post_date_gmt > now`)**: 즉시 공개되지 않으며 `contents.publication_status = 'draft'`로 게이팅.
- **휴지통 (`trash`)**: `contents.publication_status = 'archived'`로 변경되고 투영 해제 처리.
- 실측 결과: Stage 상의 655건 모든 `weact_story`가 `isPublicPost` 조건을 충족하여 `contents.publication_status = 'published'`와 100% 일치함을 확인.

### 3.2 식별자 이상 감지 (Meta Anomalies Detection)
센서스 스크립트는 다음 결함 여부를 명시적으로 감지합니다:
1. **동일 글 내 중복 메타 (`duplicate_meta_on_same_post`)**: 하나의 `post_id`에 둘 이상의 `_weact_public_id` 레코드가 존재하는지 검출 (Stage 실측: 0건).
2. **UUID 다중 글 충돌 (`uuid_collision_across_posts`)**: 동일한 UUID 값이 서로 다른 복수의 `post_id`에 할당된 매핑 충돌 검출 (Stage 실측: 0건).

---

## 4. 게시판 탭 분류 메커니즘 (`CmsCategory.php`) 및 실측 분석

### 4.1 `_weact_board_tab` 0건 측정 사유
Stage 실측 초기 센서스에서 `_weact_board_tab` 메타 필드 조회가 0건으로 나타났던 원인은 다음과 같습니다:
- 과거 구 사이트에서 수집·이관(import)된 소식 글들은 `_weact_board_tab` postmeta를 직접 기입하지 않았습니다.
- WordPress CMS 코어(`CmsCategory.php`)는 원천 URL 정규식 패턴과 `_weact_content_kind`를 조합하여 동적으로 카테고리를 판별하는 3계층 구조를 사용합니다.

### 4.2 `CmsCategory` 3계층 판별 계층 및 `fromSource` 재사용
1. **1계층 (명시적 메타)**: `_weact_board_tab` 값이 `rescue`, `animal_updates`, `press`, `notice`, `report` 중 하나일 경우 우선 채택.
2. **2계층 (원천 URL 정규식 매칭 - `Weact\CmsCategory::fromSource` 재사용)**:
   - `_weact_cms_import_source_url`이 비어있을 경우(`""`) `_weact_source_url`로 안전하게 폴백(`?:` 연산자 사용).
   - 프로덕션 `CmsCategory::fromSource` 메서드를 직접 로드/호출하여 엄격한 보안 정규식을 그대로 적용:
     - 엄격한 HTTPS 및 `weactkorea.org` 호스트 검증 (예: `evil.example` 등 비인가 도메인 원천 배제)
     - 정규화된 3대 쿼리 파라미터(`com_board_basic=read_form`, `com_board_idx=[1-9][0-9]*`, `com_board_id=`)의 정확한 순열 매칭 (`idx=0` 거부, `board_id=191` 등 접두사 오탐 배제, 미인가 추가 쿼리 배제)
     - 경로별 매핑:
       - `/base/board/act_read.php` (board `16`) ➔ `rescue` (구조 소식)
       - `/base/board/thehome_read.php` (board `18`) ➔ `animal_updates` (구조 동물 소식)
       - `/base/board/press_read.php` (board `19`) ➔ `press` (언론 보도)
       - `/base/board/news_read.php` (board `7`) ➔ `notice` (공지사항)
       - `/default/board/donateHistory_read.php` (board `8`) ➔ `report` (활동 보고)
3. **3계층 (콘텐츠 종류 폴백)**: URL 매칭 실패 시 `_weact_content_kind`가 `notice`, `report`이면 해당 값, 그 외는 기본값 `rescue`.

센서스 스크립트(`inventory-next-cms.php`)는 프로덕션 코어의 `CmsCategory::fromSource`를 직접 재사용하여 기존 분류 규칙을 재사용하며, 명시적 메타, 콘텐츠 종류, 원천 URL 건수, 그리고 최종 해결 카테고리(`resolved_categories`)를 분리 보고합니다.

---

## 5. 미디어 아키텍처: Animal Media vs WP CmsMedia 체계 분리

미디어는 두 개의 완전히 독립된 서브시스템으로 분리되어 있으며, **100% 동일한 UUID나 매핑을 가정해서는 안 됩니다**.

```
[구조 동물 갤러리 미디어 체계]
  animals (id) ──> animal_media ──> media_assets (public_id: UUID)
                                         └──> media_variants (WebP 4종)

[WordPress CMS 글 미디어 체계]
  weact_story (ID) ──> post_content (블록 HTML 내 wp-image-ID)
                     ──> postmeta: _weact_cms_media (JSON manifest: uuid: UUID)
```

1. **Animal Media (`media_assets`)**:
   - `weactnew_weact_media_assets` 테이블이 정본.
   - 원본 및 WebP 4종 파생이 DB 레코드로 관리됨.
2. **WP CmsMedia (Attachment Postmeta)**:
   - WordPress `attachment` 글의 `_weact_cms_media` postmeta JSON 내에 독자적인 UUID 및 원본/파생 S3 키를 보관.
   - Next.js CMS 전환 시 두 체계의 자산을 혼동하지 않고 독립적으로 참조/소비하도록 설계합니다.

---

## 6. URL 라우팅 및 301 리디렉션 보존 지도

### 6.1 실제 기존 정본 URL (Existing Canonical URLs)
현재 운영 중인 WordPress 테마의 실제 Canonical URL:
- **동물 상세**: `/?animal={UUID}` (또는 `/?animal={ID}`)
- **소식 상세**: `/?content={UUID}`
- **고정 페이지**: `/?view={key}` (`about`, `volunteer`, `donate`, `stories`)

### 6.2 Next.js 신규 라우팅 제안 (미채택 제안, Unadopted Proposal)
Next.js 커스텀 CMS 도입 시 검토 가능한 제안 경로 (미확정):
- **동물 상세**: `/animals/:slug` (fallback `/animals/:uuid`)
- **소식 상세**: `/stories/:uuid`
- **고정 페이지**: `/:slug` (`/about`, `/volunteer`, `/donate`, `/stories`)

> [!NOTE]
> 현재는 기존 정본 쿼리 파라미터 URL(`/?animal=`, `/?content=`, `/?view=`) 유지가 기본 정책이며, Clean URL 도입 및 301 리디렉션은 미채택 제안 상태로 G2 검증 단계 전까지 확정하지 않습니다.

---

## 7. 읽기 전용 센서스 스크립트 명세 (`inventory-next-cms.php`)

### 7.1 실행 및 트랜잭션 무결성
- 격리 수준: `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`
- 읽기 전용 일관 스냅샷: `START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY` (실패 시 weaker transaction fallback을 전면 배제하고 즉시 fail-closed)
- 종료 처리: 항상 `ROLLBACK` 수행 및 반환값 검증 (`$rb === false` 시 abort)
- Fail-Closed 원칙:
  - `get_var()`, `get_results()`, `get_row()`가 `null` 또는 `false`를 반환할 경우 `$wpdb->last_error` 빈값 여부와 무관하게 즉시 fail-closed 처리.
  - 에러 메시지에 Raw SQL, 테이블 쿼리 매개변수, 개인정보 출력을 전면 배제하고 정형화된 컨텍스트 메시지만 전달.

### 7.2 DDL 요약 및 결정론적 체크섬 정규화
- 16개 커스텀 테이블의 `SHOW CREATE TABLE` 문 조회:
  - `Create Table` 필드 누락 또는 공백/빈 문자열 시 즉시 fail-closed 처리.
  - 레코드 삽입/삭제에 따라 가변하는 `AUTO_INCREMENT=[0-9]+` 구문을 사전 정규화(제거)하여 재실행 시에도 불변하는 결정론적 DDL SHA256 다이제스트 산출.
- 엔티티 집합별 불변 키 기반 SHA256 체크섬 산출:
  - `animals_sha256`: `public_id|slug|publication_status|protection_status|adoption_status`
  - `contents_sha256`: `public_id|slug|kind|publication_status|author_ref`
  - `media_assets_sha256`: `public_id|original_sha256|mime_type|processing_status`

---

## 8. 아키텍처 결정 레코드 (ADR)

- **ADR-01**: 기존 MariaDB DDL을 기본 유지. 신규 역사/충돌 기능에 필요한 최소 변경은 G2에서 검토.
- **ADR-02**: M10 단계별 쓰기/읽기 전환 전략 (G1 기존 서비스 어댑터/WP 단일 writer 유지 ➔ G2 검증 후 canonical 전환). Next.js ServerAction MariaDB 직접 연결은 미확정 검토안이며, 실제 원문 hash/계정 및 passkey 조사 후 결정.
- **ADR-03**: Animal Media와 WP CmsMedia의 이원화된 미디어 구조를 각각의 규격대로 분리 보존.
- **ADR-04**: 현재 정본 쿼리 파라미터 URL 체계 유지 (Clean URL 및 301 리디렉션은 미채택 제안 상태로 유지).

---

## 9. Root Stage 직렬 실행 안내

`strict_types` 선언이 포함된 스크립트이므로 WP-CLI에서 `eval-file` 대신 `wp eval "require ..."` 구문으로 직렬 실행합니다:

```bash
docker compose --env-file .env --env-file .env.runtime run --rm -T --no-deps --user 33:33 wpcli wp eval "require '/workspace/scripts/migration/inventory-next-cms.php';"
```

## 10. 현재 검증의 한계와 후속 조사

이 센서스의 SHA256은 명시한 식별자/상태/미디어 해시 필드 집합에 대한 요약입니다.
전체 본문·모든 메타·원본 사진 bytes·리비전·계정/패스키의 완전한 백업 해시가 아닙니다.
WP `attachment` 1,196건 중 CmsMedia manifest는 1,195건이고 fenced 첨부는 1건입니다.
게시/임시저장/비공개/휴지통/리비전별 범위와 현재 건수는 확보했으나,
전체 읽기/쓰기 경로 지도, 필드 대응 및 전수 원문 왕복 검증은 계속 진행 중입니다.
G0 #51을 전체 완료 처리하지 않습니다.

## 11. 인증 원천 추가 실측

2026-10-09 Root의 읽기 전용 조사: MariaDB `11.4.13-MariaDB-ubu2404`.
활성 WP 플러그인은 `relevanssi`와 `weact-core`이며, 계정 역할 집계는 administrator 1,
weact_client 2, weact_operator 1입니다. 계정 이름·이메일·해시·세션 토큰은 기록하지 않습니다.
현재 repo와 활성 WP 플러그인 목록에서 패스키 런타임을 확인하지 못했습니다.
실제 패스키/승인 기기 정책은 별도 조사하며, 기존 계정을 새 개발자 역할로 자동 승격하지 않습니다.

최종 분류 실측: 구조 소식 203, 구조 동물 소식 393, 언론 보도 55, 공지사항 2, 활동 보고 2.
명시적 board_tab은 0개이며 import source URL 646개, legacy source URL 655개입니다.
실제 `CmsCategory::fromSource`를 재사용하여 원천 URL fallback을 적용했습니다.
두 번의 조사에서 16개 정규화 DDL hash와 명시한 identity/status/media checksum이 동일했습니다.
