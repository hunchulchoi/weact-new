# ADR-002 · Next.js 단독 CMS 전환

상태: **채택** · 2026-10-11 · 사용자 결정

## 결정

최종 제품에서 WordPress 코어, PHP 플러그인, WordPress 인증, API 및 런타임을 제거한다. Next.js가 관리자와 공개 콘텐츠의 유일한 애플리케이션 런타임이 된다. 필요한 CMS 기능만 구현하며 WordPress 전체 기능을 복제하지 않는다.

운영 저장소는 승인된 Stage PostgreSQL과 MinIO를 사용한다. 로컬 PostgreSQL/MinIO를 운영 경로로 만들지 않는다. 기존 콘텐츠 UUID, 공개 URL, 분류와 상태 의미, 동물 연결 및 사진 저장 키를 보존한다. 기존 자료를 읽기 전용으로 대사하고, 한 콘텐츠에 정본 writer를 하나만 둔다. 이중 쓰기는 허용하지 않는다.

## 현재 상태

Next 앱은 관리자 UI와 서버 입력 검증을 제공하지만, 현재 읽기·쓰기·로그인·미디어 경로 대부분이 WordPress REST/PHP 서비스에 위임되어 있다. 따라서 현재 브랜치는 WordPress 제거 상태가 아니다.

`OwnedCmsDraftService`는 새로운 Next 소유 UUID 초안에 대한 프레임워크 독립 계약과 원자 저장 포트를 제공한다. 실제 PostgreSQL 스키마/adapter, 인증 제공자, HTTP route 및 UI wiring은 아직 연결되지 않았다. 기존 WordPress 객체는 자동으로 새 ID나 Next 정본으로 변환하지 않는다.

2026-10-11 읽기 전용 Stage PostgreSQL 확인에서 기본 `postgres` DB에 앱 테이블이 없고 DB 목록에 `weact` DB가 없음을 관찰했다. Stage DB 생성·DDL 적용은 하지 않았다. CP500 파일럿 정리 증거도 미확인 상태라 Stage 쓰기는 보류한다.

## 전환 순서

1. Next 소유 콘텐츠·권한·revision·idempotency 계약을 테스트로 고정한다.
2. 기존 UUID/URL/사진 키를 보존하는 PostgreSQL schema와 단일 write adapter를 만든다.
3. WordPress 없이 동작하는 계정, 세션, 역할/콘텐츠 권한 확인을 연결한다.
4. Next API와 관리자 편집기, 미리보기, 게시/숨김/휴지통, 리비전을 새 저장소에 연결한다.
5. Next 미디어 API가 기존 key 구조의 MinIO 객체를 권한 확인 후 직접 제공하도록 연결한다.
6. 기존 콘텐츠·분류·작성자·날짜·사진 연결을 읽기 전용으로 대사하고, 승인된 단일 writer 전환 및 롤백을 검증한다.
7. 공개 URL·SEO·검색 계약을 유지하며 Next를 유일한 앱 런타임으로 배포한다.
8. 전환 승인 후 WordPress 컨테이너, 플러그인, PHP 저장/API 경로를 제거한다.

각 단계는 독립적인 TDD 체크포인트로 커밋한다. 실제 저장소와 Stage 배포 검증은 외부 자원과 안전 게이트가 준비되기 전까지 합성 포트 테스트와 구분한다.

## 임시 코드 경계

기존 WordPress adapter가 운영 중인 전환 기간의 보안 수정은 그 임시 경로를 방어할 수 있지만, Next-only 전환 완료나 MVP 범위 확장으로 기록하지 않는다. PHP 전용 guard와 proxy는 최종 전환 시 제거 대상이다.

