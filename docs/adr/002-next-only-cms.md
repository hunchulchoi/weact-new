# ADR-002 · Next.js 단독 CMS 전환

상태: **채택** · 2026-10-11 · 사용자 결정

## 결정

최종 제품에서 WordPress 코어, PHP 플러그인, WordPress 인증, API 및 런타임을 제거한다. Next.js가 관리자와 공개 콘텐츠의 유일한 애플리케이션 런타임이 된다. 필요한 CMS 기능만 구현하며 WordPress 전체 기능을 복제하지 않는다.

운영 저장소는 승인된 Stage PostgreSQL과 MinIO를 사용한다. 로컬 PostgreSQL/MinIO를 운영 경로로 만들지 않는다. 기존 콘텐츠 UUID, 공개 URL, 분류와 상태 의미, 동물 연결 및 사진 저장 키를 보존한다. 기존 자료를 읽기 전용으로 대사하고, 한 콘텐츠에 정본 writer를 하나만 둔다. 이중 쓰기는 허용하지 않는다.

## 현재 상태

현재 브랜치는 WordPress 제거 상태가 아니다. `/admin`과 기존 관리자 하위 화면, 콘텐츠 조회, 동물/팝업/일정, 미디어, 검색은 여전히 WordPress 서비스에 의존한다. 공개 Next 화면은 일부 pilot route만 제공한다.

Next 전용 기반은 추가됐다. PostgreSQL runtime은 초안, 세션, 계정 자격 증명, identity adapter를 만들고 readiness는 WordPress 대신 Stage 전용 `weact` PostgreSQL을 확인한다. Next 로그인은 기존 비밀번호 해시를 검증하고 불투명 세션을 발급한다. 새 UUID 콘텐츠의 초안 생성·수정·미리보기, owner-only 첫 게시·철회 서비스가 연결돼 있다. 공개 스냅샷 reader와 S3 object-store adapter도 구현됐지만 공개 reader route, 게시/철회 HTTP route와 저장 권한, 미디어 manifest·업로드 route는 아직 완성되지 않았다. 기존 WordPress 객체를 자동으로 새 ID나 Next 정본으로 변환하지 않는다.

2026-10-11 읽기 전용 Stage PostgreSQL 확인에서 기본 `postgres` DB에 앱 테이블이 없고 DB 목록에 `weact` DB가 없음을 관찰했다. Stage DB 생성·DDL 적용은 하지 않았다. CP500 파일럿 정리 증거도 미확인 상태라 Stage 쓰기는 보류한다.

## 전환 순서

1. Next-owned draft/publication/session schema와 서비스의 잔여 HTTP/API 연결을 마친다.
2. Next 미디어 manifest와 업로드·서빙·철회 흐름을 MinIO에 연결한다.
3. CMS에 필요한 기존 콘텐츠·분류·작성자·날짜·사진 연결을 읽기 전용으로 대사해 PostgreSQL로 옮긴다.
4. 공개 목록·상세·고정 페이지·검색과 관리자 편집기/콘텐츠 목록을 Next 저장소에 연결한다.
5. 현재 CMS 사용자를 확인해 계정·역할·콘텐츠 권한을 이관하고 게시 권한 정책을 확정한다.
6. 공개 URL·SEO 계약, 단일 writer 전환 및 롤백을 검증한다.
7. 승인된 Next-only compose로 앱 호스트 전체를 전환하고 WordPress 컨테이너·플러그인·PHP 저장/API 경로를 제거한다.

현재 `feat/next-cms`는 각 단계의 TDD 체크포인트로 커밋·push한다. `weact` PostgreSQL schema/migrations는 아직 Stage에 적용되지 않았고 CP500 파일럿 정리 증거도 미확인이다. 따라서 Stage DB/MinIO 쓰기 및 배포는 하지 않았으며, 합성 포트 테스트 결과를 실제 Stage 검증으로 표현하지 않는다.

## 임시 코드 경계

기존 WordPress adapter가 운영 중인 전환 기간의 보안 수정은 그 임시 경로를 방어할 수 있지만, Next-only 전환 완료나 MVP 범위 확장으로 기록하지 않는다. PHP 전용 guard와 proxy는 최종 전환 시 제거 대상이다.
