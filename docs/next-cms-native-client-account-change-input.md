# CP324: native 계정 생성·삭제 입력 계약

`Weact\ClientAccountChangeInput`은 기존 Next CP305 계정 입력과 동등한 raw JSON/syntax 경계를 제공한다. 신규 native writer의 입력 기반이며 아직 route/loader/저장 화면과 연결하지 않았다. WordPress 사용자 조회·중복 확인·비밀번호 hashing·역할 배정·권한 조회·재인증·CAS·계정 생성/삭제를 수행하지 않는다. 기존 write gate나 실제 계정 자료도 변경하지 않는다.

## 정확한 두 입력

공통 필드는 `operation`, `version`, `mutationId`, `reauthPassword`다.

| operation | 추가 필드 | 의미 |
| --- | --- | --- |
| `create` | `login`, `password`, `displayName` | 새 계정의 password와 현재 작업자의 reauthPassword가 별개 |
| `delete` | `targetId` | 기존 target의 양수 JS safe integer ID |

키의 입력 순서는 자유지만 unknown/누락 키는 거절한다. 반환은 기존 Next와 동일한 canonical 순서다. `createPassword`, role/caps/email/policy/disabled 등의 별도 키를 허용하지 않는다.

- version: 정확한 lowercase `sha256:` + 64 hex. 문법이 맞는 값 자체는 현재 snapshot/CAS 승인 증거가 아니다.
- mutationId: lowercase UUIDv4, 올바른 variant.
- targetId: PHP 정수 1..9007199254740991. 문자열/float/boolean/coercion은 거절한다.
- login: `[a-z0-9][a-z0-9._-]{2,59}`. 3..60 ASCII, 원문 보존. 실제 WP uniqueness는 별도 writer가 판단한다.
- displayName: 비어 있지 않은 UTF-8, 최대 250 Unicode scalar/1000 byte, ASCII controls/DEL 없음. trim·Unicode normalization은 하지 않는다. NBSP, combining characters, literal angle brackets 및 space-only 원문도 Next 계약처럼 보존한다.
- 두 password: 비어 있지 않은 well-formed UTF-8, 최대 4096 byte/scalar. 앞뒤 space, NUL/TAB/LF, combining characters를 그대로 보존한다. strength 정책을 발명하거나 trim/normalize하지 않는다. 실제 password 처리 가능 여부와 재인증은 별도 writer 책임이다.

## API와 credential 경계

- `parse(string $raw): array|WP_Error`: raw 문법/키/숫자 proof 뒤 정확한 입력 validate. 성공에는 원문 credentials가 포함되므로 persist/log/browser storage에 쓰면 안 된다.
- `validate(array $input): array|WP_Error`: exact create7/delete5 입력의 값/shape를 확인하고 독립 canonical 배열 반환.
- `audit(array $input): array|WP_Error`: 전체 입력을 먼저 검증하고 `password`, `reauthPassword`를 모두 제거한다. 반환 create5/delete4는 operation/version/mutationId와 해당 작업의 공개 metadata만 담는다.
- `patch(array $input): array|WP_Error`: 이미 password-free인 정확한 create5/delete4의 syntax만 검증한다. 전체 credential 입력을 전달하면 unknown key로 거절한다. 이 projection은 계정 변경 권한, password proof, idempotency ledger 또는 native CAS receipt가 아니다.

모든 실패는 내용 없는 고정 `INVALID_REQUEST`/400 한국어 안내다. 원문 password/hash/JSON/error exception을 반환하지 않는다. audit는 credential **키**를 제외하는 projection이며, 사용자 metadata에 임의로 입력한 같은 문자열을 secret classifier처럼 탐지하는 기능은 아니다.

## Raw JSON 경계

raw envelope는 UTF-8 1..32768 byte다. BOM, 잘못된 UTF-8/JSON, trailing 내용, top-level nonobject를 거절한다. native json_decode가 grammar를 검증한 뒤 bounded scanner가 모든 object의 decoded duplicate key(escaped alias 포함), prototype 키 및 모든 숫자의 원래 표기를 확인한다. 숫자는 canonical unsigned integer spelling이며 safe integer 이하여야 한다. `1.0`, `1e0`, `-0`, unsafe integer를 JSON decoding으로 canonical 정수로 바꾸어 받아들이지 않는다. JSON-looking password/name 문자열 안의 키나 숫자는 검사 대상으로 오인하지 않는다.

최대 depth128/node100000이며 JSON decoder depth128도 함께 적용한다. 현재 exact flat input에는 nested 구조가 필요 없다. 기존 policy input의 private walker는 다른 schema와 결합되어 있어 해당 파일을 확장하지 않고 작은 동일 전략의 scanner를 신규 클래스 안에 두었다.

## 검증 범위

고정 WordPress PHP 8.2 이미지의 network-none synthetic 테스트로 생성/삭제, exact keyset, UTF-8/scalar/byte 경계, control 정책 차이, 최대 credential/label, safe integer spelling, escaped duplicate/prototype 키, BOM/depth/32KiB 경계와 password-free projection을 검증한다. 기존 Next 입력 테스트도 회귀 실행한다. 이는 syntax parity 증거이며 실제 WordPress 사용자 lifecycle, HTTP nonce/CSRF, 권한 변경, transaction 또는 운영 저장 완료 증거가 아니다. 고객 DB/Stage/S3/Git/Plane 변경은 없다.
