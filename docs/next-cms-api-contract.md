# Next CMS 공통 API 계약 (G1 읽기 · 구현 정합)

기준: `feat/next-cms` · DTO `apps/cms/src/contracts/cms.ts`
구현 정본: `apps/cms/src/server/source-contract.ts`, `wordpress-source.ts`, `cms-http.ts`, `wp-content/plugins/weact-core/src/CmsBridge.php`
관련 Plane: WK158999-53. 인증·읽기 bridge는 Root 소유. **계정 복제·실제 쓰기 금지.**

읽기 계약과 아래 checkpoint 확장 계약을 함께 따른다. fixture 저장 경로의 최신 범위는 `next-cms-write-paths.md`에 있다. 이 문서의 초기 G1 절은 읽기 경로 기준이다. 이전 초안의 UUID-as-id / home·adopt 포함안은 **폐기**.

## 1. 경로 매핑

| Next (브라우저→Next 서버) | WordPress (Next 서버→원천) |
|---|---|
| `GET /api/cms/workspace` | `GET /wp-json/weact/v1/next-cms/workspace` |
| `GET /api/cms/items` | `GET /wp-json/weact/v1/next-cms/items` |
| `GET /api/cms/detail` | `GET /wp-json/weact/v1/next-cms/detail` |
| (세션 bootstrap, 서버만) | `GET /wp-admin/admin-post.php?action=weact_cms_session` |

- Bridge 활성: 환경 `WEACT_NEXT_CMS_BRIDGE_ENABLED=1`.
- Next 관리 API 응답 헤더: `Cache-Control: private, no-store`, `Vary: Cookie`, `X-Content-Type-Options: nosniff`.
- 인증·origin 검사를 통과한 Mutation(POST 등)은 `WRITE_DISABLED` (503)이며, origin 거부는 403이다. 실제 자료 쓰기는 하지 않는다.

## 2. 세션

1. 브라우저 Cookie → Next `cmsRequest` (Cookie 없으면 즉시 `AUTH_REQUIRED`).
2. Next가 bootstrap `admin-post.php?action=weact_cms_session`에 **동일 logged-in cookie** GET 전달.
3. WP `wp_validate_auth_cookie` 온라인 검증 · 만료·disabled(`_weact_client_disabled`)·capability 실패 시 거부.
4. Bootstrap JSON: `{ actor: { id, label }, restNonce, expiresAt }` — `restNonce`는 **서버 전용**(10자). 브라우저/DTO에 넣지 않음.
5. 이후 REST 호출: Cookie + `X-WP-Nonce: restNonce`.
6. Application Password·클라이언트가 주장하는 actorId·POST bootstrap 없음.

## 3. 지원 resource (9개)

`source-contract.RESOURCE_IDS` / `CmsBridge::catalog()`와 동일:

| id | type | 비고 |
|---|---|---|
| `about` | page | |
| `volunteer` | page | |
| `donate` | page | |
| `stories.intro` | page | `post_name=stories` |
| `stories.rescue` | stories | |
| `stories.animal_updates` | stories | |
| `stories.press` | stories | |
| `stories.notice` | stories | |
| `stories.report` | stories | |

이 WordPress resource 계약의 후속 어댑터는 `home`, 공개 `adopt` 페이지 설정과 donations다.
CP81의 [개체관리 목록·상세](next-cms-animals.md)는 별도 native 권한과 도메인 DTO/API를
사용한다. animals를 이9개 resource나 `wp:N` 계약으로 변환하지 않는다.
목록에 없는 resource → **`FORBIDDEN` (403)** (승인되지 않은·미지원 resource).

## 4. 식별자

| 필드 | 규칙 |
|---|---|
| `id` | 항상 `wp:{양의 native post ID}` (예: `wp:10`). Next detail query도 이 형식 |
| `sourceId` | 동일 native ID 정수 (`10`) |
| `publicId` | UUID 소문자 또는 **`null`**. 미발급 초안(draft 등) 허용 |
| `source` | 현재 읽기 경로 `'wordpress'`만 |
| `resource` | §3 아홉 id 중 하나 |

**PHP bridge detail query:** `id`는 **숫자만** (`id=10`).
**Next `/api/cms/detail`:** `id=wp:10` + **`resource` 필수**. Next 서버가 `wp:` 접두를 제거해 bridge에 전달.

UUID를 path/id로 쓰지 않는다. `publicId`는 공개 링크 조립용.

## 5. `version` 읽기 지문

형식: `sha256:` + 소문자 hex 64자 (`/^sha256:[a-f0-9]{64}$/`).

포함( PHP `serialize` 지문 입력 ):

