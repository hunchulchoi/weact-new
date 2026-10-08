# DB 설계 v1 · 자료 조사 전 후보

작성 2026-10-08. 사용자 요청: DB 스키마와 파일 업로드를 먼저 설계한 뒤
agy가 기존 WEACT 사이트 자료를 이 구조에 맞춰 조사한다.
근거는 Plane WK158999-3·13·14·21, 공고/RFP 정리이다.
기존 공개 사이트의 실제 필드가 수집되면 v2로 보정한다.

## 저장 방식

MariaDB 11.4/InnoDB/utf8mb4 후보. CMS는 아직 확정하지 않는다.
WordPress를 선택하면 동일 도메인 모델을 전용 플러그인의 별도 테이블로 관리하고
`actor_ref`를 WordPress 사용자 ID에 연결한다. 계정·세션·비밀번호를 이 후보 스키마에
중복 저장하지 않는다. CMS 제공 계정·역할 관리와 공개 API 권한 구현은 후속 이슈이다.
배포 때 테이블 접두사·마이그레이션 버전·롤백을 정한다.

PK는 BIGINT, 외부 공개 ID는 애플리케이션에서 생성한 UUID 문자열이다.
기존 게시판 번호는 신규 PK로 쓰지 않고 `source_records`에 둔다.
모든 시각은 UTC DATETIME(6), 화면은 Asia/Seoul. 구조일·생일은 DATE다.
실제 날짜가 없으면 NULL, 빈 문자열·0·관찰일로 채우지 않는다.
감사 기록과 상태 변경은 같은 DB 트랜잭션으로 저장하며 worker 작업은 outbox처럼
`media_jobs`에 함께 삽입한다. DB CHECK만으로 권한/파일 노출을 보장하지 않는다.

## 관계

```mermaid
erDiagram
    species ||--o{ animals : classifies
    animals ||--o{ animal_state_events : records
    animals ||--o{ animal_media : orders
    media_assets ||--o{ animal_media : links
    media_assets ||--o{ content_media : links
    contents ||--o{ content_media : orders
    content_categories ||--o{ contents : groups
    animals ||--o{ animal_content : relates
    contents ||--o{ animal_content : relates
    media_assets ||--o{ media_variants : transforms
    media_assets ||--o{ media_jobs : processes
    media_assets ||--o{ upload_sessions : finalizes
    import_batches ||--o{ source_records : traces
    animals ||--o{ source_records : maps
    contents ||--o{ source_records : maps
```

## 테이블과 필드

| 테이블 | 책임·주요 필드 |
|---|---|
| species | 종류 code/한국어 이름/활성 여부. 개·고양이·토끼·염소 및 추가 가능 |
| animals | 이름, 종류, 성별, 생일 정확도, 관찰 나이, 체중 kg, 건강·성격·주의사항, 구조일/장소/프로젝트, 상태 4축, 신청 경로, 변경일, version |
| animal_state_events | 개체·상태 축·이전/이후 값·행위자·사유·UTC 시각. 추가만 허용하는 서비스 정책 |
| contents | page/story/notice/faq/report, 제목·slug·정제 HTML·요약·카테고리·게시 상태·원 게시일 |
| content_categories | 메뉴/콘텐츠 분류, 부모 분류. 순환 검사는 서비스 책임 |
| animal_content | 구조 소식·근황·입양 후기 연결. 관련 콘텐츠의 공개 정책도 별도 확인 |
| media_assets | 비공개 원본 key/hash/MIME/크기/실제 치수/버전/처리 상태/출처/권리 근거 |
| media_variants | 원본 버전별 WebP 4규격, 객체 key/hash/크기/치수. 임시 서명 URL 저장 금지 |
| animal_media/content_media | 사진 순서·설명·alt·역할. 순서가 0이면 대표 사진. 업로드 성공과 연결 성공은 별개 |
| external_links | 영상/후원/신청/관련 링크. 사진과 외부 영상 embed를 구분 |
| upload_sessions | staging key, 기대 크기/MIME, 인증 행위자, 만료, 재요청 key, 수락 상태 |
| media_jobs | 원본·버전·pipeline의 고유 작업, lease/재시도/오류 코드 |
| import_batches | 조사 manifest hash, 이전 실행 단위·진행 상태·보고서 위치 |
| source_records | 원 시스템·복합 키·원 URL·관찰 시각·원 필드 JSON·신규 개체/글 매핑 |
| redirects | host/path/query 원 형태 보존, canonical signature 고유키, 내부 target, 301/410. 검수 전 비활성 |

폼의 실제 신청자·후원 결제·개인정보 저장은 이번 설계 범위에 추가하지 않는다.
영문은 별도 전체 콘텐츠 복제 없이 향후 번역 adapter/용어집 정책을 정한다.

## 독립 상태 축과 전환

| 축 | 값 | 전환·정책 |
|---|---|---|
| 보호 | in_care / deceased | 사망 전환은 같은 트랜잭션에서 hidden. 복구는 관리자 정정 사유 필요 |
| 입양 | available / adopted | 완료 배지 표시, 신청 불가. 재모집은 운영자 정정 및 이력 기록 |
| 신청 | open / under_review / closed | 심사 중은 입양 상태에 섞지 않음. 신청 버튼 숨김. 임보 정책은 확인 필요 |
| 게시 | draft / published / hidden / archived | 초안·숨김·보관은 익명 조회 불가. published는 보호 상태와 자원 검수를 만족해야 함 |

