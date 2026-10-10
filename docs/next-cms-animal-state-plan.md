# CP251 개체 상태 편집 입력 계약과 첫 연결 계획

## 현재 제품의 실제 차이

개체 목록/상세에는 보호·입양·신청·공개 상태, 공개 위치, 기존 상태 이력이 있다. 이름 수정은 `DomainAnimalMutation`의 이름 전용 fixture grant와 별도 CAS/receipt로만 지원한다. 상태 편집 endpoint/UI는 이 체크포인트에서 연결하지 않는다.

Plane 원문 기준은 `artifacts/next-cms-cp240-plane-issues.json`의 #42(목록·정확한 행 편집·상태 구분), #43(개체 필수 상태를 구조화 유지), #3(상태 모델·사망 관리자 전용), #53(adapter·단일 쓰기)이다. 입력 계약만으로 해당 이슈의 실제 저장·고객 운영 수용이 완료되지 않는다.

## 독립 입력 계약

신규 `apps/cms/src/contracts/domain-animal-state.ts`는 기존 이름 입력 계약을 변경하지 않고 다음 정확한 다섯 필드를 검증한다.

```ts
{
 version: number;
 axis: 'protection' | 'adoption' | 'application' | 'publication';
 value: /* 선택한 축의 기존 상태 enum */;
 reason: string;
 mutationId: string; // 소문자 UUID4
}
```

| 축 | 기존 값 |
| --- | --- |
| protection | in_care / deceased |
| adoption | available / adopted |
| application | open / under_review / closed |
| publication | draft / published / hidden / archived |

`AnimalStateMutationInput`는 axis/value를 묶은 discriminated union이다. 런타임 `animalStateMutationInput()`은 기존 `ANIMAL_STATES`를 사용하고, 정확한 own keys만 받아 pluck한 새 객체를 반환한다. 추가 actor/role/grant/owner/name/changes/native SQL 필드를 거절한다. 버전은 기존 이름 계약의 1..9,007,199,254,740,990을 재사용하여 version+1의 JS safe integer 범위를 유지한다.

`normalizeAnimalStateReason()`은 well-formed Unicode 원본에 대해 500 scalar/2,000 UTF-8 bytes를 검사한다. ASCII 제어 문자/DEL은 LF·TAB·CR을 제외하고 거절한다. 이후 기존 PHP `trim()`과 같은 허용된 ASCII 가장자리 공백을 제거한다. 내부 LF/TAB/CR 및 NBSP, NFD 문자열은 보존한다. 빈 결과를 거절하며 자르거나 Unicode 정규화하지 않는다. 원본이 500자를 넘으면 trim 후 길이가 줄어도 거절한다(기존 `Animal::transition`의 원본 길이 검사와 일치).

이 함수는 객체 계약이다. 원시 JSON의 중복·escaped key 별칭·숫자 `1e0`/`1.0` 같은 lexeme 검사는 향후 HTTP/native parser에서 해야 한다. 파싱 이후의 동일한 number에 원래 표기가 있었다고 추정하지 않는다.

## 별도 서버 권한

첫 slice의 authoritative descriptor는 `AnimalStateAuthority = {adoption:boolean, application:boolean}`이다. 실제 detail에 붙일 optional 필드와 조회 grant 생성은 native/BFF 통합에서 정한다. `canChangeAnimalState()`는 absent/malformed/추가 키/비boolean에 false이며 이름 `canEdit`를 읽거나 역할에서 권한을 추정하지 않는다. 첫 slice에서 protection/publication을 허가하지 않는다. all4axis의 유효한 입력 shape는 현재 쓰기 권한을 의미하지 않는다.

서버 fixture grant 및 기존 closed gates는 root 구현 범위다. 고객에게 권한·native endpoint·쓰기 gate를 활성화하지 않는다. 새 role/capability/DDL/상태 모델이나 브라우저 제공 grant는 만들지 않는다.

## 정본 서비스와 원자 전이

기존 `RestApi.php:53`의 native manage POST는 path UUID를 고정하고 `Repository::save()`를 호출한다. 새 Next 요청은 그 전체 행 응답을 브라우저에 직접 노출하지 않고 별도 scoped state adapter로 연결해야 한다.

