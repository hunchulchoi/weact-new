# CP338 — CMS fixture 계정 생성 트랜잭션

## 닫힌 범위와 API

새 `ClientAccountCreation::apply(array $input): array|WP_Error`는 기존 CP324 생성
입력과 CP327 재인증, CP336 `ClientAccountNativeCreate::create`를 연결한다.
성공은 정확한 `{actorId,operation:'create',targetId,version,mutationId,replayed}`다.
`enabled()`는 기존 fixture/staging/weact-new 설정과 정확한 weactnew users,
usermeta, options 테이블을 요구한다. 실제 loader/REST route/기존 writer/role 설정을
변경하지 않았다. 기존 `ClientAccountMutation`의 create WRITE_DISABLED는 그대로다.
고객 계정이나 새로운 fixture를 만들지 않았으며 WordPress 전체 계정 기능을 구현하지 않는다.

이 모듈이 실행되는 전제는 기존에 별도 승인으로 마련된 정확한 actor/ledger다.
모듈은 다음 marker, grant, option을 자동 provisioning하지 않는다.

- Actor login: `nextcms_account_actor_<compact UUID4 run>`
- 생성 허용 login: `nextcms_account_client_<compact UUID4 run>`
- `_weact_next_account_create_fixture_run`: 단일 run 문자열
- `_weact_next_account_create_fixture_grant`: 단일
  `{version:1,run,actor,allowedLogin,expiresAt}` 배열, 위 순서 그대로
- 만료는 현재 이후 최대 24시간이며 같은 context를 새 계정에 적용한다.

## 사전에 존재해야 하는 ledger

`optionName(run)`은 `weact_next_account_create_<compact run>`이다. 원문은 PHP
`json_encode`의 canonical JSON이어야 하며 duplicate/추가 필드/잘못된 숫자 표현은
재인코딩 일치 검사와 타입 검사에서 거절한다. Option 이름은 binary equality로 확인한다.
단일 행, value 최대 512 KiB, exact ordered shape는 다음과 같다.

```text
{version:1,run,actor,allowedLogin,expiresAt,receipts:{mutationId:receipt}}
receipt = {actor,target,operation:'create',requestHash,beforeVersion,afterVersion,
           afterRawHash,cohortHash,authorityHash,changedAt}
```

초기 receipts는 빈 배열이다. 최대 100건이며 ID는 lowercase UUID4, target은 positive
JS-safe native ID다. Version은 sha256 형식, changedAt은 실제 canonical UTC 초 시각이다.
비밀번호/재인증 비밀번호/native 비밀번호 hash/cookie/nonce 원문은 ledger에 넣지 않는다.
Request hash는 CP324의 password-free audit만 사용한다. Private raw 사용자·메타데이터와
credential hash는 RAM proof에만 있고 ledger에는 cryptographic digest만 기록한다.
새 비밀번호를 영수증으로 다시 설정하거나 저장값과 같다고 추정하는 기능은 없다.

## 하나의 소유 트랜잭션

1. 현재 signed session, 독립 create 위임, actor login/marker/grant를 다시 확인한다.
2. 외부 트랜잭션/autocommit-off를 거절하고 세 테이블 InnoDB와 user_id BTREE를 확인한다.
3. 소유한 REPEATABLE READ transaction을 시작한다. 전체 users ID 범위와 각 사용자
   user_id 메타데이터 index 범위 및 insertion gap, ledger 행을 잠근다.
4. 현재 accounts snapshot version과 CP327의 실제 재인증을 확인한다.
5. CP336 primitive를 한 번 호출한다. Primitive도 자체 fresh 재인증과 최소 role/정책을
   확인하며 transaction을 직접 시작하거나 끝내지 않는다.
6. 새 계정의 active status, 정확한 label/login, 최소 weact_client roles/caps,
   빈 deny 정책, 정확한 marker/grant, session/application-password metadata 부재를 확인한다.
7. 현재 snapshot이 새 최소 계정 한 행만 추가한 예상 결과와 같고 다른 raw user/meta 행이
   모두 원문 그대로인지 확인한다. Ledger의 원문 option_value에 binary CAS를 수행한다.
