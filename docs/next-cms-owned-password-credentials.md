# Next-owned migrated password credentials

This module verifies approved imported CMS accounts using Node only. It does not
bootstrap WordPress, invoke PHP, migrate accounts, write hashes, issue cookies, or
add a login route. The Postgres migration is a file contract: it has not been
applied or qualified against a live database. Tests use injected clients and
synthetic hashes only; no Stage or local database was used.

## Actual verification

`OwnedCmsPasswordCredentialVerifier.verify({login,password})` implements the
existing trusted session issuer's credential-verifier port. A valid result is
exactly `{actorId}`. Invalid credentials, disabled accounts, unsupported hash
profiles, missing current identities, changed receipts, or absence of explicit
`capabilities.read === true` return `null`. Malformed/duplicate repository rows
and query failures throw the existing fixed `CmsSessionError(SOURCE_UNAVAILABLE)`
without an underlying cause or password/hash in the message.

The account is read twice, including its raw hash, roles, explicit capabilities,
stored policy, disabled state and identity version. Current identity is checked
twice as well. Changes during verification discard the result. Arrays/objects
are copied, no caller-provided actor identifier is trusted, and metadata is never
updated while authenticating. Policy deny/unset/presence and unknown metadata are
preserved; credential success grants no menu/resource/developer authority.

`PostgresOwnedCredentialAccountRepository` accepts an injected query client and
executes one fixed parameterized SELECT per lookup. It joins the current opaque
identity and uses a byte-exact, case-sensitive login lookup, `LIMIT 2`, strict row
count/column/type checks, and no first-row selection on ambiguity. It neither
connects to a database nor receives a DSN. Hash-bearing account records are
private internal values, not browser/public DTOs.

## Hash compatibility and intentional bounds

The reference is WordPress 6.8.3's
[wp_check_password and wp_hash_password](https://raw.githubusercontent.com/WordPress/WordPress/6.8.3/wp-includes/pluggable.php)
and its [portable phpass implementation](https://raw.githubusercontent.com/WordPress/WordPress/6.8.3/wp-includes/class-phpass.php).
The runtime uses pinned [bcryptjs 3.0.2](https://github.com/dcodeIO/bcrypt.js/tree/v3.0.2).

| Imported core hash | Next verifier |
| --- | --- |
| `$wp` + bcrypt | Base64 of raw HMAC-SHA384(password, key `wp-sha384`), followed by bcrypt verification of the suffix |
| `$P$` portable phpass | Original UTF-8 bytes, original salt, iterative MD5 and original phpass encoding |
| 32 lowercase hexadecimal MD5 | Constant-time equality with MD5 of the original UTF-8 password |
| Bare bcrypt `$2a$`, `$2b$`, `$2y$` | Original UTF-8 password; legacy 72-byte truncation retained |

The verifier never trims, case-folds or Unicode-normalizes passwords. Core
`wp_hash_password` trims before creating its default hash, but core
`wp_check_password` verifies the bytes supplied to it. WordPress authentication
wrappers/filters can perform additional preprocessing; this module does not
silently reproduce that stack. Leading/trailing spaces therefore remain
significant. Bare bcrypt embedded NUL is refused rather than guessing PHP
C-string compatibility; `$wp`, phpass and MD5 retain NUL bytes.

Inputs must be well-formed Unicode, nonempty, and at most 4096 UTF-8 bytes.
This bound also applies to MD5, even though core's early MD5 branch precedes its
normal long-password guard. Bcrypt costs 4–14 and phpass iteration exponents 7–20
are accepted. Higher work factors are refused as an operational CPU bound, not
claimed to be invalid WordPress hashes. Unknown prefixes, `$H$`, `$2x$`, Argon2,
malformed hashes and unsupported/custom profiles deny without fallback. The
hash string is printable ASCII and at most 255 bytes.

Synthetic fixtures include Korean/emoji, spaces, NUL, long passwords and bare
bcrypt truncation. They were generated offline from PHP hashing primitives and
the documented core phpass algorithm; tests read static fixtures and do not
execute PHP or WordPress. No customer credential is in the fixtures.

## Required migration and authority inputs

`20261011_003_owned_cms_accounts.sql` is additive to the existing owned identity
table. It stores opaque actor binding, exact login, original private hash,
explicit hash profile, role identifiers, resolved explicit capabilities, and
the bounded stored policy. It supplies no role/capability defaults or grants.
Account metadata is limited to 64 KiB per value, depth 16 and 10,000 nodes;
roles are unique and limited to 100. Known policy flags must be booleans and
policy version must be 1; unknown metadata remains bounded and unchanged.

An approved importer is still required to:

- Resolve WordPress/native account IDs into existing opaque Next actor keys;
  no identity or role-name mapping is invented here.
- Read disabled/policy metadata without duplicate-row ambiguity, preserve
  explicit denial, and resolve current role/capability precedence faithfully.
  An `administrator` label or `manage_options` never implies CMS access.
- Establish exact login behavior/collisions (including legacy case-insensitive
  aliases) before switching to this byte-exact lookup.
- Classify whether a hash used core behavior or custom `$wp_hasher`, hashing
  algorithm/options or `check_password` filters. Those custom behaviors are
  unsupported; classify as `unsupported` or use an approved reset/migration.
- Rotate `identityVersion` atomically for password, disabled, role, capability
  or policy changes, using the existing session invalidation contract.

No rehash/reset workflow, grant adapter, imported capability policy, account
importer, SQL writer, or applied schema is included. The role/capability/policy
data is preserved and fenced, not evaluated into resource permissions here.

## Before a live login endpoint

The caller must add trusted input validation, rate limits, abuse protections,
uniform failure/timing handling, session/cookie/CSRF policies and approved
credential lifecycle handling. Expensive hash work is bounded but this module
does not equalize unknown-account timing or hard-preempt synchronous phpass.
JavaScript cannot promise immediate erasure of password strings; no password or
hash is persisted in receipts, logs or outputs by this implementation.

The two-read fence is a current receipt, not a global transaction or permanent
grant. The existing issuer accepts only an actor from the verifier and begins
its identity transaction afterwards. A change after verification but before
that transaction remains a contract gap: deployment must bind credential
verification to the same security version/transaction or provide an approved
coordinated invalidation policy. Subsequent authorization still requires the
current identity and resource authority checks. No end-to-end login or
WordPress runtime cutover is claimed by this slice.
