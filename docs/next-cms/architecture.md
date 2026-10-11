# Next.js CMS 전환: 정본과 단계별 경계

관련 Plane: WK158999-49–65, M10. 개발 브랜치: `feat/next-cms`. CP95 기준.

## 현재 원천과 쓰기 권한

소식과 안내 페이지의 정본은 WordPress `weact_story`/`weact_page`입니다.
`weact_contents`는 공개용 읽기 모델이며 비공개 글, 리비전, 본문 메타 전체를 대신하지 않습니다.
개체·개체 사진은 기존 도메인 서비스가 관리합니다. WP 첨부 사진과 도메인 사진의 UUID는 별도 체계입니다.

G1의 Next.js 서버는 기존 서비스 어댑터를 사용합니다. DB 정본 변경, 직접 WP 테이블 쓰기,
이중 쓰기, 새로운 ORM 스키마 생성은 도입하지 않습니다. 기존 MariaDB/단계 서버 MinIO/Nori를 유지합니다.
G2에서 전수 조사와 역사·충돌·권한 보존을 검증한 뒤 새 정본 서비스의 최소 변경안을 정합니다.

## 구현한 경계

- App Router와 한국어 관리 목록, Tiptap 편집 도구의 실행 기반.
- 서버 전용 설정/원천 어댑터. 외부 입력으로 원천 호스트를 바꾸지 못하며 리디렉션, 크기 초과,
  HTML 오류 페이지와 잘못된 JSON은 실패 처리합니다. 서버 설정을 브라우저에 전달하지 않습니다.
  [공통 통신 대기 제한](../next-cms-transport-timeouts.md)은 headers·본문 전체 읽기와 늦은 결과 사용을 제한합니다.
- `/admin`과 개인 자료 API는 기존 native WordPress 세션과 resource/객체별 온라인
  권한을 확인합니다. 익명은401, 권한 철회는403, 승인 범위를 벗어난 객체는404입니다.
  [인증 경계](../next-cms-auth-boundary.md)와 [조회 중 철회](../next-cms-read-revocation.md)를 따릅니다.
- 저장·생성·상태 변경·managed 이력 복원은 정확한 UUID 소유 fixture에서 원자적으로
  검증했습니다. 고객 콘텐츠 쓰기는 disabled이며 단일 writer 전환은 아직 수행하지 않았습니다.
  [저장 경로](../next-cms-write-paths.md)와 [실제 복원 HTTP](../next-cms-revision-http.md)에 범위를 기록합니다.
- [현재 세션 로그아웃](../next-cms-logout.md)은 콘텐츠 권한·쓰기 gate와 별도로 native
  토큰 하나만 종료합니다. 비밀번호 로그인 폼·메일 복구·패스키 검증을 대신하지 않습니다.
- [개체관리 읽기](../next-cms-animals.md)는 native 개체 권한과 도메인 UUID/version을
  사용합니다. 관리 전체를 기본으로 하며 공개 입양 분류와 네 운영 상태를 구분합니다.
  [목록 URL 복원](../next-cms-animal-grid-navigation.md)은 검색·상태·페이지·UUID 상세와 온라인 뒤로/앞으로 복원을 지원하고, 이름 편집 중 이탈과 저장/로그아웃/IME 탐색을 제어합니다.
  [상태 이력](../next-cms-animal-history.md)은 현재 개체 버전과 온라인 권한을 재검사해 읽습니다.
  [연결된 개체 사진](../next-cms-animal-photos.md)은 인증 프록시와 반환 전 관계/무결성 검사를 거칩니다.
  [저장 전 SQL 실패 처리](../next-cms-repository-query-failures.md)는 잠금·사진 집계 오류를 쓰기로 이어지지 않게 합니다.
  [이름 수정](../next-cms-animal-name.md)은 native 소유 fixture CAS·receipt와 Next API/화면을 연결하고 실제 native CLI에서 검증했습니다.
  실제 이름 저장 HTTP/브라우저·연결 손실 주입과 상태 편집, 홈·후원 어댑터는 남아 있습니다.
- `/prototype`은 명시적 환경 설정에서만 열리는 합성 자료 화면입니다. 저장은 브라우저 메모리에서만
  유지되고 실제 자료·사진 업로드·미리보기와 연결되지 않습니다. 고객 원본 이전 증거로 사용하지 않습니다.
- 지원하지 않는 본문 구조는 안전한 읽기 전용 HTML과 원문 SHA256을 만듭니다.
  사진 식별자, 캡션, 표를 삭제하는 변환을 저장 가능한 결과로 취급하지 않습니다.
- [목록 탐색](../next-cms-grid-navigation-plan.md)은 검색·상태·정렬·페이지·글 선택을 URL로 복원하고 뒤로/앞으로 이동에서 원천을 다시 읽습니다. 보조 열 선택은 화면 메모리에만 유지하며 진행 중 쓰기·업로드·한글 조합에서는 화면 이동을 차단합니다.
- [대시보드](../next-cms-dashboard.md)는 계정별 현재 개체 집계와 소식 분류별 최근 수정 글을 연결합니다.
  후원은 미연동으로 표시하고 관리 목록과 상세를 같은 원천 권한으로 엽니다.

- [팝업 관리](../next-cms-popup-plan.md)는 독립 메뉴·한국시간 기간·초안/사용/중단 편집과 소유 option collection CAS를 연결했습니다. 고객 팝업 정본 이관과 공개 사이트 노출은 남아 있습니다.

