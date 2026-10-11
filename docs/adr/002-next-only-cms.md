# ADR-002 · Next.js 단독 CMS 전환

상태: **채택** · 2026-10-11 · 사용자 결정

## 결정

최종 제품에서 WordPress 코어, PHP 플러그인, WordPress 인증, API 및 런타임을 제거한다. Next.js가 관리자와 공개 콘텐츠의 유일한 애플리케이션 런타임이 된다. 필요한 CMS 기능만 구현하며 WordPress 전체 기능을 복제하지 않는다.

운영 저장소는 승인된 Stage PostgreSQL과 MinIO를 사용한다. 로컬 PostgreSQL/MinIO를 운영 경로로 만들지 않는다. 기존 콘텐츠 UUID, 공개 URL, 분류와 상태 의미, 동물 연결 및 사진 저장 키를 보존한다. 기존 자료를 읽기 전용으로 대사하고, 한 콘텐츠에 정본 writer를 하나만 둔다. 이중 쓰기는 허용하지 않는다.

## 현재 상태

현재 브랜치는 Stage WordPress 제거 상태가 아니다. 공개 루트는 Next 홈페이지로 연결되며 기존 `/?view=stories`, `/?view=about|volunteer|donate`, `/?content=<UUID>` URL을 Next 화면에 전달한다. 공개 소식·상세, 고정 페이지와 개체 목록·상세는 Next의 PostgreSQL public read model을 사용하고, Next 검색 SSR·자동완성도 PostgreSQL catalog와 OpenSearch Nori를 직접 사용한다. 이 화면들은 기존 데이터와 사진의 실제 Stage 노출까지 수용시험된 상태는 아니다. `/admin/owned-drafts`는 Next 자체 로그인과 owner-only 초안 목록·편집·게시/철회 경로다. Next 초안 게시 스냅샷 reader는 새 Next 콘텐츠만 읽으며 기존 WordPress UUID나 URL을 가져오지 않는다. 지원하지 않는 구형 일반 글쓰기 API는 Next 세션 검증 후 410으로 끝내며, 구형 개체·클라이언트 권한·본문 미리보기·링크 API도 410으로 종료한다. 이 구형 API 그룹은 WordPress로 전달하지 않는다. 이전 prototype 화면은 두 Compose 모두 비활성화했다. 일부 관리자 하위 화면은 아직 전환 안내만 보여준다.

Next 전용 기반으로 PostgreSQL 초안·세션·계정 자격 증명, 자체 로그인, 초안 create/update/preview, owner-only publish/revoke, 초안 목록/수정, MinIO S3 adapter, 초안용 비공개 이미지 업로드·전달이 연결돼 있다. 공개 기사 사진은 PostgreSQL media manifest와 MinIO 파생 이미지로 제공하며 명시적 공개·권리 증거가 없는 자료는 숨긴다. 게시판 layout과 일정·팝업은 Next/PostgreSQL을 사용한다. 공개 홈·고정 페이지와 PostgreSQL catalog/Nori 검색도 Next 화면에서 동작한다. 로컬 Compose와 정본 배포 Compose는 모두 Next 컨테이너만 정의하며 Stage 스토리지 네트워크를 외부로 사용한다. 실제 레거시 corpus와 동물·미디어 rights manifest 적재, UUID/원본 URL census, 계정/역할 전체 이관 및 관리자 일부 기능의 Next 이전은 남아 있다.

CP500 manifest는 고정된 구 코드에서 오프라인 43개 검사를 통과시켰지만 `actualStageCalls=0`, `actualHttpAcceptance=false`, `actualDatabaseWrites=0`이다. 선행 CP498 영수증은 Portainer에서 fixture 복사 컨테이너와 볼륨 조회가 404여서 `sourceUnavailable`로 종료했고, fixture 생성·세션 발급·HTTP 초안 실행은 시도하지 않았다. 따라서 CP500은 Stage 정리 증거나 실제 Stage 수용시험이 아니다.

2026-10-11 추가 read-only 확인에서 Portainer의 `/postgres` 컨테이너는 TLS를 제공하지 않는 것으로 응답했다. PostgreSQL 호스트 포트 5432는 전체 인터페이스에 바인딩되어 있고, 컨테이너는 다른 앱도 연결된 비격리 `postgres_default` 브리지에 있다. Next `parseCmsPostgresConfig`는 `sslmode`를 요구하므로 현재 확인된 접속 경로는 앱에서 사용할 수 없다. TLS 설정이나 분리·검증된 DB 네트워크 경로를 먼저 제공해야 한다. TLS handshake만 시도했고 DB 비밀번호는 보내지 않았으며, Portainer 상태 조회 외 DB/MinIO 쓰기·DDL·배포는 없었다. 앱 DB/schema의 현재 존재 상태는 이 검사로 확인하지 못했다.

