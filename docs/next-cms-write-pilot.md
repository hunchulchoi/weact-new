# Draft-only synthetic CMS write pilot fixture

This dedicated fixture provisions one synthetic client and one draft in
`stories.rescue`. It leaves the existing read-only demo fixture unchanged.
It does not enable HTTPS pilot writes, change a service environment, or grant
customer content, shared board settings, animal, popup, schedule, account,
WordPress editor, upload, publication, or deletion authority.

## Owned paths and API

- `scripts/fixtures/next-cms-write-pilot.php`
- `tests/php/next-cms-write-pilot.php`
- `tests/test_next_cms_write_pilot.py`
- this document

Load the script only in an existing authorized native WordPress process.
Define `WEACT_WRITE_PILOT_LIBRARY_ONLY=true` before loading when using its
private APIs. The public CLI mode is `setup`, `inspect`, or `cleanup` from
`WEACT_NEXT_CMS_WRITE_PILOT_MODE`. `execute(mode)` returns only a safe summary;
the script's CLI envelope is `WEACT_WRITE_PILOT_JSON=` followed by that summary.
A failure has a fixed phase and `result: FAIL`, with no underlying exception,
SQL, content, credential, or customer identity. The caller must inspect result;
this fixture does not pretend that a JSON failure means a successful command.

`issueSession()` is a trusted in-process API returning actor, cookie name,
expiry, and an opaque sealed cookie. `openSession(run, sealedCookie)` checks the
current owned account, current scope/grant, expiry, and native online cookie
before returning a raw cookie. Both payloads are **RAM-only private transport**.
Never print, persist, attach, or put them in a proof, shell argument, URL, file,
or artifact. Neither raw nor sealed cookies, passwords, encryption keys, or
raw native session tokens are in the journal. WordPress itself keeps its
ordinary hashed session verifier metadata; this is checked for strict shape,
owned TTL, and a bounded 20 sessions. Issuing a session is an owned fixture
metadata write; it does not establish HTTP acceptance.

## Closed prerequisites

All these checks apply without changing their values:

- `WEACT_STAGE_TEST_ALLOW=1`, `WEACT_NEXT_CMS_WRITE_PILOT_ALLOW=1`, and a lowercase
  UUIDv4 `WEACT_NEXT_CMS_WRITE_PILOT_RUN`.
- Native `wp_get_environment_type()` is `staging`, prefix `weactnew_`,
  `WEACT_DATA_SCOPE=weact-new`, bridge `1`, worker `0`, write scope **`disabled`**, and exact
  native home `https://weact-new.devfor.link/`.
- Exactly one connection mode: remote opt-in
  `WEACT_STAGE_REMOTE_DB_PILOT_ALLOW=1` uses existing DB/S3 hosts
  `stage.devfor.link`; internal opt-in `WEACT_STAGE_INTERNAL_PILOT_ALLOW=1` uses
  existing `mariadb`/`mariadb:3306` and `http://minio:9000`. No host override or
  new database/storage is created.
- An existing outside account is present, and the existing client role has the
  known read/manage baseline. The role is never edited. The new account gets
  explicit per-user false capabilities, including domain/platform/account,
  classic CMS editor, private post, publish, and delete capabilities.
- No inherited transaction, pre-existing fixture login/journal/slug/UUID, or
  non-InnoDB participating table is accepted.

The policy grants only rescue view/create/edit, with publish/delete false.
The separate native CmsCreate grant and CmsDemoScope use the same exact actor,
run, expiry, and resource. Scope is a restriction, not a grant. Actual native
publication/visibility/lifecycle grants remain absent. General service gates
stay closed, so provisioning alone cannot make `CmsCreate::canCreate()` true.

## Ownership, conservation and cleanup