- [일정 관리](../next-cms-schedule-plan.md)는 독립 메뉴·한국시간 일정 편집·장소/링크·초안/사용/중단과 소유 collection CAS를 연결했습니다. 운영 정본/공개 일정 연결은 남아 있습니다.

## 전환 단계와 남은 범위

### Next 고정 페이지와 동물 공개 조회 전환 상태

`/public/pages/[page]`와 `/public/animals/[id]`의 본문·현재 사진 manifest 조회는 이제
WordPress HTTP API 대신 PostgreSQL `weact_cms.cms_legacy_public_pages`,
`cms_legacy_public_animals`, `cms_legacy_public_animal_media`를 읽습니다.
추가 DDL은 [`20261011_007_legacy_public_read_models.sql`](../../db/migrations/20261011_007_legacy_public_read_models.sql)입니다.
동물 사진 바이트는 DB의 현재 권한 승인 manifest를 다시 확인한 뒤 MinIO S3 호환 API에서
정확한 `weact-new/` 객체 키를 읽고 SHA256·WebP 구조·치수를 확인합니다. 공개 사진 목록은
`authorized`/`self_created` 권리 상태와 증거가 모두 있는 공개 사진만 반환합니다.

이 구현은 데이터 이전이나 Stage 반영 완료를 뜻하지 않습니다. 신규 테이블은 아직 Stage에
적용·적재되지 않았으며, 미등록 자료는 공개 fallback 없이 404 또는 안전한 503으로 닫힙니다.
다음 외부 승인 gate를 통과하기 전에는 이 경로를 운영 cutover 완료로 보지 않습니다.
오프라인 사전 검증은 [prepare_legacy_public_read_models.py](../../scripts/migration/prepare_legacy_public_read_models.py)가
페이지·동물·사진 identity, 기존 UUID/URL/object key 보존 및 개별 사진의 rights evidence를 검증하고,
하나라도 모르면 DDL 실행용 batch를 출력하지 않습니다. 현재 수집 파일에는 승인된 identity map이
없어 preflight가 `blocked`를 반환합니다.

1. 수집 manifest에서 페이지 slug와 원본 URL, 기존 animal UUID·legacy animal id·canonical URL,
   attachment identity를 1:1 대조하고 중복·충돌·누락을 보고합니다. 원본 UUID·URL·source object key를 재발급하거나 정규화해 덮어쓰지 않습니다.
2. 각 사진의 `source_object_key`, 새 bucket에서 읽을 `object_key_320/640`, asset UUID/version,
   SHA256·치수·alt 순서를 검증합니다. MinIO에 대상 객체가 있고 저장 키가 승인된 `weact-new/` scope에
   속하는지 read-only로 확인합니다.
3. `rights_status` 기본값 `pending`을 보존합니다. 서면 권리 근거나 자체 제작 확인이 있는
   개별 자료만 `authorized` 또는 `self_created`로 승인합니다. 애매한 사진은 가져오더라도 비공개로 둡니다.
4. DDL·import batch를 승인된 절차로 적용한 뒤 실제 데이터/권리 개수와 UUID·URL·객체 키 집합을
   이중 대조하고 기존 공개/비공개 상태를 검증합니다. 이 작업에서는 Stage DB/S3를 쓰지 않았습니다.

동물 공개 **목록** `/public/animals`는 별도 작업으로, 아직 기존 WP 도메인 API를 읽습니다.
이 문서의 직접 PostgreSQL 전환 범위는 고정 안내 페이지와 동물 상세/사진입니다.

1. G0: 실제 DDL, WP 정본/읽기 모델 차이, 원문·미디어·계정·리비전 전수 조사를 확정합니다.
2. G1: 공통 API 계약과 소식/안내 페이지 인증, 개체 전용 읽기 어댑터를 연결했습니다.
   개체 편집·홈·후원·계정/위임 관리 어댑터, 로그인/복구/패스키 검증은 남아 있습니다.
3. G2: 소유 fixture의 역사/충돌·HTML/블록/사진 보존을 검증했습니다. 고객 corpus 전수,
   임포트 재실행과 변경분, 실제 한국어 OS IME 검수는 남아 있습니다.
4. G3: 기존 `/?animal=UUID`, `/?content=UUID`, `/?view=key`, 레거시 board/idx,
   검색·캐시·비공개 미리보기 호환을 확인합니다. 새 clean URL은 아직 채택하지 않았습니다.
5. G4/G5: 전수 대조와 승인 후 단일 쓰기 권한을 전환합니다. 전환 후 신규 자료도 되돌릴 수 있어야 합니다.
6. G6: 검수/복구가 끝난 뒤 WP 런타임 제거 여부를 결정합니다.

기존 패스키의 RP ID·origin·사용자 핸들, 승인 기기와 철회 정책은 별도 조사 대상입니다.
계정 복사나 WP administrator의 자동 개발자 승격을 가정하지 않습니다.

- [게시글 일괄 공개·숨김](../next-cms-bulk-publication.md): 현재 페이지 선택, 개별 인가/CAS 경로의 순차 처리, 애매한 결과의 동일 요청 재확인.

- [대시보드 최근 글과 현황 목록 이동](../next-cms-dashboard-content.md): 최근 공개/수정 기준 구분, 동일 조건의 목록 링크, 로그아웃 시 조회 취소.