같은 시각 Portainer의 `weact-new` 컨테이너 조회에서는 Stage가 `/data/compose/38/compose.deploy.yaml`과 기존 `compose.next-cms.deploy.yaml` 두 파일을 함께 읽고 있었다. Next와 함께 WordPress, nginx, wp-cli 컨테이너가 실행 중이다. 따라서 `feat/next-cms`의 Next-only `compose.deploy.yaml`은 목표 구성이며, Stage 라우팅은 아직 전환되지 않았다. 게시물 이미지와 남은 관리자 경로가 아직 WordPress를 호출하므로 이 스택을 지금 갱신하면 일부 화면/미디어가 중단될 수 있다.

같은 날 원본 MariaDB의 TLS 연결도 `--ssl --ssl-verify-server-cert`로 검사했으며 서버 인증서가 self-signed여서 검증이 실패했다. Portainer HTTPS는 유효한 인증서로 연결됐고, 읽기 전용 Docker inspect는 공유 MariaDB 컨테이너와 `/etc/mysql/conf.d/wordpress.cnf` 마운트를 확인했지만 그 설정에 CA/certificate 경로는 없었다. MariaDB 로그인이나 SQL 요청은 보내지 않았다. 따라서 기존 `content UUID ↔ source post ID ↔ 게시판 URL` 매핑도 아직 안전하게 추출되지 않았다. 로컬 수집 자료에는 게시판 URL·본문·미디어 URL이 있지만 `content_id`, `source_post_id`, 검증된 공개 미디어 권리/키 연결이 없다. 인증된 원본 DB export는 검증 가능한 CA 또는 승인된 터널/격리 경로가 준비된 뒤에만 진행한다.

## 전환 순서

1. Next 편집기에서 MinIO 업로드와 Next media URL 삽입·서빙을 완성하고 권리 상태를 연결한다.
2. 기존 WP 정본과 `weact_contents` 읽기 모델을 전수 대사해 PostgreSQL 이관 snapshot/schema/importer를 만든다. UUID, `/?content=`, `/?animal=`, `/?view=`, 5개 레거시 `(board, idx)` 301 매핑, 분류/날짜, 동물 관계, 첨부 UUID/MinIO key, tombstone과 접근 제한을 보존한다.
3. 기존 계정·역할·콘텐츠별 접근 규칙을 명시적 Next actor/grant로 매핑한다. 이름/역할 추측이나 임의 권한 승격을 금지한다.
4. Next PostgreSQL public/admin readers, writers, media authorization, redirects 및 기존 정본 URL root dispatcher를 연결한다. 외부/미등록 저장소 fallback 없이 닫히게 한다.
5. Next에서 필요한 CMS public site, 관리자 기능, Nori 검색/하이라이트를 WordPress/PHP 호출 없이 검증한다. 조회/수정/게시 권한과 HTTP/SEO 상태 계약을 대조한다.
6. credentialed migration을 하기 전에 독립 Stage DB와 사전·사후 전체 UUID/행수/hash/URL/미디어키 census, 롤백 가능한 단일-writer cutover runbook, 실제 파일럿 격리/정리 증거를 확보한다. CP500 현재 증거는 이 gate를 충족하지 않는다.
7. 승인된 Next-only compose로 호스트 라우팅을 전환하고 WordPress, nginx FastCGI, wp-cli, PHP 플러그인/저장/API 경로와 WP 데이터 의존을 제거한다. 이 경로를 실제 HTTPS에서 acceptance 한 뒤에만 전환 완료로 본다.

현재 `feat/next-cms`는 TDD 체크포인트로 커밋·push한다. migration 파일은 저장소에만 있고 Stage 적용은 관찰되지 않았다. CP500 실제 호출 0이 cleanup 결과를 증명하지 않으며 Stage PostgreSQL TLS와 원본 MariaDB 인증서 검증 경로도 수용되지 않았으므로 Stage DB/MinIO 쓰기와 배포는 하지 않는다. 합성/오프라인 검사 결과를 Stage 검증으로 표현하지 않는다.

## 임시 코드 경계

기존 WordPress adapter가 운영 중인 전환 기간의 보안 수정은 그 임시 경로를 방어할 수 있지만, Next-only 전환 완료나 MVP 범위 확장으로 기록하지 않는다. PHP 전용 guard와 proxy는 최종 전환 시 제거 대상이다.
