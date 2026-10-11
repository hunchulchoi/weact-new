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