- native `ID`, `post_type`, `post_name`
- `post_title`, `post_content`(전체 본문), `post_excerpt`
- `post_status`, `post_password`, `post_author`
- `post_date_gmt`, `post_modified_gmt`
- source 관련 meta: `_weact_public_id`, `_weact_board_tab`, `_weact_content_kind`, `_weact_source_url`, `_weact_cms_import_source_url`, `_weact_source_published_at`, `_weact_cms_imported`
- CP56 이후 저장 카운터 `_weact_next_cms_version`, CP62 이후 native 대표사진 `_thumbnail_id`

의미: 응답 시점 **읽기 지문**.
**아님:** atomic 저장 완료, `expected_version` CAS, contents.version 커밋, 쓰기 허용.

저장 요청이 오면 지문 일치 여부와 무관하게 **`WRITE_DISABLED`**.
Next detail은 현재 `compatibility.editable = false`로 고정하고 읽기 전용 경고를 붙인다.

## 6. 날짜·공개 URL

| 필드 | 규칙 |
|---|---|
| `createdAt` | WP `post_date_gmt` 실측 → UTC `YYYY-MM-DDTHH:MM:SSZ` 또는 파싱 실패 시 `null` |
| `modifiedAt` | WP `post_modified_gmt` 동일 규칙 |
| `publishedAt` | import면 `_weact_source_published_at` 보존(없으면 `null`). 비import면 `post_date_gmt`. **미공개여도 이 필드를 강제 null로 지우지 않음** |
| `publicUrl` | **공개 가능할 때만** URL. 그 외 **`null`** (미공개·비공개·미래일·비밀번호·story인데 publicId 없음 등) |

공개 story URL: `/?content={publicId}`. page URL: catalog `publicUrl` (`/?view=…`).
Next `summaryValue`는 신뢰할 identity로 URL을 재조립하며, 원천이 준 임의 preview URL은 쓰지 않는다.

## 7. 오류

Envelope: `{ "error": { "code": "<CODE>", "message": "<한국어>" } }`
(Bootstrap WP JSON은 `{ "code": "<CODE>" }` 형태일 수 있음 — Next가 상태코드로 사상.)

| code | HTTP | 조건 |
|---|---|---|
| `AUTH_REQUIRED` | 401 | 미쿠키·세션/nonce 실패·만료 |
| `FORBIDDEN` | 403 | capability 부족·**미지원/미승인 resource**·(mutation origin 거부) |
| `NOT_FOUND` | 404 | detail에서 post 없음 **또는 존재하나 해당 resource로 읽을 수 없음(존재 은닉)** · 알 수 없는 Next path |
| `INVALID_REQUEST` | 400 | query allowlist 위반·중복키·잘못된 page/perPage/id/`wp:` 형식·q 과다 |
| `SOURCE_UNAVAILABLE` | 503 | 원천 HTML/비JSON/스키마 검증 실패/타임아웃 |
| `WRITE_DISABLED` | 503 | 저장·게시·삭제·업로드 |

자격증명·HTML 본문·내부 예외는 message에 넣지 않는다.

## CP62 fixture 사진 계약 확장

위 G1 설명의 쓰기 차단은 고객 자료의 기본값이다. 검증용 stage fixture 쓰기에서는
`EditorSaveInput.featuredMedia`를 선택적으로 받는다. 생략하면 기존 대표사진 보존,
`null`이면 해제, identity면 선택이다. identity는 정확히
`resource,id,attachment,uuid,version,sha,variant`이며 현재 owner의 `detail_960`만 허용한다.
다른 글·리소스의 사진이나 유효하지 않은 pending 사진은 저장하지 않는다.

detail/save 응답의 `featuredPhoto`는 `null` 또는 `CmsMediaLibraryItem`이다.
카드/본문 파생본 identity와 제한된 alt·caption·크기만 반환하며 원본 경로·저장소 키를
노출하지 않는다. 메타 조회 후 세션·리소스 권한·owner 버전을 재검사한다.
구형 source 응답에서 필드가 없으면 기존 DTO 호환성을 유지한다.

갤러리 wire는 `<div data-weact-gallery="1">` 안의 연속된 정형 사진 figure 2~20개다.
갤러리 중첩·추가 속성·임의 HTML은 거절한다. 정본은 `weactNextCms:1`을 가진
native `core/gallery`와 정형 `core/image` 자식으로 저장한다. 임의 레거시 갤러리는 읽기 전용이다.

## CP63 fixture 표 계약 확장

새 표 wire는 루트의 `<table data-weact-table="1"><tbody>…</tbody></table>`이다.
각 셀은 `td`/`th`, 명시적 `colspan="1" rowspan="1"` 순서의 속성과 하나 이상의
문단을 가진다. 빈 문단을 허용하고 셀 본문은 텍스트·굵게·기울임·밑줄·취소선·줄바꿈만
허용한다. 링크·사진·중첩 표·스타일·정렬·목록은 허용하지 않는다.

