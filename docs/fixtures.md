# 합성 fixture · WK158999-4 (Cursor pane)

작성 2026-10-08. Codex 감독 병렬 작업. 소유 경로만 수정:
`fixtures/`, `scripts/fixtures/`, `tests/test_fixtures.py`, `docs/fixtures.md`.

실제 수집 사진·`.env`·실 DB·S3는 사용하지 않는다.
155/139/43/112는 **이전 공개 목록의 탭 DOM 관찰 구조**를 재현한 합성 규모이며
실제 개체수·이전 수량 주장이 아니다.

## 43 / 112 의미 (중요)

| 잘못 | 올바름 |
|---|---|
| `publication_status=published` 43 / private 112 | 공개 목록 **선택 탭** DOM 카드 43 / **비활성 탭** DOM 카드 112 |

일반 `fixtures/animals.json` 카드는 전부 `publication_status=published` + `protection_status=in_care`.
탭 구조는 합성 메타 `fixture_tab` + `initial_active`로만 표현한다.
실제 숨김·사망은 `fixtures/edge-cases.json`만.

| fixture_tab | initial_active | adoption | application | is_hall_of_fame |
|---|---|---|---|---|
| available | true (43) | available | open | false |
| preparing | false | available | under_review | false |
| adopted | false | adopted | closed | false |
| honorary | false | available | closed | true (37) |

`is_hall_of_fame` = schema 1.5 strict boolean. honorary 37만 `true`, 나머지 118은 `false`.
명예 합성 축은 **available + closed** (테스트 선택). 실제 게시판 입양/보호 상태 추정 아님.
API `tab=honorary`는 이 flag=true만; available/preparing/adopted는 flag=false로 서로 제외.
manifest·animals `domain_schema_compat=1.5`, `counts.honorary=37`. `schema_version` fixture는 `1.0` 유지.

## birth_date canonicalize

| birth_precision | birth_date |
|---|---|
| month | `YYYY-MM-01` |
| year | `YYYY-01-01` |
| exact / estimated | 일자 유지 |
| unknown | `null` |

단위 테스트: `BirthCanonicalizeTests` (`canonicalize_birth_date`).

## 산출물

| 경로 | 역할 |
|---|---|
| `fixtures/animals.json` | 합성 155카드. initial_active=43 / inactive=112 / honorary=37 / domain_schema_compat=1.5 |
| `fixtures/images/*.png` | stdlib zlib/struct 139 고유 패턴 PNG |
| `fixtures/manifest.json` | schema_version=1.0, domain_schema_compat=1.5, fixture_origin=synthetic, UUID·sha256·self_created, tab·hof 해석 |
| `fixtures/baseline.json` | historical_observation. selected_tab_cards=43 / other_tab_cards=112 |
| `fixtures/edge-cases.json` | error / deceased / hidden / unknown_dates / unknown_weight (+ month_precision 예) |
| `fixtures/schema-mapping.json` | 필드 매핑·단위 kg·synthetic_meta. 향후 neuter/breed/size는 omit→default |
| `fixtures/samples/*` | JSON/CSV/URL 각 25건 |
| `scripts/fixtures/generate.py` | deterministic JSON/PNG generator |
| `scripts/fixtures/seed.php` | stage-gated `Repository` 합성155 seed |
| `scripts/fixtures/seed-media.php` | stage-gated 139 PNG Media 연결 (16 fallback) |

## Stage seed gate (필수)

로컬 compose DB/MinIO 대상 seed·재기동은 **중단**. 대상은 stage.devfor.link
(MariaDB `weact` / private MinIO). **실제 stage 155/139 seed는 root 연결 완료
알림 전 실행하지 않음.**

모두 충족해야 허용:

| 조건 | 값 |
|---|---|
| `WP_ENVIRONMENT_TYPE` | `staging` |
| `WEACT_DATA_SCOPE` | `weact-new` |
| `WEACT_STAGE_SEED_ALLOW` | `1` |
| `WEACT_DEMO` | `"0"` 아님 |

WP 런타임 추가 거부:

| 조건 | 값 |
|---|---|
| `wp_get_environment_type()` | `staging` |
| `$wpdb->prefix` | `weactnew_` |

`production` / scope·allow 누락 / allow≠1 / local 환경 / 다른 prefix → 절대 거절.
argv·env·`.env` 비밀 값 출력 금지. `declare(strict_types=1)` 금지(eval-file).

검증:

