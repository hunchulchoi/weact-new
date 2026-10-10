# Next 개체관리 이름 수정 계획 — CP83 이후

CP85에서 이 계획의 이름 입력·native CAS/receipt·Next API/편집 화면을 구현했다. [현재 구현과 native CLI 검증](next-cms-animal-name.md)을 따른다. 아래 내용은 CP84 시점의 제안 설계를 보존한 기록이다.

이 문서는 [CP81 개체 조회](next-cms-animals.md), [CP82 상태 이력](next-cms-animal-history.md), [CP83 사진 조회](next-cms-animal-photos.md) 다음의 **제안 설계**다. 이름 수정 API/UI의 구현 완료, 실제 저장 검증, 고객 쓰기 활성화 또는 Plane 이슈 완료를 뜻하지 않는다. CP84에서 진행하는 Repository SQL 실패 처리 보완은 이 계획의 선행 기반이며, 그 검증 결과는 해당 체크포인트 기록으로 확인한다.

첫 쓰기는 정확한 UUID 소유 합성 개체의 이름 한 필드로 제한한다. 개체 정본은 기존 도메인 서비스가 관리하고 Next는 인증된 어댑터를 호출한다. WordPress 글의 `wp:N`, 첨부 ID, 사진 자산 UUID를 개체 UUID로 변환하지 않는다.

## 현재 계약과 차이

`RestApi.php`의 기존 `POST /weact/v1/manage/animals[/UUID]`는 `{animal: patch, expected_version: integer|null, reason: string}`을 받는다. URL UUID가 대상을 고정하며 actor는 서버가 `wp:{현재 사용자 ID}`로 정한다. 생성·일반 필드·상태 변경을 같은 경로로 처리하고 전체 native 행을 반환하므로 새 Next 쓰기 DTO로 그대로 노출하지 않는다.

`Repository::save`는 트랜잭션을 시작하고 개체를 `FOR UPDATE`로 읽는다. `expectedVersion` 충돌을 검사하며 정본과 상태 이벤트를 함께 기록하고 선택적 `beforeCommit` 콜백을 실행한다. 정상 저장은 상태 이벤트가 없어도 개체 version을 1 증가시킨다. `Animal::transition`은 사망 시 `hidden`+신청 `closed`, 입양 완료 시 신청 `closed`를 함께 적용한다. 사망 기록은 관리자만 가능하고 바뀐 축에는 reason과 UTC DATETIME(6) 이력이 생긴다.

현재 이 저장 계약에는 요청 UUID replay가 없다. `beforeCommit`에서 receipt만 쓰면 재시도는 앞선 stale-version 검사에 막힌다. 잠금 후 **정본 쓰기 전**에 receipt/replay와 현재 권한을 검사할 지점이 필요하다. 기존 `repository-receipt` 테스트는 콜백의 같은 트랜잭션 실행과 롤백을 증명하지만 idempotency 구현 증거는 아니다.

## 최소 API 제안

| 항목 | 제안 |
| --- | --- |
| Next | `POST /api/cms/animals/{id}/name` |
| Native | `POST /wp-json/weact/v1/next-cms/animals/{id}/name` |
| 입력 | 정확히 `{version, name, mutationId}` |
| 성공 | 검증된 기존 `DomainAnimalDetail` 형태 |

- `id`는 경로의 소문자 정규 개체 UUID이며 body/query로 대상을 바꿀 수 없다. query는 받지 않는다.
- `version`은 현재 개체의 양의 JS safe integer다. 문자열·배열·과대 숫자·소수·비정규 입력은 받지 않는다.
- `mutationId`는 소문자 UUID4다. 동일 요청의 불확실한 실패를 재시도할 때 같은 UUID를 유지한다.
- `name`은 유효한 Unicode, ASCII 공백을 제거한 뒤 1–120 Unicode 문자/최대 480 UTF-8 bytes의 단일 행 텍스트로 제안한다. ASCII 제어 문자와 DEL은 제거하지 않고 거부한다. PHP/JS의 trim 차이를 피하도록 NBSP 등 Unicode 공백을 임의로 제거하지 않는다. 최종 PHP·TS 공유 정책과 테스트를 확정한 뒤 구현한다.
- actor, role, 내부 ID, 상태, reason, 사진, source, grant, fixture run, 다른 편집 필드는 받지 않는다. 요청 key의 누락·추가·중복·배열과 잘못된 JSON도 거부한다.
- 성공 DTO는 기존 개체 UUID/version/네 상태 축을 유지한다. SQL 행, receipt, native nonce, cookie, actor 참조를 브라우저로 보내지 않는다.

`canEdit`는 소유 fixture와 서버의 현재 이름 수정 권한, 로컬 쓰기 설정이 모두 허용한 경우에만 true로 한다. 실제 고객 및 기존 개체는 계속 false다. 이름 이외의 편집을 허용하는 뜻으로 확장하지 않는다.

## 인증과 위조 방지

