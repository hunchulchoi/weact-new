# CP393 — fixed private clone provisioning CLI

This is an operator primitive for the isolated, owned CMS draft pilot. It does not register a public route, enable a runtime flag, provision an account, or run on Stage as part of this checkpoint. Actual execution and cleanup remain Root operations.

## Entry and authority boundary

The only entry is `/workspace/scripts/fixtures/next-cms-private-provision.php`, from qualified, readonly baked code. `PHP_SAPI` must be `cli`; `SCRIPT_FILENAME`, `argv[0]` and realpath must equal that literal path, with integer `argc=1` and no extra arguments. HTTP method/URI/query fields must be absent. Dotted paths, aliases, another script and simulated HTTP requests are refused.

`WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE` selects exactly `setup`, `inspect`, `cleanup` or `issue_session`. The canonical lower-case UUID4 private fixture run, native draft pilot run and CP386 write fixture run must match. Required flags are private fixture 1, fixed loopback origin, staging, `weactnew_`, data scope `weact-new`, native bridge 1, worker 0, demo 0, search serve 0, generic write scope `disabled`, native draft pilot allow 1, write fixture allow 1 and Stage test allow 1. The readonly startup context pins operation, path/arguments, write fixture run/allow, Stage test flag and raw session channel in addition to its existing private/native snapshot.

There is no caller-supplied require path, code, SQL, operation argument or authority proof. The fixed CP386 fixture retains its own remote/internal DB, canonical home, role, exact actor/post markers, current policy, ownership, journal and customer-conservation checks. The CLI does not widen those checks or general native write gates.

## Startup and handoff

Before loading WordPress the entry requires strict constants: cron and fatal handler disabled, cache/themes/debug display/debug log disabled, fixed `ABSPATH`, plugin and MU directories, and the fixture's library-only flag. Conflicting pre-existing constants refuse. `/var/www/html`, its wp-load/config, fixed MU and readonly module, and the fixed CP386 script must be readable and readonly with canonical paths; file symlinks are rejected.

The entry loads only `/var/www/html/wp-load.php`. Its fixed MU installs the existing physical connection/thread pin, strict mysqli reporting, query fence and `START TRANSACTION READ ONLY` during startup. Existing callback pruning, startup DML refusal and shutdown rollback remain unchanged. This fence begins when the MU is loaded; it is not a sandbox for arbitrary pre-MU wp-config/drop-in code, direct driver calls or outbound network calls. Qualified fixed code and trusted operator environment remain prerequisites.

`CmsPrivateFixtureReadonly::releaseForProvisioning()` is distinct from the unchanged HTTP handoff. It requires the captured fixed CLI context, completed `wp_loaded`, and no active `init`, `plugins_loaded` or `wp_loaded` hook. It checks the pinned connection/transaction, rolls back only its owned readonly transaction, verifies transaction closure, flushes caches, detaches and verifies removal of its query filter, rechecks context, and restores exception/error reporting state. Failure prevents the fixture call; a foreign transaction is never rolled back as owned work.

Only after this handoff does the entry require the fixed `/workspace/scripts/fixtures/next-cms-write-pilot.php` in library mode and call its existing operation. The fixture opens its own transaction. Legacy HTTP/fixture behavior and ordinary CLI refusal remain intact. No loader or production bootstrap includes the new entry.

## Output and private session transport

Setup, inspect and cleanup use `WEACT_PRIVATE_PROVISION_JSON=` plus the fixture's safe result fields; unknown result keys refuse. `httpValidated:false` remains explicit. Errors use only fixed `SOURCE_UNAVAILABLE`; raw exceptions, SQL, credentials, config and environment are not printed.

An ordinary `issue_session` invocation refuses before bootstrap or session creation. Direct main permits it only with exact `WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL=exec-ram`. The channel is pinned through startup and final output. Root must invoke the fixed script using Docker Exec attach and keep its bounded output in private RAM: never as container Cmd, Docker logs, a file, an artifact, chat, or an environment/session journal. An environment flag cannot establish that capture discipline or isolate a hostile local process; this is a trusted operator contract.

In that explicit private channel only, the entry issues the fixture's sealed session in RAM and opens it using the same current native fixture proof. It verifies exact issued keys, native cookie name, positive safe actor ID, future expiration within 30 minutes and current native cookie validation, then emits only `{cookieName,cookieValue,expiresAt,actorId}`. Logging and error display are disabled. The callable library `NextCmsPrivateProvision::execute()` retains the original sealed RAM return for `issue_session` and never prints it. Normal stdout summaries never contain this credential envelope.

## Evidence and limitations

The baseline fixed CLI and missing release API produced two real failures among four Python cases (`artifacts/next-cms-cp393-private-provision-red.log`). A separate late session-channel transition failed before the channel was added to the pinned context (`next-cms-cp393-session-channel-red.log`). Tests cover all four modes, strict entry/arguments/flags, startup DML, premature and active-hook release, late mode/run/channel change, physical handle/thread replacement, cache/rollback/detach failure, unchanged HTTP routes, shutdown and foreign transaction ownership.

