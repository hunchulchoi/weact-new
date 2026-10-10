# CP302 권한 변경 native 입력과 논리 patch

## 구현 범위

`Weact\ClientPermissionChangeInput`은 WordPress 함수, 계정 조회, DB, 파일, Storage 없이 입력 문법과 **기존 정책 원문을 보존하는 merge**를 계산한다. 현재 read snapshot의 `canEdit:false`와 모든 쓰기 gate를 변경하지 않는다. 개발자 인가·온라인 쿠키·nonce·비밀번호 재인증·현재 대상 역할·트랜잭션·CAS·idempotence는 후속 native writer의 책임이다.

신규 4개 파일만 추가했다: PHP class, synthetic PHP test, pinned Docker Python wrapper, 이 문서. 기존 CP298 Next 계약과 exact field/value 규칙을 맞춘다. 기존 flat raw input scanner는 모든 resource의 동일 `view` 키를 중복으로 오인하므로 재사용하지 않고 이 class 내부의 bounded per-object walker를 사용한다.

## API

- `parse(string $raw): array|WP_Error`: raw JSON → exact7 canonical 입력.
- `validate(array $input): array|WP_Error`: exact7 `version,targetId,policyVersion,resources,accounts,mutationId,reauthPassword`.
- `patch(array $input): array|WP_Error`: 검토/merge에 사용할 password-free exact6 입력. password 필드가 들어오면 거절.
- `merge(mixed $rawPolicy,array $proposal): array|WP_Error`: proposal은 `patch()`의 exact6 문법. 성공 `{policy,changes,changed}`. changes는 `{resource,operation,before,after}`이고 account resource는 `accounts`.

입력 오류는 안전한 `INVALID_REQUEST`/400, 현재 metadata의 malformed/bound 오류는 `SOURCE_UNAVAILABLE`/503이다. 오류에 입력·password·원문 metadata를 포함하지 않는다.

## 엄격한 입력

현재 snapshot receipt `sha256:` + 64 lowercase hex를 사용하며 새 numeric CAS나 대상의 역할을 만들어내지 않는다. targetId는 1..9007199254740991 정수, policyVersion은 정수 1, mutationId는 lowercase canonical UUIDv4이다.

9개 resource를 고정 순서로 반환한다: about, volunteer, donate, stories.intro, stories.rescue, stories.animal_updates, stories.press, stories.notice, stories.report. 각 4 CRUD boolean과 독립 accounts.create/delete boolean만 허용한다. 앞의 4개 page create/delete는 false만 받는다. 저장 원문 view=false/edit=true 조합은 문법적으로 유효하지만 실행 grant를 뜻하지 않는다.

reauthPassword는 UTF8 1..4096 scalar/최대4096 bytes, trim/normalize/control 삭제 없이 그대로 보존한다. 공백·ASCII control을 포함한 원문도 입력은 수락하며 실제 재인증은 후속 writer가 수행해야 한다. 전체 credential 입력을 UI review·영구 ledger·파일·로그에 저장하면 안 된다.

raw JSON은 최대32768 bytes, fatal UTF8/BOM/trailing data/잘못된 grammar/모든 중첩 decoded duplicate keys를 거절한다. depth 최대128, walker node 최대100000, prototype 오염용 object keys를 거절한다. 숫자는 `0|[1-9][0-9]*` 및 JS safe integer까지만 허용해 float/exponent/-0/unsafe lexeme을 거절한다. JSON처럼 보이는 password string은 token으로 해석하지 않는다. Array/object shapes와 unknown fields는 그 후 exact schema가 검증한다.

## 원문 보존 merge

현재 metadata `null` 또는 `''`는 설정이 없음을 뜻한다. no-op이면 이 값 자체를 반환한다. 실제 true 변경이 있을 때만 version1 및 바뀐 최소 resource/account flag를 생성한다.

기존 array policy는 version===1, resources/accounts가 존재하면 array, tracked resource 및 account known operation이 존재하면 boolean이어야 한다. 현재 metadata는 최대16 top-level keys/100 resource keys, 64KiB serialized value, depth16/10000 nodes/array당1000 entries의 UTF8 array/scalar tree만 허용한다. 객체·PHP reference aliases(순환 포함)·nonfinite floats·잘못된 UTF8·미래 version은 fail closed. 이 제한은 후속 writer가 다른 범위 metadata를 조용히 삭제하거나 정규화하는 근거가 아니다.

현재 known flag가 true이면 allow, false이면 deny, 없으면 unset으로 비교한다. proposal의 boolean과 **논리 값이 다른 항목만** bool patch를 쓴다. 같으면 raw presence/value/순서를 보존한다. unset(false) → proposal false는 명시 deny 값을 쓰지 않는다. unknown publish/home/adopt/popups 등의 범위, resource 안의 추가 operation, top-level unknown metadata도 그대로 남긴다. page create/delete N/A는 기존 boolean 값이 true여도 수정하지 않는다. 기존 malformed known flag를 수정으로 덮어숨기지는 않는다.

changes는 resource catalog 순서 및 view/create/edit/delete 순서, 마지막 accounts.create/delete 순서이다. before는 allow/deny/unset, after는 allow/deny이다. 전체 논리 변경이 없으면 changed=false와 빈 changes이므로 후속 저장/확인을 실행하면 안 된다. explicit unset→deny touched-state 작업은 이번 입력에 없다. 동일 proposal을 다시 merge하면 더 이상의 변경을 생성하지 않지만, 이것은 native 저장 요청의 영구 retry ledger나 원자적 CAS 보증이 아니다.

## TDD 증거

- `artifacts/next-cms-cp302-native-input-red.log`: 실제 missing class RED.
- `artifacts/next-cms-cp302-native-input-reference-red.log`: reference alias가 caller 값을 바꿀 수 있는 실제 RED와 fail-closed 수정.
- `artifacts/next-cms-cp302-native-input-green.log`: pinned PHP 357 assertions PASS.
- `artifacts/next-cms-cp302-native-input-related-green.log`: 전용 및 기존 management/state 5 Python tests PASS.

Docker는 기존 pinned WordPress PHP image, network none, repository read-only mount로 실행한다. WP bootstrap·실계정·Stage·DB/S3·Gate·Git·Plane 쓰기는 0이며 합성 password/정책만 메모리에서 사용한다. 이 checkpoint는 mutation endpoint 등록이나 실제 권한 저장 완료를 주장하지 않는다.