기존 `weact_animal_session`으로 선택된 native 로그인 쿠키와 서버 전용 REST nonce를 사용한다. `weact_manage`와 `operator/admin`, 비활성화 여부, 현재 세션 토큰 및 개체 `Policy::canRead`를 검사한다. 개체 조회 권한이 곧 새 fixture 쓰기 권한은 아니며 별도의 서버 이름 수정 grant와 정확한 fixture 소유 증명이 필요하다.

현재 bootstrap에 등록되지 않은 `ClientPolicy`/`ClientGuard`/`ClientWorkspace` 등 WIP를 활성화하지 않는다. `weact_client` 역할에는 기존 native 관리 capability가 있을 수 있으므로 역할명만으로 전부 거부하거나 전부 편집 허용하지 않는다. CMS 소식 개인 권한으로 개체 쓰기를 대신 허가하지 않는다.

BFF는 인증된 요청에도 정확한 public origin과 cross-site 정책을 검사한다. 고정 원천·고정 경로만 호출하며 redirect를 거부한다. JSON 크기·시간 제한, 정확한 DTO 검증을 적용한다. 모든 성공·실패는 `private, no-store`, `Vary: Cookie`, `nosniff`를 적용하고 원시 SQL/네트워크/인증 오류를 화면에 노출하지 않는다.

## 잠금, replay, 원자 저장

다음 순서는 구현 전 확정할 최소 조건이다. Next에서 DB 연결·트랜잭션·직접 정본 쓰기를 만들지 않는다.

1. 쓰기 설정이 fixture 범위인지 확인하고 입력을 검증한다. native 세션·권한·소유 fixture와 이름 수정 grant를 확인한다.
2. 기존 native 서비스의 한 연결에서 트랜잭션을 시작한다. 관련 테이블의 InnoDB, fresh 권한 조회에 필요한 격리 수준, 연결 identity와 실제 트랜잭션 유지를 확인한다. nested transaction을 만들지 않는다.
3. 개체와 receipt를 일관된 잠금 순서로 직렬화한다. 잠긴 현재 개체의 UUID/정책/fixture 증명을 확인하고 **version 충돌 검사 전에** 동일 mutation receipt를 검사한다.
4. receipt는 서버 actor, 대상 UUID, 작업 종류, 요청 version, 정규 이름 및 mutation UUID에 결합한다. request hash의 필드 순서를 고정한다. 동일 UUID로 actor/대상/작업/입력을 바꾸는 위조는 실패한다.
5. 동일 요청의 receipt가 있고 현재 정본이 receipt 결과 version 및 보존 증명과 일치하면 쓰기 없이 성공한다. 다른 입력·actor, 결과 이후 다시 바뀐 개체, 다른 작업의 receipt는 409다. replay에도 현재 인증·권한 검사를 생략하지 않는다.
6. 새 요청은 expected version을 검사하고 잠금 후 현재 세션/계정/역할/caps/grant를 다시 확인한다. 이름만 기존 native 저장 경로로 갱신한다. 이름이 같은 새 요청을 허용할 경우 기존 Repository와 같이 version+1로 정의하며, 동일 UUID replay에서는 증가시키지 않는다.
7. 이름/version/updatedAt을 제외한 정본 필드, 네 상태와 축별 변경일, source/slug/생성일, 사진 연결·순서·alt·자산 version, 외부 링크와 기존 상태 이벤트가 보존되는지 확인한다. 이름 수정으로 상태 이벤트를 만들지 않는다.
8. 기존 `wp_options` 등 승인된 coordination 저장소의 bounded receipt를 같은 트랜잭션으로 기록하고 읽어 검증한다. 새 receipt 테이블/DDL을 만들지 않는다. 용량 정책은 구현 전에 확정하고 초과 시 fail closed한다.
9. COMMIT 직전 현재 세션/권한/grant와 정본·receipt를 재검사한다. 실패 시 정본과 receipt를 함께 롤백하고 관련 coordination 캐시를 비운다.
10. COMMIT 응답이 불확실하면 안전한 503을 반환하고 같은 UUID 재시도로 결과를 확인한다. 이미 커밋됐을 수 있는 변경을 별도 보상 쓰기로 되돌리지 않는다. 커밋 후 응답 전 인증이 취소된 경우도 성공 자료를 내보내지 않으며, 이를 커밋 전 롤백 증거로 주장하지 않는다.

단일 `beforeCommit` 콜백을 유지하면서 필요한 locked pre-write 지점을 추가하거나, 기존 저장 로직을 공유하는 별도 controlled entrypoint를 마련한다. 기존 호출자의 시그니처·상태 전환·트랜잭션 의미를 회귀 테스트로 보존한다.

## SQL 실패와 native 우회 경로