신청 가능 조건 후보:
`published && in_care && available && open && !deleted_at && 유효한 신청 URL`.
사망은 일반 운영자에게도 기본 숨김, 관리자에게만 상세 허용하는 방향으로
WK158999-17에서 역할 행렬을 구현한다. 상태 값/페이지 URL로 사망을 추정하지 않는다.
완료 개체는 공개 목록의 완료 탭 노출을 후보로 두고 클라이언트 확인을 남긴다.
공개 URL을 관찰했다고 신규 `publication_status=published`로 자동 이전하지 않는다.

업데이트는 `WHERE id=? AND version=?`, 성공 때 version을 올리고
각 변경된 축의 changed_at·이력을 함께 기록한다. 동일 값 재저장은 changed_at을 바꾸지 않는다.
공개/숨김은 CDN 작업과의 불일치에 대비해 원본 접근 차단부터 적용한다.

## 값·경계

- 종류 미식별은 임의 dog 대신 조사 원문을 보관하고 이전 검토 대상으로 둔다.
- 성별 미확인은 unknown. 조사에서 중성화/품종/체급 필드를 확인하여
  `neuter_status(neutered/intact/scheduled/unknown)`, `breed_label`, `size_label`을 추가했다.
  중성화 예정은 완료/미완료로 강제 변환하지 않는다. 품종을 종류 code로 저장하지 않는다.
- 생일 정확도 exact/month/year/estimated/unknown. 연도만 있으면 1월 1일+year로 표현하고
  정확한 생일처럼 화면에 표시하지 않는다. 미래 생일 거절은 서비스 검증이다.
- 나이만 관찰되면 `age_observed_months`와 `age_observed_on`을 함께 저장한다.
  범위·성견 등의 표현은 원문만 남기고 숫자를 만들지 않는다. 추정 나이와 생일 계산값을 구분한다.
- 체중은 kg DECIMAL(6,3), 0/음수 거절, 미확인 NULL. 측정일이 없으면 NULL.
- 사진 대표/순서가 관찰 불가능하면 원 DOM 순서 후보와 `needs_review`를 남긴다.
- 공유 메타는 공개 개체만 이름·사진·성별·표시 나이·kg·상태를 사용한다.
  비공개/사망이면 상세·OG·검색·관련글·첨부 모두 같은 접근 정책을 적용해야 한다.

## 수집→이전 매핑

| 조사 값 | 대상 | 모호하거나 없는 경우 |
|---|---|---|
| raw_name/species_label/sex_label | animals.name/species_id/sex | 원문 유지, 이름/종류 없으면 이전 보류 |
| birth_label/age_label/weight_label | birth_* / age_observed_* / weight_kg | 단위·정확도 검수 전 NULL |
| protection_label/adoption_label/application_label | 상태 3축 | 알려진 라벨만 매핑, 사망/심사 상태 추정 금지 |
| health/personality/care/rescue_* | 텍스트·구조 필드 | 없는 값 NULL, 전체 기사 복제는 권리 확인 후 |
| media[].source_url/position/alt | 출처 기록→권리 확인→업로드→media/연결 | URL만으로 ready asset 생성 금지 |
| related/application/video links | animal_content/external_links/신청 URL | URL 정확히 보존, 관계는 확인 후 |
| 게시판 id + 글 idx | source_records.source_key | `board:{board_id}:{idx}`, 종류 포함; 없으면 canonical URL hash |
| 원 host/path/query | redirects | query 정렬·추적키 제외 규칙을 시험 후 canonicalize, target 확정 전 disabled |

예제 공개 응답 후보:

```json
{"id":"generated-uuid","name":"합성 개체","species":"dog","sex":"unknown",
 "age":{"value_months":null,"precision":"unknown"},"weight_kg":null,
 "status":{"protection":"in_care","adoption":"adopted","application":"closed"},
 "can_apply":false,"gallery":[],"changed_at":"2026-10-08T12:00:00Z"}
```

## 미확정·검증 한계

CMS·계정 매핑, 완료 개체 노출, 임보 신청 규칙, 사진 보관기간·사용 권리,
공개 취소 CDN 허용시간, 실제 필드/이전량은 확인 필요하다.
DDL 테스트는 데이터 제약과 인덱스 설계의 실행 가능성을 확인한다.
상태 이력 원자성·권한·실 업로드·S3/R2·공개 취소·나이 계산 구현 검증은 후속 작업이다.

참고: [MariaDB constraints](https://mariadb.com/docs/server/reference/sql-statements/data-definition/constraint),
[WordPress post type의 공개/REST 설정](https://developer.wordpress.org/reference/functions/register_post_type/).

## 구현 1.5 · 명예의 전당 독립 분류

`animals.is_hall_of_fame`은 NOT NULL boolean, 기본 false, DB CHECK 0/1이다.
관리자/API 입력은 실제 boolean만 허용하고 DB 저장 경계에서 0/1로 변환한다.
기존 행에는 false가 적용되며 원 게시판 소속으로 보호·입양·신청 상태를 추정하지 않는다.
명예 탭 `honorary`는 flag=true, 일반 세 탭은 false로 중복을 제거한다.
모든 탭에 published/in_care/미삭제 조건을 적용한다. 신청은 기존 명시적 상태 축과
HTTPS 신청 경로로 판정한다. 합성 명예 37개의 available/closed는 테스트 선택이다.
