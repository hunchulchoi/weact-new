# Next-owned CMS authentication checkpoint

The active authentication flow is `/admin/login` → `POST /api/cms/login` → the
Next-owned credential verifier and PostgreSQL session transaction. Session
resolution reads current PostgreSQL session and identity rows; logout revokes
the current bearer digest through `POST /api/cms/logout`. These paths do not
bootstrap WordPress, request a WP login/nonce/session, or fall back to WP cookies.
Legacy source adapters still exist for other feature boundaries and are outside
this auth-only checkpoint.

## Connected browser flow

- Central login navigation returns the fixed `/admin/login` path, including
  older callers that supply native source origins. No external redirect is
  derived from those arguments.
- The existing logout button recognizes the owned API's empty `204` response.
  Its previous `200` JSON compatibility remains strictly validated; all calls
  still target the same Next `/api/cms/logout` endpoint.
- The login form keeps passwords in an uncontrolled input, clears it at submit,
  and sends one request. Passwords are not copied into React state/storage/URLs.
  IME, unmount/abort, duplicate submit, redirects, malformed success receipts
  and ignored-fetch cancellation are guarded. The entire browser operation is
  bounded to five seconds; responses are bounded to 8 KiB and parsed strictly.
- A successful browser response is exactly `{authenticated:true,expiresAt}`
  with a canonical future ISO timestamp. HTML/cold pages do not authenticate.
  The cookie is set only by the existing server handler and remains HttpOnly,
  Secure, host-only, SameSite=Lax. No credential appears in the response body.

## Security-version binding

The trusted credential verifier now returns exactly `{actorId,identityVersion}`.
The version is read from current validated account/identity rows, never from
the credential payload. After locking the identity, the session issuer requires
the same version before creating a session; actor-only verifier receipts fail.
The existing final locked identity check and commit boundary remain in place.
This closes the old gap between successful password verification and the first
transactional identity read. Every password/disabled/role/capability/policy writer
must still rotate the identity version atomically and share the identity lock.

## Reviewed migration of existing operator access

The existing insert-only account importer is the deployment path; this change
does not introduce another importer or apply schemas. It preserves original
password hashes, explicit resolved capabilities, roles, stored policy and
disabled state. It computes the security version from those fields. It does not
infer developer/admin access from role labels, assign a default account, reset
passwords, overwrite a conflicting login/actor, or export WP session tokens.

The private offline manifest remains `{version:1,records:[...]}`. Each record
must explicitly provide `actorId`, `login`, `passwordHash`, `hashProfile`,
`disabled`, `roles`, `capabilities`, and `policy`. The operator must review the
actual identity mapping and current effective capabilities, disabled metadata
and policy without duplicate-row ambiguity. Custom WP hash/filter behavior must
be classified as unsupported or handled through an approved reset/migration;
this checkpoint does not invent compatibility with it.

The CLI now requires the exact SHA-256 of the reviewed file bytes:

```sh
npm run import:accounts -- /private/cms-accounts.json --review sha256:<reviewed-file-sha>
```

The file must be a private regular file, not a symlink; UTF-8, duplicate decoded
JSON keys, BOM, unsafe object keys and schema validation run before opening PG.
The operational file cap is the shared strict parser's 13 MiB (previous CLI cap
was 16 MiB); no truncation or partial record import occurs. The raw-file digest
intentionally binds whitespace/key spelling too: changed bytes require a new
review. Only counts are printed. The CLI explicitly loads server-only modules
with Node's `react-server` condition; no WP/PHP runtime is involved.

All batch records are inserted in one owned transaction. Exact retries validate
current identity/account fields; conflicts roll back. A COMMIT failure is
ambiguous: no automatic COMMIT retry or compensating rollback is attempted,
and the connection is discarded. The operator must inspect the destination and
use the exact manifest retry rather than guess whether it committed.

## Deployment and remaining evidence

No Stage data/schema/accounts/environment were changed for this checkpoint.
Tests use synthetic files and injected query clients; they are not live PG or
current-admin login acceptance. Before enabling this flow for existing admins:

1. Preserve encrypted/private account export and mapping under the approved
   retention policy; never commit hashes/passwords or log manifests.
2. Review exact admin actor/login mappings and explicit capability/policy rows;
   migrate those original accounts and qualify password compatibility first.
3. Apply the owned account/identity/session schemas through the reviewed
   deployment process. Configure the TLS PostgreSQL URL, public HTTPS origin
   and explicit session TTL (900–86400 seconds).
4. Prove original operator login, current permissions, session revocation and
   logout over the actual deployment before disabling the old login path.
5. Keep rate limiting, credential-abuse controls, uniform failure/timing
   protection, monitoring and rollback policy in the deployment acceptance.

JS strings cannot promise secure memory erasure; credential request strings
exist transiently in browser/server RAM. The module does not persist or log them.
Browser timeout can coincide with a committed, undelivered session: no automatic
retry is issued and inaccessible bearer rows expire normally. This checkpoint
does not claim a complete WP removal, live admin migration, passkey compatibility,
or Stage authentication qualification.