조사 시점 코드에는 locked `get`의 오류가 자료 부재/충돌로 해석될 가능성과, 공개 갤러리 `COUNT`의 false/null을 `(int)0`으로 바꿔 성공처럼 처리할 가능성이 있었다. CP84 기반 보완과 후속 쓰기 테스트에서 조회 반환값·`last_error`·DML 영향 행·transaction start/commit/rollback 실패를 구분해 검증한다. SQL 실패는 입력 충돌로 숨기거나 권리 검수 통과로 추정하지 않는다.

wpdb의 연결 재설정은 기존 트랜잭션을 잃을 수 있다. 저장 도중 reconnect 또는 `in_transaction` 소실은 실패 처리하고 그 연결에서 새 canonical 쓰기를 계속하지 않는다. COMMIT 이후 성공 여부가 불확실한 경우에는 receipt 기반 재확인만 수행한다.

기존 `/manage/animals/{UUID}` POST가 controlled fixture를 직접 변경하면 receipt와 별도 권한을 우회할 수 있다. controlled owner는 기존 native 관리 경로에서도 scoped writer context 없이는 수정할 수 없도록 guard를 설계한다. 새 Next endpoint뿐 아니라 실제 공통 writer의 우회 가능성을 검증한다. 고객 전체의 기존 native 업무 흐름을 막는 범위로 확장하지 않는다.

## 새 소유 fixture와 TDD

현재 CP81–83 실제 harness는 고객 개체를 읽기만 한다. 이를 실제 이름 쓰기 검증에 사용하지 않는다. CP80 logout fixture는 계정/session만 소유하며 domain zero guard가 있어 개체를 추가하는 방식으로 재사용하지 않는다.

새 fixture는 독립 UUID/run과 정확한 계정·세션·grant·coordination option 소유 증명을 갖춘 합성 draft 개체를 만든다. 알려진 species code와 합성 필드만 사용하고 고객 행을 복제하지 않는다. 처음에는 사진/연결/업로드 없이 검증해 S3 쓰기 0을 유지한다. 기존 `integration.php`, `rest-route-identity-integration.php`, `repository-receipt.php`는 참고 기반이며 새 API 검증 완료를 대신하지 않는다.

계획된 RED→GREEN 범위:

- Native 입력: 정확한 세 필드, UUID/version/name 경계, Unicode/trim 일치, identity·actor·상태 위조 거절.
- Repository/writer: 동시 stale version, 동일 UUID 무쓰기 replay, 다른 입력/actor 충돌, 무변경 이름 정책, receipt 기록 실패와 정본 동시 롤백.
- 실패 주입: locked/final read의 false/null/SQL 오류, DML 실패, COMMIT/ROLLBACK 실패, reconnect 및 트랜잭션 소실, 저장 직전 세션·disabled·cap·grant 회수.
- 보존: 네 상태/변경일·원천·생성일·slug·사진·외부 링크·이력 불변, 이름/version만 예상대로 변경, native 관리 경로 우회 거절.
- BFF: 익명·origin·cross-site·body limit·query/중복·고정 대상·nonce 비노출, 안전한 400/401/403/404/409/422/503과 권한 없는 성공 DTO 거절.
- UI: 입력 유지, 진행 중 중복 제출 방지, 동일 payload/UUID 재시도, 409 재조회 안내, 늦은 응답 무시, 401/403 시 이전 개체·사진 캐시 폐기.
- 실제 검증: root의 직렬 실행과 disabled 고객 gate 안에서 소유 행만 저장한다. 부분 setup 실패에도 finally cleanup하고 owned 개체/이력/receipt/grant/계정/세션 잔여 0 및 고객 census 보존을 따로 확인한다.

## 구현 파일 제안과 후속 범위

Native는 신규 `DomainAnimalMutationInput`/`DomainAnimalMutation`, 좁은 Repository locked hook, 기존 native 우회 guard, `DomainAnimalBridge`의 fixture edit 권한 DTO 및 bootstrap 연결을 검토한다. Next는 `domain-animal-mutation` 계약, `animal-mutation-input/source/http`, name route와 해당 테스트, UI의 작은 이름 편집 컴포넌트와 workspace 연결을 분담한다. 파일 소유권은 구현 시작 전에 정한다.

그다음 상태 변경은 별도 계약으로 진행한다. 우선 입양 완료→신청 닫힘의 두 축·두 이벤트 원자성을 검증하고, 사망의 관리자 권한과 hidden+closed 연쇄, 공개 전 사진/권리 검수 및 재공개 정책을 추가한다. 개체 생성, 전체 필드 편집, 사진 업로드/순서/설명/권리 수정, 삭제, 고객 쓰기와 G4/G5 writer 전환은 이 이름 수정 계획의 범위 밖이다.

로컬 문서의 관련 Plane 기록은 도메인 기반 `WK158999-3`, 조사 `WK158999-51`, 전환 API `WK158999-53` 및 M10이다. 이 문서는 실제 Plane 상태를 조회하거나 갱신하지 않았으며 broad issue 완료 근거가 아니다. CP83 이후 문서의 오래된 사진·이력 “후속” 표기는 각 구현 기록에 맞춰 별도로 정리한다.
