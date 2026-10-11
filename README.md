# WEACT Next CMS

Next.js가 관리자 CMS와 공개 사이트를 제공합니다. CMS 인증, 권한, 편집 데이터와 발행 상태는 PostgreSQL에서 관리하고, 사진은 MinIO에 저장하며, 검색은 PostgreSQL과 OpenSearch Nori를 사용합니다. 기존 글 UUID·공개 URL·미디어 키는 이관 호환 데이터로 보존합니다.

## 현재 상태

`compose.yaml`과 `compose.deploy.yaml`은 Next.js 서비스만 실행합니다. 로컬 개발 Compose도 PostgreSQL, MinIO, OpenSearch를 새로 띄우지 않고 승인된 공유 Stage 서비스에 연결합니다.

Stage 트래픽은 아직 Next로 전환되지 않았습니다. 2026-10-12 확인에서 Portainer Stack #38은 기존 WordPress/nginx/WP-CLI 구성을 사용하고 있었습니다. Stage PostgreSQL 연결은 되지만 TLS가 꺼져 있고 전용 `weact` 데이터베이스가 없어 Next의 `sslmode=verify-full` 연결, 마이그레이션, 자료 적재를 실행하지 않았습니다. Next 배포 설정이 존재한다는 사실은 Stage 컷오버 완료를 뜻하지 않습니다.

전환 요건은 [Next 단독 CMS ADR](docs/adr/002-next-only-cms.md), [Stage 배포 및 인수 조건](docs/next-cms-stage-deployment.md), [앱 실행 안내](apps/cms/README.md)에 기록합니다.

## 실행 환경

로컬 환경은 승인된 PostgreSQL·MinIO·OpenSearch 연결 정보를 `.env.next`에 설정합니다. 자격 증명은 저장소에 넣지 않습니다.

```sh
cp .env.next.example .env.next
bash scripts/dev/up.sh
```

현재 Stage PostgreSQL의 TLS/전용 DB 조건이 충족되지 않아 실제 CMS 연결은 사용할 수 없습니다. 이 조건이 준비되기 전에는 Stage 자료를 변경하거나 이관하지 않습니다.

## 검증

CMS 코드는 `apps/cms`에서 실행합니다.

```sh
cd apps/cms
npm ci
npm test -- tests/legacy-article-redirect.test.ts
npm run typecheck
npm run build
cd ../..
python3 -m unittest tests.test_environment -v
```

변경할 기능의 Vitest 파일을 먼저 실패시키고 구현 후 해당 파일과 타입 검사·빌드를 실행합니다. 오래된 WordPress/PHP fixture는 Stage 인수 증거와 일회성 이관 도구에 남아 있을 수 있지만 Next 앱의 배포 또는 실행 절차로 사용하지 않습니다.

## 자료와 데이터

- [PostgreSQL 마이그레이션](db/migrations/)
- [데이터베이스·업로드 설계](docs/database-design.md), [MinIO 미디어 구현](docs/media-implementation.md)
- [Agy 수집 지침](docs/agy-collection-task.md), [수집 데이터 계약](contracts/collection.schema.json)
- [콘텐츠·계정 가져오기와 Stage 인수 조건](docs/next-cms-stage-deployment.md)

수집 사진은 권리 승인, 원본/파생 미디어 키와 매핑 확인 후에만 공개합니다. 기존 콘텐츠 식별자와 이미지 URL 호환 경로는 Next에서 검증하며, 원본 서비스로 대체 요청하지 않습니다.