Related tests retain the actual pinned WordPress `wpdb` magic-handle and pre-driver refusal check without a skip. A separate private RAM proof composes the actual CP386 fixture with the new envelope conversion, checks native issue/open/validation/revocation, and discards credentials without printing them. Namespace mysqli transaction ports are synthetic; no MariaDB transaction, full wp-load with a database, Docker Exec credential capture, HTTP acceptance or Stage provisioning is claimed by these tests.

Final related Python result: 12 passed, no skips (`artifacts/next-cms-cp393-final-related.log`). Direct pinned provisioning and existing readonly harnesses pass 152 and 256 assertions; four PHP syntax checks and the new Python AST check pass (`next-cms-cp393-final-native.log`).

## CP406 paired safe main output

The public summary allowlist now accepts the fixture's optional `root` only
for **PASS setup/inspect**. Its exact pair is `{id,publicId}`: a positive native
JavaScript-safe integer and lowercase UUIDv4. Extra fields, null, boolean or
string IDs, oversized IDs, malformed UUIDs, and identity on FAIL or cleanup
are refused with the existing fixed secret-free failure envelope. A successful
fixture without this optional field remains compatible. Session mode uses its
unchanged separate RAM-only envelope.

The identity is generated by CP386's current owned actor/run/post/projection
proofs, not by the main output filter. Passing its syntax check does not itself
create ownership, permission or HTTP acceptance. It is the original synthetic
setup root even after another scope-created draft is added. Customer identities
and post text are not part of this summary.

A Docker subprocess test executes the **actual `main()` and `execute()`** using
a readonly fixed-path synthetic wp-load/fixture port, user 33, network none,
and a disposable synthetic filesystem. The startup SQL handoff in that test is
a stub; existing separate physical readonly tests retain their assertions.
The test demonstrates missing allowlist RED for setup/inspect, exact successful
passthrough, all invalid-root and cleanup/FAIL refusals, rootless compatibility,
and no canary reflection. An initial unshared macOS temporary mount error is
kept separately as harness evidence, not counted as product RED. No database,
Stage provisioning or real credential is involved.

Evidence: `artifacts/next-cms-cp406-private-provision-root-{red,green}.log`.

## CP456 — 선택적인 실패 단계 진단

`WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=1`인 경우에만 main catch의 기존
`{result:'FAIL',code:'SOURCE_UNAVAILABLE',httpValidated:false}` 응답에
`diagnostic`을 추가한다. 성공·세션 응답, 실행 권한, SQL fence, transaction
handoff는 변경하지 않는다. 진단이 없거나 정확히 `1`이 아니면 기존 응답이다.

`diagnostic.phase`는 다음 고정 문자열 중 하나다:
`entry-context`, `pre-core`, `bootstrap`, `post-bootstrap-context`,
`readonly-release`, `fixture-load`, `fixture-execute`, `result-validation`,
`session-validation`. 로드된 guard가 제공한 진단은 선택적인
`diagnostic.readonly:{stage,reason,function?}`에만 보존한다. stage는
`idle/register/context/pin/transaction/query-filter/readable/finish`, reason은
`syntax/verb/variable/function/context/driver/transaction`으로 제한한다.
function은 reason이 `function`일 때 `version/utc_timestamp/other`만 허용한다.

추가 필드, 알 수 없는 값, 잘못된 타입 또는 진단 callback 예외가 있으면
**diagnostic 전체를 폐기하고 기존 일반 FAIL 응답을 보존**한다. exception,
SQL, 원문, 환경, 경로, 쿠키 및 오류 메시지는 읽어서 출력하지 않는다.
상태 표기는 실패 위치 관측이며 transaction closure나 원인 해결 증명이 아니다.

Guard의 query callback이 던진 Throwable은 `main()`의 try/catch 안에서
잡히므로 PHP의 전역 uncaught exception handler를 호출하지 않는다. 실제
main synthetic bootstrap callback 예외에서도 이 동작을 검증한다. `exit`,
`wp_die`에 의한 종료, catch 밖의 fatal 및 shutdown 실패를 이 진단으로
포착한다고 주장하지 않는다. 새로운 error/shutdown handler는 등록하지 않는다.

DB-free pinned PHP 테스트는 실제 main의 단계별 실패, opt-in/off, 기존 정상
receipt·root·RAM session 계약, guard의 실제 UPDATE 거절 진단 및 악성 진단
canary 미반사를 검증한다. `next-cms-cp456-private-provision-red.log`에는
missing diagnostic/decoder의 실제 RED를, 후속 green 로그에는 합성 port와
기존 guard 회귀를 보존한다. 실제 CP446 실패 원인은 아직 이 변경으로
확정되지 않았으며 Stage/API/DB/Exec 실행은 이 체크포인트에서 하지 않았다.