1~50행, 논리 열 1~20개, 실제 셀 최대 1,000개이며 각 span은 1~20이다.
겹침·빈 공간·경계 초과를 거절한다. 이전 행의 rowspan이 전부 덮은 빈 `tr`은 허용한다.
HTML 파서가 자동 복구한 구조나 브라우저와 libxml 해석이 다른 엔티티를 저장하지 않는다.
엔티티는 완전한 세미콜론을 가진 amp/lt/gt/quot/apos/nbsp 및 유효 Unicode 숫자 표기만 허용한다.

정본은 정확한 `weactNextCms:1` 속성의 native `core/table`과
`<figure class="wp-block-table">` 내부의 표로 기록한다. 다시 열 때 동일한 정형 블록만
편집용 wire로 변환한다. 표 저장도 기존 본문·리비전·프로젝션·버전·receipt 트랜잭션에
포함하며 미디어나 S3 객체를 만들지 않는다. 마커 없는 기존 표는 원문을 보존해 읽기 전용이다.

## 8. 엔드포인트 계약

### CP64 `create` — 활동글 초안 생성

Next: `POST /api/cms/create`, source: `POST /weact/v1/next-cms/create`.
정확한 입력은 `resource,title,category,mutationId` 네 필드다. 활동 게시판 5개만 허용하며
분류는 resource suffix와 같아야 한다. 제목은 ECMAScript trim 후 1~300 Unicode 문자/
1,200 UTF-8 bytes이고 잘못된 Unicode, ASCII 제어문자·줄바꿈, `<`/`>` 및 shortcode는 거절한다.
본문·상태·작성자·run·UUID·버전·대표사진을 클라이언트에서 지정할 수 없다.

서버가 작성자, 새 공개 UUID, 분류 및 `<p></p>` 본문의 native `weact_story` draft를
할당하고 `EditorDocument`를 반환한다. 응답의 공개 UUID는 필수다. 새 소유자가 생긴 뒤
기존 편집·사진·표 저장 경로를 사용한다. 안내 페이지는 새로 생성하지 않는다.

기본 쓰기는 닫혀 있고 stage fixture 계정의 서버 메타
`_weact_next_cms_fixture_create_grant`만 허용한다. 정확한 grant는
`{version:1,run:UUID4,resources:[허용한 활동 resource],expiresAt:UTC epoch}`이며 최대 한 시간,
개인 `view/create/edit` 권한과 온라인 세션이 모두 필요하다. 브라우저에 grant/run을 전달하지 않는다.

동일 사용자·생성 UUID·정규화 입력의 재시도는 기존 초안을 반환한다. 이미 편집한 경우 현재
제목·본문·버전을 반환하며 새 글이나 리비전을 추가하지 않는다. 같은 UUID의 다른 입력,
삭제되거나 origin과 일치하지 않는 기존 소유자는 409다. 새로운 글 작성을 의도하면 새 UUID를 쓴다.

### CP65 `save` — 명시적 공개 수명주기

기존 `POST /api/cms/save`/native save에 `intent:unpublish`를 추가한다.

| 현재 상태 | intent | 결과 |
| --- | --- | --- |
| draft | draft / save | draft, native 날짜 보존 |
| draft | publish | publish, 서버 GMT 현재 시각 및 사이트 시간대로 환산한 날짜 |
| publish | save | publish, 마지막 공개 날짜 보존 |
| publish | unpublish | draft, 마지막 공개 날짜 보존 |

그 외 조합은 422다. 기존 UUID receipt replay는 상태 전환표 적용 전에 현재 결과 버전을
검사하고 중복 쓰기 없이 반환한다. 이후 다른 저장/전환으로 버전이 달라진 과거 receipt는409다.
`private/future/trash`와 실제 고객 자료는 이 쓰기 경로에 들어오지 않는다.

별도 서버 usermeta `_weact_next_cms_fixture_lifecycle_grant`의 정확한 값은
`{version:1,run:UUID4,resources:[known story resources],actions:[publish/unpublish/editPublished],expiresAt:int}`다.
각 목록은 비어 있지 않고 중복/미지정 값이 없어야 하며 최대 한 시간이다. 현재 본인 소유,
동일 run의 마커가 있는 `weact_story` draft/publish, 공개 UUID와 빈 암호만 허용한다.
개인 view/edit 정책과 온라인 세션이 기본이며 publish/unpublish에는 명시적인 개인
`publish:true` 또는 native 사용자의 `publish_weact_contents` capability가 추가로 필요하다.
발행·초안 전환 grant에는 `editPublished`도 있어야 한다. grant/action은 브라우저가 지정할 수 없다.

`EditorDocument.lifecycle`는 `{publish:boolean,unpublish:boolean}`이다. draft에서만 publish,
publish에서만 unpublish를 제공한다. 빠진 필드는 두 값 false로 처리한다. Next는 자체 쓰기
설정·편집 권한·본문 호환성과 일치한 상태로 이 값을 다시 제한한다. 화면에서는 공개 범위를
설명한 확인 후 전환하며, 실패하면 입력·dirty·현재 상태를 보존한다.