- `Animal::transition()`은 operator/admin + `Policy::canRead`를 확인한다. 사망은 admin만 허용한다.
- 입양 완료는 신청 상태를 closed로 함께 바꾼다.
- 사망은 공개 상태 hidden + 신청 상태 closed를 함께 적용한다.
- 변경된 축마다 같은 UTC DATETIME(6)의 이유/이벤트와 축별 변경일을 만든다.
- `Repository::save()`는 잠긴 owner expectedVersion을 확인하고 정본 UPDATE, 모든 상태 이벤트 INSERT, trusted beforeCommit receipt를 같은 트랜잭션으로 처리한다. 정상 저장 버전은 1 증가한다.
- 공개 상태 published 저장은 기존 processing/rights/deleted/네 파생파일 검사 COUNT를 재사용한다. 사진이 최소 한 장이어야 한다는 새 규칙을 추가하지 않는다.
- 사망 개체는 operator가 읽을 수 없으며 admin만 기존 정책으로 열람한다.

첫 완결 구현은 adoption/application 2축의 실제 입력→서버 grant→CAS 저장→현재 detail→현재 version 이력/사진 조회를 연결한다. UI는 네 축 표시를 유지하고, 입양 완료가 신청 마감을 동반함을 저장 전에 명확히 보여준다. 보호/공개 전이는 권한·사진 검사까지 같은 기존 규칙을 검증한 후 연결한다.

무변경 요청은 서버 422이며 UI 저장을 비활성화한다. 서버는 연쇄까지 적용한 실제 전이가 없는 경우도 422로 처리해야 한다. 예를 들어 이미 adopted/closed인데 application=open을 요청하면 기존 정본 규칙은 closed로 유지하므로 이벤트가 없다. 이 계약 모듈은 현재 owner/role을 받지 않고 전이를 예측하거나 허가하지 않는다.

## 단일 쓰기·fixture CAS 구현 경계

이름 전용 writer의 invariant hash에는 모든 상태/변경일/이력이 포함되고 authorize는 in_care/available/closed/draft를 고정한다. 이름 endpoint/ledger/grant를 상태 전이로 확장하거나 그 불변 검사를 약화하지 않는다.

현재 `Repository::get(lock=true)`는 이름 writer guard를 호출한다. 새 controlled state owner도 기존 native 관리 endpoint로 우회하지 못하도록 root에서 공통 trusted writer guard/context를 설계한다. 요청자가 context를 고르지 않는다. canonical SQL/이력 저장은 기존 Repository 한 경로를 유지한다.

별도 state receipt는 현재 actor/UUID/작업/version/정규 input/mutationId에 결합하고, 잠금 후 버전 충돌 검사 전에 replay를 판단한다. 동일 요청의 현재 결과만 무쓰기 replay한다. 다른 입력/actor/현재 version/관계 변경은 409다. 이름·종·노트·원천·사진 identity/순서/ALT/rights/파생과 외부 링크는 불변이며, 네 상태/축별 변경일과 정확한 새 이력만 승인된 변경 범위다. receipt 및 기존 이벤트는 같은 트랜잭션으로 롤백해야 한다. COMMIT 이후 권한 회수 또는 응답 불확실성은 보상 쓰기가 아니라 안전한 실패/동일 UUID 재확인으로 처리한다.

이 파일은 새 coordination 저장 형식을 확정하거나 활성화하지 않는다. root가 기존 name fixture와 공존·우회 guard·writer ownership을 별도로 검토한다.

## TDD 및 후속 검증

신규 `tests/animal-state-input.test.ts`는 all4axis enum, 교차 값 거절, exact keys/상속·hidden·symbol 키, version/UUID 경계, reason 제어 문자·Unicode·길이·trim/NBSP, 별도 권한 descriptor를 검증한다. 최초 missing-module RED 이후 실제 계약 구현으로 GREEN을 확보했다. 신규 103개 및 기존 이름 입력·상태 이력 회귀를 합쳐 3개 suite/203개가 PASS(1.20초), 전체 TypeScript 검사는 exit 0이다.

증거 경로:

- `artifacts/next-cms-cp251-animal-state-input-red.log`
- `artifacts/next-cms-cp251-animal-state-input-green.log`
- `artifacts/next-cms-cp251-animal-state-input-typescript.log`

후속 native/BFF/UI 검증은 입양 완료→신청 closed 두 축/두 이벤트 원자성, no-op422, 정확 UUID/버전/이유·receipt replay, stale409 입력 보존, 정책/세션/별도 grant 철회, 이벤트/사진 보존, controlled native 우회 차단, SQL/연결/receipt/COMMIT 실패 롤백이다. 실제 고객/원격 DB/S3/DDL/Plane/Git 변경은 이 체크포인트에 없다.
