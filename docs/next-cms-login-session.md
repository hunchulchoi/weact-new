# Next CMS password login and session cookie

`POST /api/cms/login` is the first Next-only credential-to-session HTTP boundary. It verifies a strict same-origin JSON credential pair, then invokes the migrated-account verifier and `OwnedCmsSessionLifecycle`; it never contacts WordPress or accepts a caller-supplied actor/role.

## Request and response

- Accepts only `login` and `password`, rejects duplicate JSON keys/accessors/extra fields, and bounds the streamed body to 5 KiB and 5 seconds.
- Requires HTTPS public origin, exact `Origin`, same-host route, JSON content type, and rejects `Sec-Fetch-Site: cross-site`.
- Invalid credentials receive a fixed 401. Storage/configuration errors receive a fixed 503. Neither response exposes login existence, hash, actor ID, database details, or causes.
- Success sets an opaque 256-bit bearer token as `__Host-weact-cms` with `Path=/; Secure; HttpOnly; SameSite=Lax`, `Max-Age`, and `Expires`. The token is absent from JSON and must never be logged or persisted outside its SHA-256 digest.
- Every response is `no-store`, noindex and nosniff. The route has no public redirect parameter.

## Runtime requirements and current gate

The Node runtime composes `PostgresOwnedCredentialAccountRepository`, `OwnedCmsPasswordCredentialVerifier`, `PostgresSessionLifecycleRepository`, and current identity checks through the shared PostgreSQL pool. The session TTL has no code default: `WEACT_CMS_SESSION_TTL_SECONDS` must be set to 900–86400. Database credentials must use `WEACT_CMS_DATABASE_URL` for the dedicated TLS `/weact` database.

The required owned identity/session/account schemas are additive migrations and have not been applied to Stage. Existing WordPress users and roles have not been imported. Login therefore remains unavailable until account mappings, password compatibility policy, read-capability approval, grants, migrations, are reviewed and qualified. Credential verification is now bound to the locked identity version before issue. Custom WordPress password filters and unsupported hash formats cannot authenticate.

`POST /api/cms/logout` revokes the current bearer digest and expires only the host cookie. `/admin/login` is the login form and `/admin/owned-drafts/new` is a Next draft editor. These paths use Next credentials and session APIs. Other feature routes require separate dependency audits; this auth checkpoint does not prove complete WordPress cutover. See [auth cutover and reviewed account migration](next-cms-auth-cutover.md) for the current native auth path and remaining deployment evidence.