```sh
# pure PHP stub (DB/MinIO 없음)
docker run --rm -v "$PWD:/workspace:ro" -w /workspace -e WEACT_ROOT=/workspace \
  wordpress@sha256:b99fac444f68b8d41b23c6496c7c036082d86a2f6a2b669217d0987a06ef775f \
  php /workspace/scripts/fixtures/seed.php --self-test
docker run --rm -v "$PWD:/workspace:ro" -w /workspace -e WEACT_ROOT=/workspace \
  wordpress@sha256:b99fac444f68b8d41b23c6496c7c036082d86a2f6a2b669217d0987a06ef775f \
  php /workspace/scripts/fixtures/seed-media.php --self-test
.venv/bin/python -m unittest tests.test_fixtures.FixtureSeedPhpTests \
  tests.test_fixtures.FixtureSeedMediaPhpTests -v
```

### Stage seed 실행 명령 (2026-10-08)

공통 래퍼 (비밀 미출력; `.env` + `.env.runtime`, allow 명시):

```sh
docker compose --env-file .env --env-file .env.runtime run --rm --no-deps \
  -e WEACT_STAGE_SEED_ALLOW=1 -T wpcli \
  eval-file /workspace/scripts/fixtures/seed.php

docker compose --env-file .env --env-file .env.runtime run --rm --no-deps \
  -e WEACT_STAGE_SEED_ALLOW=1 -T wpcli \
  eval-file /workspace/scripts/fixtures/seed-media.php
```

Preflight (값만 상태 플래그): `wp_env=staging`, `prefix=weactnew_`,
`scope_set=yes`, `allow=1`, `demo_is_zero=no`, plugin yes.

### Stage 결과 (synthetic UUID/actor만)

| 단계 | 결과 |
|---|---|
| animal 1차 | `created=155 updated=155 verified=155` |
| animal rerun | `skipped=155 verified=155` (변경 없음) |
| media 1차 | 중도 `Storage transport failed` (wp_remote GET transport). 부분: ready≈91 / variants≈364 |
| media retry | `processed=139` · verify `assets=139 variants=556 with_photo=139 fallback=16` · `galleries_set=48 skipped=91` |
| media rerun | `galleries_skipped=139 galleries_set=0` · sample animal `version` 불변(3→3) · assets/variants 동일 |
| animal rerun 재확인 | `skipped=155 verified=155` |

#### Stage hof 보정 (2026-10-09, schema 1.5 migration 후)

root migration 통지 후 animal seed만 재실행 (media·앱재시작·Git·collection 없음).

| 단계 | 결과 |
|---|---|
| animal hof 보정 | `created=0 skipped=118 recovered=37 updated=0 verified=155` |
| animal rerun | `created=0 skipped=155 recovered=0 updated=0 verified=155` (**변경 0**) |

해석: 기존 합성 UUID 118은 이미 목표 축+`is_hall_of_fame=false` → skip.  
honorary 37만 recover (`is_hall_of_fame=true`, `adoption=available`, `application=closed`).  
rerun 전원 skip → 변경 0.

Actor: animals `synthetic-fixture-seed` / media `synthetic-fixture-media-v1`.  
S3 key namespace `weact-new/` (core Storage). 비합성 레코드 미수정.

## Animal seed 동작 (`seed.php`)

1. 위 stage gate (+ WP prefix) 통과 후에만 진행.
2. `fixtures/animals.json` · `fixture_origin=synthetic`. `collection/` 거부.
3. `get(public_id)`: 없음→draft 생성 후 상태 save / 미완료 synthetic draft→recover /
   완료→skip / 비합성→거부.
4. reason=`synthetic-fixture-seed`, actor=`synthetic-fixture-seed`.
5. `is_hall_of_fame` create+state payload에 포함. incomplete/false→true 복구 대상.
6. `fixture_tab` 등 메타 미저장. media 없음.
7. **root migration 완료 통지 전 stage seed 금지** (hof 컬럼 미적용 stage 쓰기 대기).

## Media seed 동작 (`seed-media.php`)

1. 동일 stage gate (+ WP prefix).
2. manifest 139 · sha256 · `self_created`. PNG는 `fixtures/images/`만.
3. media_public_ids 첫 등장 139만 gallery 연결, 재사용 16은 fallback(empty).
4. ingest→process→approveRights→setGallery. retryKey=manifest UUID.
   actor=`synthetic-fixture-media-v1`. 동일 gallery면 skip(version 불변).
5. 외국 gallery 덮어쓰기 거부.

## 과거 로컬 compose 기록 (stage 검증 아님)

아래는 **전환 전 로컬 스택에서만** 돌린 이력이다. stage 155/139 검증 증거로
쓰지 말 것. stage 결과는 root go-ahead 이후 별도 기록.

- (historical local) animal seed: created 155 → skip 155; draft recover 1
- (historical local) media seed: 139 assets / 556 variants / 139 photo / 16 fallback;
  rerun gallery skip·version 불변

## Red / Green

### RED (탭/canonicalize 보정)

```sh
.venv/bin/python -m unittest tests.test_fixtures -v
```

결과: `Ran 11 tests` → **FAILED (errors=8)**  
(`canonicalize_birth_date` / `initial_active` / `selected_tab_cards` 부재)