공개된 editable fixture detail은 원본 native block bytes를 반환한다. public responsive 사진
markup은 편집 원문에 섞지 않는다. `publicUrl`은 성공한 공개 상태에서 기존 UUID URL로 구성한다.
버전 지문에는 native local/GMT 날짜를 모두 포함한다. 실제 native 공개 목록·본문·미디어와
검색의 공개 자격은 저장 상태 및 날짜를 기준으로 판단한다.

### CP66 `revisions` / `revision` / `restore`

최근20건의 기존 `revisions` 메타데이터 계약은 유지한다. 본인 fixture와 서버 복원 권한이
일치하면 목록에 현재 글 `version`, `canRestore`를 추가하고, 지원하는 managed 이력에는
`revisionVersion`, 당시 `status`, `restorable`을 추가한다. 기존 응답에서 빠진 권한은 false다.
자동저장·다른 작성자·지원하지 않는 원문·리비전 전용 메타가 없는 이력은 복원하지 않는다.

- `GET /api/cms/revision?resource=stories.rescue&id=wp:10&revisionId=100`
  → native GET `next-cms/revision` (id는 숫자 문자열).
- 본문 응답은 정확한 `contentId/resource/version/revisionId/revisionVersion/title/modifiedAt/
  status/html/featuredMediaId/photoCount/restorable`다. 현재 view/edit와 별도 서버 grant를
  확인하고 두 번째 원문 검사 뒤 세션/권한/글 버전을 다시 검증한다.
- native는 지원하는 정본 바이트만 반환한다. Next 미리보기는 정제 후 이미지/URL/미디어
  identity를 제거하고 사진 안내 문구로 대체한다. 과거 사진 bytes나 원문 메타를 공개하지 않는다.
- `POST /api/cms/restore` → native POST `next-cms/restore`:
  정확한 `{id,resource,version,revisionId,revisionVersion,mutationId}`만 받는다.
  title/html/status/날짜/대표사진/actor 등은 요청으로 지정할 수 없다.
- 성공 응답은 현재 `EditorDocument`다. 선택한 이력의 제목·본문·대표사진을 복원하며
  현재 공개 상태/local·GMT 날짜/요약·원본 identity/snapshot은 유지한다.
  draft 이력을 공개 글에 복원해도 글을 비공개로 바꾸지 않는다.

서버 usermeta `_weact_next_cms_fixture_restore_grant`는 정확히
`{version:1,run:UUID4,resources:[known story resources],expiresAt:int}`이며 최대1시간이다.
현재 작성자의 동일 run fixture에서만 동작한다. 공개 글은 기존 `editPublished` lifecycle
grant도 필요하다. 일반 편집/발행 권한만으로 복원 권한을 추정하지 않는다.

현재 글 행과 선택한 리비전 행을 잠그고 두 version을 비교한다. 같은 UUID+동일 입력은
현재 결과 버전에서만 replay하며 save/restore 사이의 UUID 재사용이나 입력 변경은409다.
없는/다른 부모의 리비전404, 자동저장/미지원 이력 또는 fenced/변경된 사진422,
권한 회수403·세션 회수401·저장 오류503을 기존 오류 계약으로 반환한다.

화면의 확인에는 미저장 변경을 덮어쓴다는 안내와 현재 공개 상태/날짜 보존을 포함한다.
저장·업로드 네트워크 종료 전·composition 중에는 복원을 잠그며 실패하면 편집 입력을
보존한다. 성공하면 서버 문서로 편집기를 다시 열고 이전 미삽입 사진 대기열을 비운다.
이 동작은 S3 삭제가 아니며 비공개 orphan 처리 정책은 후속이다.

### 8.1 `workspace`

Next: `GET /api/cms/workspace` (query 없음)
응답:

```ts
{
  actor: { id: number; label: string };
  resources: CmsResource[];  // view 허용분만, 최대 9
  writesEnabled: boolean;  // 기본 false, stage fixture 구성에서만 true
}
```

기본 bridge `operations`는 `{ view: true, create: false, edit: false, delete: false }`다.
CP64 fixture grant·개인 권한·양쪽 쓰기 설정을 모두 충족한 활동 resource만 workspace의
`create:true`를 제공한다. `edit`는 소유 초안 또는 별도 CP65 grant의 공개 detail에서 열린다. CP67의 소유 fixture detail/items는 trash/untrash grant가 있을 때 `delete:true`를 제공하며 workspace resource의 delete는 false다.
Next는 upstream `writesEnabled`와 자체 쓰기 설정으로 이 값을 다시 제한한다.

### 8.2 `items`

Next query allowlist: `resource`, `page`, `perPage`, `q`, `status`, `sort` (중복 키 금지).

