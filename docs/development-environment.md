# Next CMS 개발 환경

로컬 개발과 Stage 배포는 모두 `apps/cms`의 Next.js 애플리케이션을 사용한다. 로컬 Compose도 WordPress, PHP-FPM, WP-CLI, nginx를 실행하지 않는다. PostgreSQL, MinIO, OpenSearch는 기존 Stage 네트워크의 서비스를 외부 의존성으로 연결한다. 로컬 DB나 MinIO 컨테이너는 만들지 않는다.

## 로컬 실행

1. `.env.next.example`을 `.env.next`로 복사한다.
2. Infisical의 승인된 Stage PostgreSQL·MinIO 값을 `.env.next`에 입력한다. PostgreSQL URL은 서버 인증서를 확인하는 `sslmode=verify-full`이어야 한다.
3. Stage 서비스 네트워크가 로컬 Docker에서 연결 가능한 환경에서 실행한다.

```sh
cp .env.next.example .env.next
bash scripts/dev/up.sh
```

앱은 `http://localhost:18080`에 바인딩한다. 다른 포트가 필요하면 `.env.next`의 `WEBPORT`와 `WEACT_CMS_PUBLIC_ORIGIN=http://localhost:<포트>`를 함께 바꾼다. 실행 스크립트는 `.env.next`만 읽고 Next 컨테이너를 빌드·기동한다. 출력에 비밀 값은 포함하지 않는다. 로컬 HTTP origin 허용은 Compose의 `localhost` 요청에만 켜지며, 배포 Compose에는 설정되지 않는다.

Stage PostgreSQL 서버가 현재 인증서를 제공하지 않거나 그 인증서를 검증할 수 없는 경우 DB 접근은 실패한다. 인증서 검증을 끄지 않는다. 이 저장소에는 실접속 비밀 값을 넣지 않는다.

## 승인된 외부 서비스

| 역할 | Compose 네트워크/주소 |
|---|---|
| PostgreSQL | `postgres_default`; URL은 `.env.next`에 설정 |
| MinIO | `minio_default`, `http://minio:9000` |
| OpenSearch/Nori | `opensearch_opensearch-net`, 기본 `http://opensearch-nori:9200` |
| Next CMS | 단일 `next-cms` 컨테이너 |

`compose.deploy.yaml`은 Traefik을 통해 사이트 호스트 전체를 Next에 라우팅한다. `compose.yaml`은 로컬 개발용이며 포트만 loopback에 바인딩한다. 두 구성 모두 DB와 오브젝트 스토리지를 자체 실행하지 않는다.

## 회귀 검사

```sh
.venv/bin/python -m unittest tests.test_environment tests.test_deployment_contract tests.test_next_cms_deployment_contract -v
```

Stage cutover는 별도의 운영 인수 확인 단계다. 로컬 `up.sh`는 Stage Compose를 변경하거나 기존 DB·버킷 데이터를 수정하지 않는다.