An early option journal contains exact run, expiry, deterministic root UUID,
actor/root IDs, phase, and count/SHA-256 baselines. There are no caller-provided
proof booleans. Setup creates the account, its denial capabilities, draft,
policy, grant, and scope in one owned repeatable-read transaction. Failed or
ambiguous BEGIN/COMMIT is refused; an owned active transaction is rolled back
and verified closed. An inherited transaction is never rolled back. Real wpdb
uses the same mysqli handle/thread and strict error mode while the transaction
is open; reconnect/query replay is refused.

Cleanup first checks current exact login/email/name/role, dedicated marker,
policy/grant/scope, post run/author/type/draft/tab/public UUID/native slug/source
metadata and projection. Draft title/body edits are allowed when the current
native projection matches them. Root kind is its original `story` marker;
created drafts keep the original absent kind metadata from CmsCreate. Extra
created drafts (up to 20 total owners) require exact current native creation
origin and option receipt plus CmsDemoScope membership. Any unknown actor post,
foreign revision, attachment, relation, source reference, duplicate identity,
marker/grant/scope, unexpected receipt, or uploaded asset refuses all deletion.
Only own revisions are permitted (up to 200 per owner).

The journal/account/post rows and bounded known metadata are locked. Locking
metadata hashes and locking current title/body hashes must match the earlier
native ownership proof, so a stale repeatable-read/cache view cannot silently
justify deleting a changed owner. Indexed next-key/range behavior still depends
on the existing InnoDB WordPress schema; this offline checkpoint has not proved
real MariaDB concurrency or crash durability.

The nine custom domain tables, all customer contents rows, and existing
`weact_cms_sync_error` option are compared by
full-row count and SHA before/after; only previously verified owned public UUIDs
are excluded from the contents comparison. Every own projection is checked,
then removed with exact ID/UUID/author/slug predicates. Native deletion removes
only verified own posts/revisions and account; owned receipts, sessions, and
journal are checked absent. A successful cleanup reports six zero residuals
(users, posts, revisions, projections, sessions, journals). Missing journal or
unmarked partial data is a failure, never blanket deletion or a fake zero.
Expired exact-owned state can be cleaned, but cannot issue a session.

This is a serialized operator fixture, not a general public provisioning API.
Customer hash equality covers the documented domain/contents tables, not every
WordPress/plugin table or arbitrary third-party hooks. Cleanup refuses customer
changes observed against its baseline; legitimate concurrent changes require
operator review. Hook and mysqli guarantees need actual runtime qualification.
No storage API, S3 object, DDL, listener, alias, or deployment is used. Native WordPress/plugin hooks can still perform work during provisioning; an actual operator run requires the separately owned private fixture SQL guard and hook audit. This fixture does not claim that simply blocking HTTP prevents every possible plugin DB/index write. Safe
`storageWrites: 0` reflects that explicit code path, not a storage server audit.

## TDD proof and unqualified boundaries

Missing-module RED is retained in
`artifacts/next-cms-write-pilot-red.log`. Pinned PHP runs with `--network none`,
read-only repository bind, real WordPress `WP_Post`, actual
`CmsDemoScope::recordCreated`, `Cms::syncPost`, `Cms::removeProjection`, and a synthetic WordPress/SQL transactional port.
133 assertions cover exact setup/cleanup, changed bodies, owned created drafts
and receipts, own/foreign revisions, identity/scope/grant/source drift,
locked-row/metadata drift, customer hash drift, SQL metadata errors, malformed
sessions, expiry, missing/unmarked partial ownership, failure rollback, and
inherited transaction preservation and ambiguous commit/failed rollback handling.

The model tests do **not** establish real MariaDB atomicity, native real cookie
signing, cross-process crypto transport, browser/BFF acceptance, or HTTPS write
safety. Parent runs any real stage qualification separately with private RAM
credentials and keeps service gates unchanged until separately authorized.

## CP386 synchronous native hook compatibility fix

The first model omitted actual `Cms::syncPost` execution. Connecting the real
registered native callback reproduced a customer side effect: the non-strict
`save_post` success branch deletes `weact_cms_sync_error`. The retained RED is
`artifacts/next-cms-cp386-native-sync-option-red.log`.