| 이름 | 기본 | 규칙 |
|---|---|---|
| `resource` | (필수) | §3. 미승인 → 403 |
| `page` | `1` | 정수 1…100000 |
| `perPage` | `20` | 정수 1…**50** |
| `q` | `''` | 문자열, UTF-8 ≤400 bytes(Next) / strlen≤400(PHP) |
| `status` | `all` | `all` \| `publish` \| `draft` \| `private` \| `pending` \| `future` \| `trash` |
| `sort` | `modified_desc` | `modified_desc` \| `modified_asc` \| `published_desc` \| `title_asc` \| `title_desc` |

응답: `ContentPage` — `items`, `total`, `page`, `perPage`, `hasMore`
`total`/`items`는 **권한·resource 일치 필터 후** 건수. 권한 밖 draft/건수 누출 금지.

`ContentSummary.category`: stories 다섯 분류는 resource tab과 일치. page(`about` 등·`stories.intro`)는 `null`.

### 8.3 `detail`

Next: `GET /api/cms/detail?resource=stories.rescue&id=wp:10`
PHP: `.../detail?resource=stories.rescue&id=10`

- `resource` 미승인 → **403**
- id 형식 오류 → **400**
- post 없음 / 다른 분류 / 읽기 불가 → **404** (존재 은닉)
- 원천 성공: `ContentSummary` + `{ html: string }`. 공개 글의 저장된 사진 참조는 실제 owner로 재바인딩하며 원본 바이트는 변경하지 않는다. Next는 이 HTML을 정제하고 읽기 전용 `EditorDocument`로 반환한다.
  Next는 `prepareForEditor` 후 `EditorDocument`로 반환하며 `compatibility.editable=false`.

## 9. DTO 정렬 메모 (`cms.ts`)

- wire 필드명 camelCase.
- `CmsFilters.status`의 `'all'` 및 sort 목록 = §8.2 allowlist.
- UI Props 타입은 전송 계약이 아님.
- `EditorSaveInput` 존재해도 적용 경로 없음 → `WRITE_DISABLED`.

## 10. 검수 체크리스트

- [ ] Cookie 없이 `/api/cms/*` → 401 + no-store + Vary Cookie
- [ ] bootstrap → REST nonce가 브라우저 bundle/JSON DTO에 없음
- [ ] `resource=home` 또는 `adopt` → 403
- [ ] detail `id=wp:10` / bridge `id=10` 왕복, 응답 `id`=`wp:10`
- [ ] `publicId=null` 초안 목록·detail 허용, 미공개 `publicUrl=null`
- [ ] `publishedAt` null 출처 보존, `createdAt`은 WP 생성일
- [ ] `version`이 `sha256:[a-f0-9]{64}` 이고 저장해도 적용 안 됨
- [ ] 잘못된 status/sort/perPage=51 → 400
- [ ] 다른 resource의 글 detail → 404
- [ ] POST 저장 → 503 `WRITE_DISABLED`

## 11. 잔여 결함 (문서 밖 Root 후속)

1. `home` / 공개 `adopt` 페이지 설정 어댑터 미구현. 개체 조회·이력·사진과 이름 수정 API/UI/native fixture CAS는 CP81–85로 연결했으며 이름 저장의 실제 HTTP/브라우저와 다른 필드 편집은 후속.
2. 실제 고객 자료의 쓰기는 readonly. 소유 fixture의 edit/create·게시/초안 전환·managed 이력 복원·휴지통/초안 되돌리기·비공개/예약을 연결했으며 고객 권한·전체 상태 전환은 후속.
3. items 상한 5000건 초과 시 bridge 예외 → 503 경로; 대량 데이터 페이지 전략 후속.
4. `cms.ts` 주석/타입이 “UUID를 id로”처럼 읽히면 구현과 어긋남 — 코드 주석 정리는 Root.
5. auth-boundary 문서의 구 path(`manage/bridge/*`)는 본 계약 path로 대체된 상태 — 해당 docs는 별도 소유자 갱신.

## CP56 — 소유 stage 초안의 원자 저장

- `POST /api/cms/save`: `EditorSaveInput`에 필수 `mutationId` UUID를 포함. 추가 필드 거절.
- `GET /api/cms/revisions?resource=…&id=wp:…`: 온라인 객체 권한을 확인한 최근20건 메타데이터. 본문/계정 정보 없음.
- 저장 기본값은 닫힘. 별도 stage fixture 모드와 개인 view/edit 권한이 일치할 때 해당 작성자의 마커 있는 초안만 열림.
- 원자 행 잠금과 현재 버전 비교 후 정본·프로젝션·리비전·원문 스냅샷·버전·요청 영수증을 함께 커밋.
- 같은 UUID+입력의 현재 결과 버전 재시도는 중복 저장 없이 같은 문서를 반환. UUID 재사용 또는 오래된 버전은 `409 CONFLICT`.
- 지원하지 않는 원문/입력 구조와 게시 전환은 `422 UNSUPPORTED_CONTENT`. 권한 회수403, 세션 만료401, 저장 오류503.
- Origin은 `WEACT_CMS_PUBLIC_ORIGIN`과 비교. 요청 Host 및 프록시 내부 URL은 이 기준을 바꾸지 못함.
- HTML2MiB/JSON요청3MiB/직렬화응답13MiB 제한. 화면에는 허용된 한국어 오류와 코드만 전달.
- 현재 실제 고객 자료의 create/edit/delete, 게시·예약·비공개·휴지통·복원·사진 업로드와 G4/G5 컷오버는 미완료.


