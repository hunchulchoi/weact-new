# agy 작업 지시 · WEACT 공개 사이트 조사 v1

먼저 아래 설계를 읽고, 그 구조를 보완할 공개 관찰 자료를 수집한다.

- docs/database-design.md / db/schema.sql
- docs/upload-design.md
- contracts/collection.schema.json / contracts/example-animal.json

## 목적·범위

실제 개체·게시글·메뉴·사진 구조와 현재 설계의 차이를 찾는다.
개체 필드, 상태 라벨, 갤러리 순서/이미지 URL, 외부 신청/영상/관련 링크,
원 URL의 게시판 복합 키와 메뉴/페이지 유형을 조사한다.
자료는 관찰 기록이며 실제 전체 데이터 이전/신규 사이트 게시 완료가 아니다.
공개 페이지의 HTML 구조와 URL만으로 내부 DB나 총 건수를 추정하지 않는다.

사용자는 공개 사이트 자료 조사와 로컬 기록 생성을 지시했다.
기존 .env/실 DB/S3/계정/개인정보는 조사에 필요하지 않으므로 읽지 않는다.
코드·SQL·설계·테스트·Git·Plane은 수정하지 않는다. 작업 결과는 collection/ 안에만 쓴다.

## 시작 URL

1. https://weactkorea.org/default/
2. https://weactkorea.org/default/adopt/dogs.php
3. https://weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=596&com_board_id=11
4. https://weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=256&com_board_id=11

위 상세 URL은 기존 실측 표본이다. 현재 내용이 달라졌거나 접근이 실패하면 그대로 기록한다.
합성 예제의 `__synthetic__` URL은 실제 사이트 주소가 아니므로 요청하지 않는다.

## 탐색 방법

- 일반 브라우저/HTTP의 공개 GET만 사용. robots.txt·응답 상태를 먼저 확인한다.
  동시성1, 요청 간2초 이상, 최대40개 페이지. 같은 URL 반복은 최대1회 추가.
- 가능하면 메인/입양 목록 및 실제 보이는 탭, 개체 상세8~12개,
  메뉴별 대표 페이지1개, 소식/후기 대표2~4개를 표본으로 조사한다.
  HTTP 도구가403이면 일반 브라우저에서 공개 화면을 확인할 수 있다.
  로그인·captcha·차단을 우회하거나 비공개 URL/숫자 게시글 번호를 순회하지 않는다.
- 링크로 발견한 URL만 따라간다. 탭 전환/더 보기 같은 정상 읽기 UI는 허용한다.
  문의/신청/후원 폼 제출, 운영사이트 변경, 테스트 계정/로그인, 부하/보안 시험은 금지한다.
- 외부 사이트는 링크 주소만 기록하고 접수 내용·사용자 정보는 읽지 않는다.
- 사진 바이너리 다운로드/재호스팅 없이 URL/alt/DOM 순서/확인된 치수·MIME·크기만 수집한다.
  측정값 미확인은 NULL. 화면 크기를 원본 치수로 기록하지 않는다.
  클라이언트 권리 확인 전 모든 media.rights_status는 pending이다.
- 데이터는 사실 필드와 직접 작성한 짧은 요약만 기록한다.
  기사 전문/긴 구조 사연/원 HTML 전체는 보관하지 않는다.
  evidence.quote는 페이지당 총160자 이내; locator와 출처 URL로 재확인 가능하게 한다.
- 목록 탭 이름만 보고 보호/입양/신청 상태를 확정하지 않는다.
  명시된 라벨의 원문을 보관한다. 미확인 값은 NULL, issues에 부족한 근거를 기록한다.

## 필드와 URL 규칙

페이지당 한 줄 JSON, schema_version=1.0. animal의 fields는 계약의20개 필드를
항상 포함하고 미확인은 NULL로 둔다. 다른 페이지의 fields에는 heading,
navigation_labels, visible_tab_labels, summary, observed_counts 같은 관찰 값만 둔다.
건수는 그 화면의 표본 건수로 표시하고 전체 이관 수량이라고 쓰지 않는다.
source_url은 실제 읽은 원 URL을 query 포함 그대로 보존한다.
canonical_url은 실제 canonical 태그가 확인될 때만 기록한다.
fetched_at은 실제 관찰 시각의 ISO8601+시간대이다.

게시판 상세는 `source_key=board:{com_board_id}:{com_board_idx}`.
board 정보가 없으면 URL을 정규화한 SHA256에 `url:` 접두사를 붙인다.
fragment·utm_*/fbclid/gclid를 제거하고 query 키를 정렬해 중복을 검사한다.
`com_board_id`/`com_board_idx` 등 콘텐츠 식별자는 보존한다.
동일 페이지를 다른 탭에서 발견했으면 한 record만 저장하고 출현 위치를 보고서에 기록한다.
이미지 position은 DOM 관찰 순서0부터, 개체 사진과 로고/아이콘/광고를 구분한다.

## 납품 파일

1. collection/records.jsonl — 계약에 맞는 공개 관찰 기록. 실패도 status=blocked/missing/error로 기록.
2. collection/url-inventory.csv — source_key/source_url/page_kind/status/discovered_from/notes.
3. collection/media-inventory.csv — source_key/source_url/kind/position/alt/width_px/height_px/byte_size/mime_type/rights_status.
4. collection/field-mapping.md — 실제 필드→후보 DB 필드, 누락/새 필드/원 라벨/변환 가정/근거 URL.
5. collection/report.md — 관찰 일시·도구·성공/실패 수·표본 범위·상태/갤러리/신청/URL 구조·설계 수정 제안·미확정 사항.

차단 시 억지로 채우지 말고 blocked record와 실패 보고서를 작성한다.
수집 도구/간단한 보조 스크립트가 필요하면 collection/ 내부에만 작성한다.
바이너리/개인정보가 없는 파일만 남긴다. 수집 실패를 성공으로 보고하지 않는다.

마지막에 아래 validator를 실행하고 오류를 수정하거나 미해결 이유를 보고서에 남긴다.

```sh
.venv/bin/python scripts/validate_collection.py collection/records.jsonl
```

완료 응답에는 생성 파일, 성공/차단 페이지 수, validator 결과, 주요 설계 수정 제안을 짧게 보고한다.