### GREEN (fixture 재생성)

```sh
python3 scripts/fixtures/generate.py
.venv/bin/python -m unittest tests.test_fixtures -v
```

결과: `Ran 11 tests` → **OK**

### RED (seed.php 연결)

```sh
.venv/bin/python -m unittest tests.test_fixtures.FixtureSeedPhpTests -v
```

결과: `missing scripts/fixtures/seed.php` / self-test 파일 없음 → **FAILED**

### GREEN (seed.php)

```sh
.venv/bin/python -m unittest tests.test_fixtures.FixtureSeedPhpTests -v
```

결과: stub **OK** (`created=155`, stage gate markers, `DRAFT_RECOVERED`).
Stage animal seed: **OK** (155 create → 155 skip).

### RED (seed-media.php)

```sh
.venv/bin/python -m unittest tests.test_fixtures.FixtureSeedMediaPhpTests -v
```

결과: `missing scripts/fixtures/seed-media.php` → **FAILED**

### GREEN (seed-media.php)

```sh
.venv/bin/python -m unittest tests.test_fixtures.FixtureSeedMediaPhpTests -v
```

결과: stub **OK** (`PLAN_LINKS=139`, stage gate markers, `SAMPLE_OK`,
`IDEMPOTENT_GALLERY_SKIP`, `NO_FOREIGN_OVERWRITE`).
Stage media seed: **OK** after retry (139/556/139/16; rerun gallery skip·version 0변화).
1차 실패 원인: `Weact\Storage` `Storage transport failed` (transient wp_remote).

### RED→GREEN (stage gate 보정)

```sh
.venv/bin/python -m unittest tests.test_fixtures.FixtureSeedPhpTests \
  tests.test_fixtures.FixtureSeedMediaPhpTests -v
```

RED: 구 local gate 마커만 있어 `GATE_REJECT_PRODUCTION` 등 부재 → **FAILED**.  
GREEN: staging scope/allow/prefix stub 통과 → **OK** (DB/MinIO 미사용).

### RED→GREEN (`is_hall_of_fame` / schema 1.5)

```sh
.venv/bin/python -m unittest tests.test_fixtures -v   # RED: KeyError/mapping 부재
python3 scripts/fixtures/generate.py
.venv/bin/python -m unittest tests.test_fixtures -v   # GREEN
```

RED: animals에 `is_hall_of_fame`·mapping·`domain_schema_compat` 부재 → **FAILED**.  
GREEN (2026-10-09): `Ran 15 tests` → **OK**.
- honorary 37 `is_hall_of_fame=true`, 나머지 118 `false`
- honorary 축 `adoption=available` / `application=closed` (합성 선택)
- UUID 유지 (`uuid5` 고정; sample `b35ce31e-…` / `8fda238a-…` 불변)
- seed stub: `HALL_OF_FAME_OK` · `created=155` → rerun `skipped=155`
- stage (migration 후): recover 37 → rerun skip 155 (**변경 0**)

## 제약

- Git add/commit/reset/checkout 금지 (이 pane).
- Plane 상태 갱신 금지 (Codex 담당).
- gate 보정 소유: `seed.php`, `seed-media.php`, `tests/test_fixtures.py`, `docs/fixtures.md`만.
- core/theme/compose/Git/Plane/`collection/` 수정·사용 금지. 기존 공개 사진 덮어쓰기 금지.
- 로컬 DB/MinIO seed·재기동 중단. stage 쓰기 seed는 WEACT 공간·root go-ahead 후.
- `rights_status=self_created` + pattern-PNG evidence. 클라이언트/collection 사진 없음.
- `baseline.json`은 `kind=historical_observation`. 합성 `fixture_origin` 아님.
- UUID: DNS namespace `6ba7b810-9dad-11d1-80b4-00c04fd430c8` + 고정 name → uuid5.

## 검수 기준 대응

| 기준 | 검증 |
|---|---|
| JSON seed 재실행 동일·중복 없음 | `test_seed_rerun_identical_bytes_no_dupes` |
| WP animal seed·draft 복구 | `FixtureSeedPhpTests` / live `seed.php` |
| WP media 139/556·재실행 version 0 | `FixtureSeedMediaPhpTests` / live `seed-media.php` |
| 출처·권리 기록 | manifest + `approveRights(self_created)` |
| 실측 baseline ≠ 합성 | `test_baseline_is_historical_tab_dom_counts` |
| 43/112 ≠ publication split | `test_animals_tab_structure_not_publication_split` |
| birth month/year canonicalize | `BirthCanonicalizeTests` |
| honorary 37 hof boolean | `test_animals_tab_structure…` + seed `HALL_OF_FAME_OK` |
| domain_schema_compat 1.5 | manifest/animals `domain_schema_compat` |
