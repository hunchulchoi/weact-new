# 위액트 Next.js CMS

Next.js 애플리케이션만으로 공개 사이트와 필요한 CMS 기능을 제공하는 전환 작업입니다. WordPress, PHP-FPM, WP-CLI는 앱 이미지나 로컬 Compose에 포함하지 않습니다. 기존 공개 URL과 콘텐츠 UUID를 유지하며 PostgreSQL, MinIO, OpenSearch/Nori는 승인된 공용 Stage 서비스를 연결합니다.

## 현재 구현 상태

- 공개 콘텐츠 목록·상세·검색은 PostgreSQL 읽기 모델과 Nori 검색을 사용합니다.
- 로그인 세션, 초안, 게시·철회, 일정, 게시판 레이아웃, 팝업은 Next 서버와 PostgreSQL을 사용합니다.
- 새 초안 미디어는 owner-scoped MinIO 저장 경로를 사용합니다. 공개 동물·콘텐츠 사진은 PostgreSQL 권리 manifest와 MinIO 파생 파일을 확인합니다.
- 기존 첨부 media key의 전수 매핑, 권리 증거와 원문 UUID/URL 대사는 진행 중입니다. 확인되지 않은 레거시 이미지 경로는 공개하지 않습니다.
- Stage 라우팅은 아직 Next-only compose로 전환되지 않았습니다. PostgreSQL TLS 및 기존 원본 자료 인증 경로가 확인된 뒤 운영 인수 절차를 진행합니다.

## 개발

Node **24.21.0**, Next **16.4.0**, React **19.3.0**, Tiptap **3.31.4**를 사용합니다. 로컬 PostgreSQL이나 MinIO를 띄우지 말고 `.env.next.example`에서 승인된 Stage 연결 값을 설정합니다.

```sh
cp .env.next.example .env.next
bash scripts/dev/up.sh
```

필수 서버 환경 변수는 `WEACT_CMS_DATABASE_URL`, `WEACT_CMS_PUBLIC_ORIGIN`, MinIO 자격 증명과 버킷 이름입니다. 검색은 `WEACT_CMS_NORI_ENDPOINT`를 사용합니다. DB URL은 서버 인증서를 검증하는 `sslmode=verify-full`이어야 합니다. WordPress API 주소를 설정하지 않습니다. Compose는 쓰기 제한과 prototype 비활성 상태로 앱을 시작합니다.

환경을 설정한 뒤 `apps/cms`에서 실행합니다.

```sh
npm ci
npm run typecheck
npm test
npm run build
```

## 배포 구성

`compose.deploy.yaml`은 `next-cms` 하나만 빌드하고 Traefik, PostgreSQL, MinIO, OpenSearch 네트워크를 외부 리소스로 연결합니다. 이미지 빌드 컨텍스트는 `apps/cms`입니다. `.env`와 자격 증명을 이미지에 포함하지 않습니다. 로컬 구성은 `compose.yaml`과 `scripts/dev/up.sh`를 사용합니다.

Stage PostgreSQL이 검증 가능한 TLS 인증서를 제공하지 않으면 연결을 진행하지 않습니다. TLS 검증을 끄거나 기존 WordPress 컨테이너를 제거해 Stage에서 전환을 시도하지 않습니다. 실제 전환에는 원문/미디어 매핑, 백업·복구 증거, 권한 대사와 HTTPS 수용 확인이 필요합니다. 세부 현황과 검증 경계는 [전환 ADR](../../docs/adr/002-next-only-cms.md)과 [개발 환경 문서](../../docs/development-environment.md)를 따릅니다.

## 브라우저 검증

브라우저 회귀 검사는 repo 루트에서 명시적으로 실행합니다.

```sh
WEACT_NEXT_CMS_TEST_URL=http://127.0.0.1:18080 .venv/bin/python -m unittest tests.test_next_cms_browser -v
```

합성 fixture와 단위 테스트는 실 Stage 원문 이관, 권리 승인, 계정 역할 대사 또는 운영 수용시험을 대신하지 않습니다.
