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

The required owned identity/session/account schemas are additive migrations and have not been applied to Stage. Existing WordPress users and roles have not been imported. Login therefore remains unavailable until account mappings, password compatibility policy, read-capability approval, grants, migrations, and credential/security-version binding are reviewed and qualified. Custom WordPress password filters and unsupported hash formats cannot authenticate.

This endpoint issues an authenticated Next session only; it does not make the old WordPress-backed admin pages or routes Next-native. The owned-draft preview API is one protected Next endpoint. A login UI and Next-owned CMS navigation/editor still need to replace the existing WP login links and WP-backed admin workspace before full cutover.
