# Next CMS stage 배포 패키지 (CP96 / MVP #73)

`compose.next-cms.deploy.yaml`은 기존 `compose.deploy.yaml`에 덧붙이는 오버레이다. 기존 WordPress·nginx·공용 MariaDB/MinIO/OpenSearch 연결을 유지하고 `next-cms` 서비스만 추가한다. 이 문서는 배포 계약이며 실제 배포·도메인 전환 완료 기록이 아니다.

## 필수 스택 환경 변수

기존 Compose의 DB·S3·검색 변수를 그대로 유지하고 다음 두 값을 Portainer 스택 Environment에 명시한다.

| 스택 변수 | stage 값 | 컨테이너 전달 |
| --- | --- | --- |
| `WEACT_CMS_API_BASE_URL` | `http://weact-new-nginx-1` | Next의 기존 설정 키 `WEACT_API_BASE_URL` |
| `WEACT_CMS_PUBLIC_ORIGIN` | `https://weact-new.devfor.link` | 동일 키, 서버 요청 Origin 검증 |

값이 없으면 Compose 해석부터 실패한다. URL의 허용 범위는 기존 `apps/cms/src/server/config.ts`가 검증한다. 현재 stage 내부 HTTP 허용 주소는 **정확히** `http://weact-new-nginx-1`이다. 다른 스택의 일반 `nginx` 별칭이나 임의 IP로 대체하지 않는다. 공개 Origin도 현재 허용된 HTTPS 주소를 사용한다.

확인된 기존 스택은 `weact-new`이며 nginx 컨테이너 이름과 `traefik_default`의 별칭은 `weact-new-nginx-1`이다. 프로젝트 이름과 기존 외부 네트워크를 유지해야 한다. Next에는 충돌을 피하는 별칭 `weact-new-next-cms`만 추가한다. DB/S3 자격 증명을 Next 서비스에 전달하지 않는다.

## 빌드와 쓰기 범위

- Next 이미지는 `apps/cms` 문맥의 기존 `Dockerfile`로 빌드한다. standalone Node 실행, static/public 파일과 소스가 이미지에 포함된다.
- 기존 Portainer 리모트 빌드 계약에 따라 `image:` 선언과 소스 바인드 마운트를 추가하지 않는다.
- `next-cms`는 기존 외부 `traefik` 네트워크만 사용한다. 새 Docker 브리지, DB, MinIO, 볼륨, 호스트 포트를 만들지 않는다.
- WordPress의 `WEACT_NEXT_CMS_BRIDGE_ENABLED` 기본값은 `1`이며 스택에서 `0`으로 읽기 브리지를 끌 수 있다. 이는 기존 계정과 권한으로 읽기 경로를 제공하는 설정이다.
- WordPress `WEACT_NEXT_CMS_WRITE_SCOPE=disabled`, Next `WEACT_CMS_WRITE_ENABLED=0` / `WEACT_CMS_WRITE_SCOPE=disabled`은 **리터럴 값**이다. 스택에 동명의 `fixture`/`1` 값이 있어도 이 오버레이에서 쓰기를 켜지 않는다.
- Next prototype은 `WEACT_CMS_PROTOTYPE_ENABLED=1`이며 기존 prototype 동작 범위만 제공한다. 고객 자료 쓰기나 fixture 계정·권한을 생성하지 않는다.

## 라우팅

Next 라우터는 기존 `TRAEFIK_HOST`와 아래 경로를 **함께** 만족해야 한다.

```text
Host(weact-new.devfor.link) AND
  (/admin* OR /api/cms* OR /_next* OR /brand* OR exact /favicon.ico)
```

priority `200`으로 기존 WordPress Host 라우터보다 우선한다. `/`, 공개 콘텐츠, `/wp-login.php`, `/wp-admin/`, `/wp-json/`은 기존 WordPress nginx 라우터가 처리한다. TLS resolver·entrypoint·network 설정과 `crowdsec-bouncer@file,global-ratelimit@file,sablier-weact-new@file` 미들웨어를 기존 배포와 맞춘다. Sablier 그룹은 동일한 `weact-new`이며 restart 정책은 `no`다.

