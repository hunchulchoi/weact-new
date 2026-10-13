# WEACT 사이트와 CMS

Next.js가 공개 사이트와 관리자 화면을 제공합니다. 콘텐츠·계정·권한·초안은 PostgreSQL, 사진은 MinIO, 한국어 검색 분석은 OpenSearch/Nori를 사용합니다.

운영 주소는 `https://weact-next.devfor.link`이며 Portainer의 `weact-next-git` 스택이 이 저장소의 `main`을 빌드합니다. 이후 개발도 main에서 진행합니다.

## 개발과 검증

Node 24를 사용합니다. 연결 정보는 Infisical에서 받고 저장소에 자격 증명을 넣지 않습니다.

```sh
cd apps/cms
npm ci
npm run dev
```

```sh
cd apps/cms
npm test
npm run build
```

외부 서비스 네트워크를 사용할 수 있는 Docker 환경에서는 `.env.next.example`을 참고해 `.env.next`를 설정한 뒤 실행합니다.

```sh
bash scripts/dev/up.sh
```

- [CMS 구현·실행 안내](apps/cms/README.md)
- [개발 환경](docs/development-environment.md)
- [배포 안내](docs/next-cms-stage-deployment.md)
- [수집 데이터 계약](contracts/collection.schema.json)

## 데이터와 호환성

기존 콘텐츠 UUID·원문 주소·사진 참조와 이관된 계정은 유지합니다. 기존 계정의 해시는 Next 서버의 로컬 검증기로 확인합니다. 콘텐츠 원문 주소와 이관 데이터의 식별자에는 이전 시스템의 형식이 남아 있을 수 있습니다.

`db/migrations`의 적용 이력과 체크섬을 유지하며 데이터베이스 초기화는 하지 않습니다. `collection`의 수집 원본은 앱 코드와 구분해서 관리합니다.

## 이전 작업 보존

완료된 worktree 폴더는 제거했습니다. 미반영 작업은 기존 브랜치 및 `archive/worktree-*-20261013` 브랜치에 보존되어 있습니다. 옛 PHP 실행 코드·배포 보조 도구·테스트는 main에서 제거했으며 과거 Git 이력에서 확인할 수 있습니다.
