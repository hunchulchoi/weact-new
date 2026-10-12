# ADR-002 · Next.js 단독 CMS 전환

상태: **채택** · 2026-10-11 · 사용자 결정

## 결정

최종 제품에서 WordPress 코어, PHP 플러그인, WordPress 인증, API 및 런타임을 제거한다. Next.js가 관리자와 공개 콘텐츠의 유일한 애플리케이션 런타임이 된다. 필요한 CMS 기능만 구현하며 WordPress 전체 기능을 복제하지 않는다.

운영 저장소는 승인된 Stage PostgreSQL과 MinIO를 사용한다. 로컬 PostgreSQL/MinIO를 운영 경로로 만들지 않는다. 기존 콘텐츠 UUID, 공개 URL, 분류와 상태 의미, 동물 연결 및 사진 저장 키를 보존한다. 기존 자료를 읽기 전용으로 대사하고, 한 콘텐츠에 정본 writer를 하나만 둔다. 이중 쓰기는 허용하지 않는다.

## 현재 상태

2026-10-12 Stage canonical cutover 완료: `weact-new.devfor.link`는 Portainer stack `#48`의 Next-only `compose.deploy.yaml`만 실행한다 (`next-cms` 단독, healthy). 구 Stack `#38` WP/nginx/wpcli는 제거됐고 `weact-new_wp_data` 볼륨만 롤백용으로 보존한다. 저장소 WP 런타임 입력은 `tools/legacy-wp-runtime/`, WP PHP export는 `tools/legacy-wp-export/`로 격리했다. Next 죽은 `/wp-json` adapter는 라우트에 묶이지 않은 것부터 삭제했다. `wordpress-password-hash`와 catalog provenance `source:'wordpress'` 라벨은 유지한다.

공개 루트·`/?view=*`, 소식/개체/고정 페이지는 PostgreSQL public read model로 서빙한다. cutover 시점 행수: catalog 855(published 629), animals 155 published, pages 4 published, content_media 1194(전부 rights pending → 텍스트만 공개), animal_media 0. 본문/개체 사진 권리 게이트와 후보 호스트 `weact-next` 정리는 후속 이슈다.

Stage PostgreSQL은 공유 `postgres` 호스트에 `sslmode=disable` + `WEACT_CMS_PG_INTERNAL_PLAINTEXT=1`로 접속한다(앱이 빌드타임 env 인라인을 피하도록 동적 키 사용). MinIO·OpenSearch Nori는 외부 네트워크 부착. `/api/health/ready` 200 + 홈/스토리/동물/로그인 HTTPS 스모크 통과를 cutover 증거로 본다.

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