`/brand`는 Next에 포함된 관리자 로고 자산 경로다. 이 경로에 기존 공개 사이트의 별도 자산이 있다면 실제 경로 확인 후 전환해야 한다. 이번 패키지는 공개 사이트 콘텐츠를 Next로 이전하지 않는다.

CP102: `/favicon.ico`는 정확한 경로 하나만 Next의 원래 위액트 아이콘으로 연결한다. Next의 파일은 기존 테마 `assets/logo_favicon_32x32.ico`와 바이트 단위로 동일하다(SHA256 `76b56e0fe2df905894c3f3c735b7fc3f2f96179c7995623d4c6f705f76afdb48`). CP100 배포 전 HTTPS 점검에서 이 경로가 워드프레스 기본 PNG로 redirect되는 것을 확인해 교정했다. 기존 Next layout의 icon URL도 이 파일을 가리킨다. 경로는 `Path`로 제한하고 `/favicon...` 전체를 옮기지 않는다.

CP102 TDD는 두 라우팅 assertion RED 후 원래 바이너리 동일성·정확 경로를 포함한 신규8+기존4+계획11=23건 PASS다. CP100 tag에는 이 후속 수정이 포함되지 않으며 다음 검증 tag에 배포한다.

## 오프라인 검증과 적용 순서

아래 검증은 컨테이너·네트워크·인프라를 생성하지 않는다.

```sh
.venv/bin/python -m unittest tests.test_next_cms_deployment_contract
docker compose --env-file /path/to/controlled-stack.env \
  -f compose.deploy.yaml -f compose.next-cms.deploy.yaml config --quiet
```

테스트는 합성 환경 변수만 사용한다. 실제 스택 값으로 `config` 전체 출력이나 환경 변수를 공유하지 않는다. 오버레이를 단독 Compose 파일로 실행하지 않는다.

Portainer 적용 전에 현재 스택 방식이 두 Compose 파일을 함께 병합하는지 확인해야 한다. 다중 파일을 지원하지 않는 적용 방식이라면 검토된 병합 결과를 사용하며, 오버레이만 기존 파일 대신 지정하지 않는다. 기존 스택 환경·네트워크·Sablier 설정과 읽기 브리지의 현재 고객 계정 호환성을 먼저 확인한 뒤 Root가 적용·라우팅 검증을 진행한다.

적용 후 확인 범위:

1. 기존 공개 페이지·로그인·REST가 기존 nginx로 연결되는지 확인한다.
2. `/admin`, `/admin/dashboard`, `/admin/animals`와 CMS API 및 정적 자산이 Next로 연결되는지 확인한다.
3. 익명 접근과 기존 WordPress 세션·권한을 검증하고, 두 쓰기 게이트가 계속 닫혀 있는지 확인한다.
4. Next 내부 `/api/health/ready`로 설정과 WordPress 연결을 별도 확인한다. 고객 자료를 수정해 검증하지 않는다.

컨테이너 healthcheck는 내부 `http://127.0.0.1:3000/api/health/live`만 호출한다. 인증·DB에 의존하지 않는 프로세스 생존 확인이며 소스 연결·계정 권한·배포 준비 완료를 증명하지 않는다. health 경로에 공개 Traefik 라우트를 추가하지 않는다.

## 롤백 경계

Root가 실제 적용한 방식과 스택 환경을 기록한 후, 관리자 Next 라우터/서비스를 제거하고 기존 `compose.deploy.yaml` 구성으로 되돌린다. 기존 WordPress Host 라우터와 저장소를 유지한다. 추가 서비스에 영속 볼륨이 없고 이번 패키지에서 쓰기를 켜지 않으므로 DB/S3 데이터 롤백을 수행하지 않는다.

CP96 TDD: 없는 오버레이에 대한 RED 이후 신규7건 GREEN. Root 통합 실행에서 기존 배포 테스트의 필수 SEARCH_ENDPOINT 합성값 누락으로3건 실패를 확인해 시험 환경을 명시적으로 고쳤다. 신규7+기존4=11건 PASS. 실제 인프라 배포 검증은 별도다. Next 코드의 마지막 검증은 CP95 전체4,032건 PASS·1건 skip/타입검사/빌드 PASS다.
