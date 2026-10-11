# 위액트 Next.js CMS

Plane M10 / WK158999-50–65. 실제 자료 읽기와 소유 stage 초안 저장을 검증했으며 전체 CMS 전환은 진행 중입니다.
원천 정책은 [설계 문서](../../docs/next-cms/architecture.md)에 기록합니다.

## 실행

Node **24.21.0**, Next **16.4.0**, React **19.3.0**, Tiptap **3.31.4**를 고정합니다.
프로젝트에서 `apps/cms`로 이동하여 다음 명령을 실행합니다.

```sh
npm ci --ignore-scripts
npm test
npm run typecheck
npm run build
npm start
```

서버 전용 환경 변수:

| 변수 | 기본/의미 |
| --- | --- |
| `WEACT_API_BASE_URL` | `https://weact-new.devfor.link` 기존 자료 원천 |
| `WEACT_CMS_PUBLIC_ORIGIN` | 독립 검증한 브라우저 Origin; 프록시 Host를 신뢰하지 않음 |
| `WEACT_CMS_WRITE_SCOPE` | `fixture`만 지원; 실제 자료 저장은 닫힘 |
| `WEACT_CMS_WRITE_ENABLED` | `0`; 소유 stage 테스트 초안만 `fixture` 범위로 검증 가능 |
| `WEACT_CMS_PROTOTYPE_ENABLED` | `0`; `1`일 때 합성 자료 `/prototype`만 공개 |
| `WEACT_CMS_ALLOW_STAGE_HTTP` | `0`; `1`일 때 기존 내부 `http://weact-new-nginx-1` 허용 |

개발 모드에서는 기존 단계 서버 DB/S3를 사용하는 `http://localhost:18080` 원천도 허용합니다.
로컬 DB/MinIO를 생성하지 않습니다. 비밀 값을 `NEXT_PUBLIC_*`나 Docker 빌드 인수에 넣지 않습니다.
Portainer 환경 변수를 배포 시 그대로 유지합니다.

```sh
WEACT_API_BASE_URL=http://localhost:18080 WEACT_CMS_PROTOTYPE_ENABLED=1 npm run dev
```

`/api/health/live`는 프로세스 상태, `/api/health/ready`는 기존 원천 JSON 연결을 확인합니다.
개인 `/api/cms/*`는 인증 연결 전 401입니다. 홈페이지와 기존 관리자 서비스는 그대로 운영됩니다.

## 에디터 링크 카드

본문의 빈 문단에 공개 HTTPS URL 하나를 붙여넣으면 링크 카드로 바뀝니다. 편집 권한이
유효한 경우 기존 인증 메타데이터 경로가 제목과 OG 설명을 자동 조회합니다. YouTube
단축 주소는 정식 동영상 주소로 정규화되며, 일반 뉴스 페이지는 원문 사이트의 OG 정보를
사용합니다. 메타데이터를 가져오지 못해도 붙여넣은 URL은 카드에 남아 직접 편집할 수
있습니다. 여러 줄/여러 URL, HTML 링크, 파일 붙여넣기는 자동 변환하지 않습니다.

## 독립 컨테이너

```sh
docker build -t weact-next-cms:development apps/cms
docker run --rm --name weact-next-cms-preview -p 127.0.0.1:18081:3000 \
  -e WEACT_API_BASE_URL=https://weact-new.devfor.link \
  -e WEACT_CMS_WRITE_ENABLED=0 \
  -e WEACT_CMS_PROTOTYPE_ENABLED=1 weact-next-cms:development
```

이미지에는 `.env`/DB/S3 자격증명이 들어가지 않으며 Node 사용자는 root가 아닙니다.
이미지와 lockfile로 설치·빌드를 재현합니다. 새 서비스 전환은 G4/G5 검수 이후입니다.

## 검증의 범위

단위 테스트는 서버 경계, 한국어 목록, 권한에 따른 화면 노출, 예시 저장 상태와 편집 동작을 검증합니다.
브라우저 검증은 repo 루트에서 명시적으로 실행합니다. 기본 테스트 탐색에서는 건너뜁니다.

```sh
WEACT_NEXT_CMS_TEST_URL=http://127.0.0.1:18081 .venv/bin/python -m unittest tests.test_next_cms_browser -v
```

실제 OS 한국어 IME, 고객 원문 전수 왕복, 승인 계정/패스키, 사진 파이프라인, 전환 후 데이터 복구는
별도 Plane 검수 대상입니다. 합성 예시 결과로 이 항목들을 완료 처리하지 않습니다.

## CP56 초안 저장 검증

`docs/next-cms-write-paths.md`의 제한을 먼저 확인한다. stage WP 브리지의
`WEACT_NEXT_CMS_WRITE_SCOPE=fixture`와 Next의 `WEACT_CMS_WRITE_ENABLED=1`,
`WEACT_CMS_WRITE_SCOPE=fixture`, 명시적인 loopback `WEACT_CMS_PUBLIC_ORIGIN`을
함께 설정해야 한다. 테스트가 생성한 계정 소유의 마커 있는 초안만 저장할 수 있다.

```sh
WEACT_NEXT_CMS_MUTATION_TEST_URL=http://localhost:18082 \
WEACT_NEXT_CMS_MUTATION_BROWSER=1 .venv/bin/python -m unittest tests.test_next_cms_mutation_stage -v
```

이 명령은 저장·동시성·재시도·리비전·연결 단절·메타 실패·권한 및 토큰 회수와
375/1440px 브라우저 저장/충돌을 검사하고 소유 테스트 자료를 finally에서 정리한다.
검증 후 WP 쓰기 범위와 Next 쓰기 플래그를 기본값으로 되돌린다.

## CP58 비공개 사진 조회 검증

기존 stage 저장소의 파생 파일을 재사용한다. 임시 조회 계정·초안·첨부 메타만 생성하고
종료 시 정리한다. 고객 원문/첨부와 S3 객체는 변경하지 않는다. 쓰기 플래그는 닫힌 상태다.

```sh
WEACT_STAGE_TEST_ALLOW=1 WEACT_NEXT_CMS_MEDIA_TEST_ALLOW=1 \
WEACT_NEXT_CMS_MEDIA_TEST_URL=http://localhost:18082 \
.venv/bin/python -m unittest tests.test_next_cms_media_stage -v
```

검증은 실제 파생 WebP·SHA, 인증 GET/HEAD, 저장소 조회 중 권한/토큰/참조 철회,
375/1440px 읽기 전용 표시를 포함한다. 업로드·사진 편집 저장 검증은 포함하지 않는다.
[사진 조회 계약](../../docs/next-cms-private-media.md)을 따른다.

CP59의 저장된 사진 목록·썸네일·메타 조회 중 철회 검증을 함께 실행하려면 위 명령에
`WEACT_NEXT_CMS_MEDIA_LIBRARY_TEST=1`을 추가한다. 전체 첨부 목록과 업로드를 공개하지 않는다.