## CP67 휴지통 API

- POST `/api/cms/trash` → 고정 native `/weact/v1/next-cms/trash`, untrash도 동일 매핑.
- query 없음, 정확한 `{id:'wp:N',resource:활동5종,version:'sha256:…',mutationId:UUID4}`만 허용.
- 별도 fixture trash grant와 view/edit/delete, Cookie/Origin, 양쪽 fixture 쓰기 설정 필수.
- 성공: 기존 `EditorDocument`. trash는 status=trash, html='', featuredPhoto=null,
  operations.edit=false, lifecycle 두 flag=false, publicUrl=null. untrash는 status=draft.
- 선택적 `trash:{trash:boolean,untrash:boolean}`은 현재 상태·서버 권한과 Next 쓰기 설정으로
  제한한다. 필드 부재는 모두 false. operations.delete는 현재 가능한 전환이 있을 때 true다.
- 되돌리기는 내용/대표사진/UUID/날짜를 유지하며 공개하지 않는다. 새 발행은 별도 save publish다.
- 동일 action/UUID/입력 및 현재 결과 버전 replay만 성공. route 변경/오래된 버전/UUID 재사용409,
  잘못된 상태422, 권한403, 세션401, 기본 쓰기 비활성503. 캐시 헤더는 기존 공통 계약과 같다.
- trash의 본문·사진·managed revision preview/restore는 제공하지 않는다. 영구 삭제 경로 없음.


## CP68 비공개·예약 API

- POST `/api/cms/visibility` → 고정 native `/weact/v1/next-cms/visibility`.
- 정확한 `{id:'wp:N',resource:활동5종,version:'sha256:…',intent,mutationId:UUID4}`만 받는다.
  intent는 `private/draft/schedule/cancelSchedule`; schedule만 추가 `scheduledAt` 필수.
  날짜는 실제 달력과 일치하는 UTC 초 단위 `YYYY-MM-DDTHH:mm:ssZ`다. 제목/본문/actor 입력 없음.
- 성공은 최신 `EditorDocument`. 선택적 `visibility:{private,draft,schedule,cancelSchedule}`는
  모두 boolean이고 native 상태·별도 권한·Next 쓰기 설정·view로 제한한다. 부재는 false다.
  `scheduledAt`은 future에서만 canonical UTC이며 다른 상태/기존 adapter는 null이다.
- `private`는 draft/publish→private, `draft`는 private→draft, `schedule`은 draft→future,
  `cancelSchedule`은 future→draft. 새 UUID의 잘못된 전환422. 현재 결과 버전의 같은 UUID replay는
  추가 쓰기 없이 성공한다. route/입력 변경 또는 오래된 receipt409다.
- schedule은 native 현재+60초 이상, 365일 이내이고 별도 fixture grant 만료 전이어야 한다.
  BFF는 날짜 형식을 확인하고 시간/권한은 native가 결정한다. 응답 유실의 동일 요청 재시도는
  현재 결과 receipt 확인을 새 예약 시간 검사보다 먼저 한다.
- private/future 일반 `save`는 상태·local/GMT 날짜·예약 plan을 보존한다. 이미 due인 future의
  일반 save는422이며 native 자동 공개를 일으키지 않는다. restore/trash는 여전히 draft/publish
  전용이다. private는 먼저 초안으로 전환한 뒤 명시적으로 게시한다.
- Cookie/Origin과 view/edit/publish, 별도 action/dependent edit grant를 확인한다. worker intent
  `runSchedule`은 browser 입력400이며 서버 범위에서만 사용한다. worker 범위는 REST 인증이
  아니고 지정한 owner/resource 외 객체를 읽을 수 없다. 원시 쿠키/nonce는 예약 plan에 없다.
- 미발행 본문/목록/검색/공개 사진은 차단된다. 승인된 관리자만 본문·현재 saved 사진을 읽는다.
  비공개/예약 이력은 제목·시간 목록만 읽으며 선택 본문 preview/restore는 닫혀 있다.


## CP69 검색 후처리와 저장 성공