Fixture root creation now removes only the known `save_post` callback at
priority 30 while inserting, then calls `Cms::syncPost(..., strict: true)` on
the fresh inserted owner. `finally` restores the original callback at 30 with
three accepted arguments. An originally absent registration stays absent; an
unexpected priority is refused. Strict sync failures and an exception after
removal both restore the callback and roll back own fixture changes. Other
callbacks stay registered. This mirrors native CmsCreate's strict projection
path; the fixture does not delete or restore customer errors to manufacture
conservation.

`before_delete_post` retains the actual `Cms::removeProjection` callback. Its
current implementation only archives the verified own projection; the fixture
then deletes that exact owned row. It does not touch the global sync-error
option. Tests execute this callback during cleanup rather than treating
projection deletion as an inert stub. The journal's `customerOptions` baseline
adds count and SHA-256 of that known option's raw value, and all conservation
checks verify it remains byte-identical. No raw option value is emitted or
persisted in the journal.

Final native model: 133 assertions. Actual MariaDB/hook/plugin qualification
remains a separate serialized Root step; service gates are still unchanged.

## CP406 safe setup root identity

Successful `execute('setup')` and `execute('inspect')` now additionally return
`root: {id: positiveSafeInteger, publicId: lowercaseUuidV4}`. Both values are
from the original setup journal, after the existing current actor, run, scope,
owned post, canonical metadata, unique UUID, projection, and customer
conservation proofs succeed. No customer IDs, titles, body, or session values
are returned. The pair is the synthetic **setup root**, not a list cursor or
an authority grant. It cannot be used to bypass a fresh native session/scope
check. Editing its title/body preserves this identity; adding another proved
scope-created draft does not change the root.

Cleanup success still returns residual counts and conservation only. Failure
never returns the identity, including failed ownership/projection inspection.
The API remains a native fixture receipt, not HTTP/browser acceptance.

Genuine missing-root RED is retained in
`artifacts/next-cms-cp406-write-pilot-red.log`. The updated transactional model
has **147 assertions** (all previous 133 preserved, 14 added). It verifies
exact setup identity, edited-root stability, unchanged root after a second
scope-created draft, no identity in cleanup, and no identity when each of the
nine ownership drift cases fails inspection. Pinned offline execution uses no
network or real database; Stage/DB/API/Git/Plane mutations remain zero.


## CP485 registered metadata defaults and raw ownership rows

WordPress registers `_weact_content_kind` with default `story`. A native
CmsCreate draft intentionally has no stored kind row, but `get_post_meta()`
returns the effective default, including `['story']` for a non-single read.
Using that API as evidence of stored rows rejected a legitimate second owned
draft and also disagreed with cleanup's locked raw metadata hashes.

The fixture now reads post ownership metadata with `get_metadata_raw()`. Only
its absent `null` result becomes `[]` for a row-list read or `''` for a single
read. False, malformed values, duplicates, row order, and SQL failures are not
converted into absence. The root still requires its stored `story` row; a
created draft still requires **no stored kind row**, rather than accepting an
arbitrary effective default. Owners, creation receipts, and locked metadata
comparisons use the same raw-row contract. Actor/run/scope/grant, projection,
reference, transaction, customer conservation and closed gates are unchanged.

The faithful model implements WordPress's registered default separately from
its raw metadata API. Before the patch, the existing second-created-owner
inspection failed (retained `next-cms-cp485-fixture-raw-red.log`). After the
patch, all existing 147 assertions pass; additional checks cover effective
default versus raw absence, exact root row, duplicate/explicit/invalid created
kind rows, and raw query failure without writes or private exception output.
Pinned WordPress core metadata functions were also exercised offline to confirm
raw absence and effective `['story']`. This proof uses network-disabled PHP
and a synthetic transaction port, not actual Stage or MariaDB cleanup.