8. Ledger/authority/현재 cohort를 다시 읽고 한 번 COMMIT한다. 커밋 이후에도 현재 signed
   actor, snapshot, ledger, target/cohort digest를 확인한 뒤에만 성공을 반환한다.

Raw cohort는 최대 사용자 1000명, 사용자당 메타데이터 1000행, 메타데이터 값 64 KiB,
전체 8 MiB다. 값 조회 전에 SQL SUM으로 남은 byte budget을 확인한다. 알려진 보안 키만
선택하지 않고 모든 umeta_id/user_id/meta_key/raw meta_value를 포함한다. 사용자 원문
ID/login/hash/nicename/email/url/registered/status/display_name도 포함한다.
새 계정에서 core가 생성한 capabilities 및 정상 profile metadata 행은 허용한다.
CP336의 네 owned metadata와 role/정책/session 제약은 별도로 exact 검증한다.
다른 사용자의 unknown metadata까지 변경되면 rollback하며 성공으로 인정하지 않는다.

Real wpdb에서는 mysqli strict mode와 원래 객체/handle/thread를 고정한다. Query guard는
생성 중 hook의 COMMIT/ROLLBACK/autocommit/DDL을 거절하고 wrapper의 명시적인 제어 SQL만
허용한다. DML은 owned transaction 동안만 가능하다. 객체 교체 시 원래 pinned connection에
대한 owned rollback만 시도한다. 재연결·새 connection rollback·자동 재시도는 없다.
Cleanup이 끝나기 전에 재진입 보호를 풀지 않아 cache hook도 중복 COMMIT을 만들 수 없다.

## 재전송과 오류

동일 UUID 영수증이 있으면 생성 primitive를 호출하지 않는다. 현재 원문 target/cohort,
snapshot version, authority digest와 요청 audit가 영수증과 같아야 한다. 현재 actor의
비밀번호는 매번 실제 `wp_check_password`로 재확인하고 현재 create 위임도 다시 확인한다.
Current target은 여전히 active/minimal/owned여야 한다. Native 영수증이 현재 권한을 새로
부여하는 것은 아니다.

부분 생성/메타데이터/CAS/readback 실패는 owned rollback 대상이다. 커밋 응답 실패나
커밋 후 session/current-state 변화는 오류이며 이미 커밋되지 않았다고 주장하지 않는다.
동일 UUID로 native current receipt를 확인할 수 있을 뿐, 계정 물리 삭제나 보상 쓰기는 없다.
원문 오류/SQL/credentials는 응답하지 않고 고정된 안전 WP_Error만 반환한다.

## 증거와 한계

`tests/php/client-account-creation.php`는 실제 input/reauth/accounts snapshot/primitive
모듈을 연결하며 native WP 생성 및 DB port만 disposable memory doubles로 대체한다.
Python runner는 pinned WordPress PHP 이미지, `--network none`, read-only repo mount를 사용한다.
실제 부재 RED와 cleanup 재진입 및 global DB 교체 RED를 각각
`next-cms-cp338-account-creation-{red,cleanup-red,connection-red}.log`에 보존했다.
최소 allcaps shape의 재전송 RED는 `next-cms-cp338-account-creation-minimal-red.log`다.
생성·replay·SQL/CAS/native meta 실패·unknown raw drift·session/권한 철회·hook transaction
제어 거절·불확실 커밋을 확인한다. 최종 focused/related/lint 로그를 함께 인계한다.
최종 전용 133 assertions, 관련 Python 11 tests PASS, pinned PHP lint 2파일 PASS다.

실제 mysqli 동시 경쟁이나 원격 native wp_insert_user 영구 저장은 실행하지 않았다.
WordPress의 user_register/password/metadata hooks 자체는 유지한다. 다른 connection/table,
mail, 외부 호출 등 비트랜잭션 hook 효과를 되돌렸다고 주장하지 않는다. 이 closed fixture
모듈의 pure 증거는 운영 계정 생성 권한 활성화나 실제 원격 원자성의 증거가 아니다.