- 공개 API/EditorDocument 계약은 바뀌지 않는다. 생성/저장/복원/상태 전환 성공은
  정본 COMMIT receipt로 결정되며 검색 예약/분석 실패가 그 성공을 취소하지 않는다.
- 커밋된 정확한 버전의 pending marker는 실제 색인 또는 비공개 행 제거 확인까지 유지한다.
  native 내부 `[postId,version]` worker만 처리하며 새 브라우저/관리자 재처리 route는 없다.
- stage fixture gate가 열린 지정 활동 글만 복구한다. stale 작업은 새 marker를 지우지 않고
  비공개/현재 digest 불일치 후보는 공개 검색에서 제외한다. 상세 계약은
  `next-cms-write-paths.md`의 CP69를 따른다.
- 기존 Nori/Relevanssi WP adapter를 사용한다. 독립된 검색 source 전환과 운영 반영시간
  검수, 고아파일 삭제, 실제 고객 쓰기/G4/G5는 별도 후속이다.

## CP82 도메인 개체 상태 이력

`GET /api/cms/animals/UUID/history?version=N`은
`GET /wp-json/weact/v1/next-cms/animals/UUID/history?version=N`에 연결한다.
CP81 native 개체 세션과 양의 safe integer version 하나를 사용한다. 응답은
`{id, version, items:[{axis, from, to, reason, occurredAt}]}`이며 최대50건, UTC6 시각,
최신순을 보존한다. actor_ref와 내부 event ID는 포함하지 않는다. 같은 버전이 아니면409,
현재 열람할 수 없는 개체는404, 철회된 세션/권한은401/403이다. GET 외에는405다.
[상태 이력 계약과 실제 검증](next-cms-animal-history.md)을 따른다.

## CP83 개체 연결 사진 API

- GET `/api/cms/animals/{UUID}/photos?version=N`: 정확한 `{id,version,items}`, 최대40개.
- GET `/api/cms/animals/{UUID}/photos/{assetUUID}?version=N&assetVersion=M&variant=V&sha=HEX`: 현재 연결된 파생 WebP.
- ready 항목은 `card_320/detail_960`의 파생 SHA·너비·높이·byteSize만 제공한다. 비준비 상태의 variants는 null이다.
- 현재 native 관리 권한과 개체 버전을 검사한다. 준비 완료 자산의 요청 버전/SHA 불일치409, 미연결/비준비404다.
- 모든 응답은 private/no-store/Vary:Cookie/nosniff다. GET 외 method405, 중복/추가 query와 비정규 식별자400.
- 전체 byte 무결성 검사와 최종 권한/연결 검사를 마친 뒤 반환하며 사진 업로드·권리 편집은 제공하지 않는다.

[CP83 상세 계약과 검증](next-cms-animal-photos.md)을 따른다.

## CP86 관리자 대시보드 API

- Next `GET /api/cms/dashboard`: 쿼리 없음. `CmsDashboard`는 `actorLabel/asOf/timeZone/animals/content/donations`이다.
- `animals`: 최초 권한 없음은 null, 허용된 조회 장애는 `{status:'unavailable'}`, 성공은 `{status:'ready',asOf,counts:{total,inCare,adopted,underReview}}`.
- `content`: 허용된 stories 분류 최대5개. 각 `{resource,label,status:'ready',total,items}` 또는 `{resource,label,status:'unavailable'}`. `items`는 기존 ContentSummary 최대5개, 수정일 내림차순이다.
- `donations`는 정확히 `{status:'not_connected'}`이며 금액/개인정보를 제공하지 않는다. `timeZone`은 `Asia/Seoul`이다.
- Native `GET /wp-json/weact/v1/next-cms/animal-dashboard`: 쿼리 없음, `{counts,asOf}`. 현재 도메인 관리 범위의 단일 집계이며 월간 이벤트가 아니다.
- 조회/철회/부분 장애·응답 한도·메서드/비공개 캐시 정책은 [대시보드](next-cms-dashboard.md)를 따른다.

## CP85 개체 이름 수정 API

`POST /api/cms/animals/{UUID}/name` → native `POST /wp-json/weact/v1/next-cms/animals/{UUID}/name`.
query 없는 exact `{version,name,mutationId}` UTF-8 JSON4096bytes다. version은1..9007199254740990 정수,
mutationId는 소문자 UUID4, name은 ASCII controls/DEL 거부·ASCII space만 trim·1..120 Unicode scalar/480bytes다.
성공은 DomainAnimalDetail이며 name/version+1/updatedAt 외 모든 필드와 관계를 보존한다.
동일 UUID 재시도는 현재 전체 결과와 receipt가 일치할 때 DML 없이 성공하며 stale/다른 입력은409다.
native 별도 grant·소유 fixture와 BFF 로컬 gate가 모두 허용한 상세만 canEdit:true이고 목록은false다.
마지막 fresh native 상세와 전체 DTO가 같아야 성공을 반환한다. private/no-store/Vary:Cookie/nosniff,
서버 전용 nonce/cookie, Origin·Sec-Fetch-Site 검사와 안전한400/401/403/404/409/503 오류를 적용한다.
실제 고객 쓰기는 disabled다. [구현과 검증의 범위](next-cms-animal-name.md)를 따른다.


## CP87 팝업 관리 API

- `/admin/popups`는 독립 팝업 관리 메뉴다. 기존 공지사항 게시글과 다른 대상이며 `/admin` 로그인 반환에서 현재 팝업 권한이 있는 계정에 진입 링크를 표시한다.
- GET `/api/cms/popups` → native GET `/wp-json/weact/v1/next-cms/popups`: 쿼리 없음, `{items,operations:{view,create,edit,stop},asOf}`. 최대20개이며 브라우저에는 내부 actor/run/ledger/nonce를 보내지 않는다.
- POST `/api/cms/popups/save` → native POST `/wp-json/weact/v1/next-cms/popups/save`: 쿼리 없음, 정확한 `{id,version,mutationId,title,message,startsAt,endsAt,buttonLabel,buttonUrl,publication}` UTF-8 JSON32768bytes. 생성의 id/version은 둘 다 null, 수정은 UUID4/양의 safe integer다.
- 성공은 `{id,version,title,message,startsAt,endsAt,buttonLabel,buttonUrl,publication,updatedAt}`이며 생성 id는 mutationId, version1, 수정은 version+1이다. 현재 결과만 동일 요청으로 재생하고 충돌409에서 입력을 보존한다.
- 제목120/문구4000 Unicode scalar, 기간은 UTC seconds ISO·최대366일·종료 미포함, 표시/입력은 한국시간이다. 사용 상태는 시작·종료가 모두 필요하다. 버튼 이름40자와 ASCII HTTPS/사이트 상대URL2000bytes는 함께 입력하며 URL을 그대로 보존한다.
- bootstrap `weact_popup_session`과 중앙 메뉴 policy, 별도 소유 fixture grant/marker/만료를 사용한다. 중단은 수정 권한이다. 고객 쓰기 gate는 disabled를 유지하며 저장 검증은 소유 테스트 collection에 한정한다.
- BFF는 Origin/Sec-Fetch-Site·비공개 no-store/Vary:Cookie/nosniff, 메서드405/HEAD 빈 본문, 전송별 전체5초 제한, 응답1,638,400bytes 제한을 적용한다. 저장 후 현재 native 목록·작업 권한·전체 레코드를 다시 확인한다. 브라우저 작업은 전체45초/2MiB로 제한한다.
- 현재 단계는 관리 화면·저장 계약 구현이다. 고객 팝업 정본 이관·공개 사이트 자동 노출 완료를 의미하지 않는다. [구현 계획과 남은 범위](next-cms-popup-plan.md)를 따른다.


## CP89 일정 관리 API

- `/admin/schedules`의 독립 일정 메뉴는 GET `/api/cms/schedules`와 POST `/api/cms/schedules/save`로 native `/wp-json/weact/v1/next-cms/schedules[/save]`에 연결한다. 쿼리는 없고 popup과 다른 `schedules` 중앙 policy/marker/grant/option collection을 사용한다.
- 조회는 `{items,operations:{view,create,edit,stop},asOf}`, 최대100개. 시작 시각 오름차순·미정 마지막·동시각ID오름차순이다. 저장은 정확한 `{id,version,mutationId,title,description,startsAt,endsAt,location,detailsUrl,publication}` UTF-8 JSON32768bytes다.
- title120/480bytes, description4000/16000bytes, 선택 location160/640bytes, 선택 detailsUrl ASCII HTTPS/사이트 상대2000bytes. 장소와 URL은 독립적이다. 시작/종료 둘 다 null이거나 canonical UTC seconds, 종료>시작이며 사용 상태는 둘 다 필요하다. 일정에는 팝업의366일 제한을 적용하지 않는다.
- 생성id=mutationId/version1, 수정version+1, 결과는 필드 전체에 id/version/updatedAt을 포함한다. 동일 UUID 현재 결과 replay만 허용하고 stale409, fresh 읽기와 작업 권한/whole record 일치 후 반환한다.
- 소유 ledger1MiB/receipt500개, 원천 응답6,356,992bytes, 브라우저8MiB/45초, BFF 원천 전송별5초를 제한한다. nonce/cookie/run/actor/원천 저장 키를 브라우저에 보내지 않는다.
- 비공개 no-store/Vary Cookie/nosniff·Origin/Sec-Fetch-Site·methods405/HEAD0bytes를 적용한다. 고객 쓰기는 disabled이며 실제 운영 정본 이관·공개 캘린더/반복 일정 완료를 의미하지 않는다. [일정 관리 구현과 검증](next-cms-schedule-plan.md)을 따른다.
