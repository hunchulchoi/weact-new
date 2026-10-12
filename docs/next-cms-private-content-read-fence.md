# Private CMS content final read authorization (#44)

This change closes a current-authority gap in the PostgreSQL legacy CMS editor read path. It adds no WordPress runtime dependency, database schema, permission, publication, HTML allowance or activated write gate.

## Reproduced behavior

At `de1b5a7`, `PostgresLegacyCmsReadRepository.detail()` read the resource grant only before asynchronous SQL. A caller initially holding `view` and `fullRead` could receive private draft HTML even if those rights were withdrawn during that SQL. `items()` could likewise return restricted titles/counts. `cmsRequest()` checked the Next session before the read and emitted the body without checking whether that session had since been revoked or its security frame had changed.

The dedicated fake SQL/session suite reproduced these cases before implementation (17 failures). The final focused/related run passes 360 tests across 15 suites with one worker; TypeScript checking and diff whitespace checking pass. The tests use a synthetic private body canary, not customer content or live database writes. This is an authorization failure at the rendering boundary; no executable-XSS vulnerability is claimed.

## Current behavior

- Capture the exact resource grant by value: actor, resource, and six independent boolean operations. Wrong owners/resources, malformed fields, unknown fields and accessors cannot grant a read.
- Re-read and compare the full current grant after `detail()` has prepared the safe editor body and after `items()` has built the bounded list. Any operation change discards the whole receipt with fixed 403; a failed read is fixed 503. There is no partial body, count, or stale operation descriptor.
- Build workspace navigation only after two identical current resource-authority inventories. This preserves catalog order and emits no previously allowed menu on withdrawal.
- Resolve the opaque Next session again before HTTP serialization, requiring unchanged actor, session ID, identity security version and expiry. Revoked/disabled sessions are fixed 401; a changed valid frame is fixed 403; failures are fixed 503.
- Preserve private/no-store, Cookie variance, nosniff, strict resource/UUID lookup, projection integrity, original HTML preservation, and existing grant semantics. No WordPress transport fallback or source mutation is introduced.

## Existing HTML boundary inspected

`content-compatibility.ts` uses parse5 structure checks plus sanitize-html. Unsupported source structures become read-only, and editor images are reconstructed through validated owner-scoped paths. The legacy write repository stores only the supported prepared body, with current resource authority and CAS. Read-only blog/revision HTML uses sanitize-html before its HTML sink.

Next-owned original drafts are private source snapshots; they are not trusted display HTML. `OwnedDraftHtmlPreviewRenderer` parses them into the strict `PublicRichDocument` contract, drops script/style/template content and ungranted media, validates approved links, and validates the complete resulting structure again. `PublicRichBody` repeats validation and creates React text/mark/table elements; it does not execute source HTML. Existing renderer, table, unsafe-link, escaping, preview, revision and write-authority tests are included in this change's related regression run. These checks do not establish every possible HTML corpus or browser exploit case.

## Limits and remaining acceptance

Repeated current reads bound this request's observations; they are not a database-wide immutable authorization snapshot. Security/policy writers must rotate identity versions atomically and obey the session/identity locking contract. A withdrawal after the final read still requires subsequent requests and serving paths to resolve current authority. SSR callers that read workspace directly receive its current menu inventory; this change's final session fence specifically covers the CMS JSON read handler.

No Stage, local database, credential access, migration, public publication or customer data mutation was performed. Live two-account revocation timing, direct-API/real-browser XSS corpus, CSP deployment and representative authorized legacy-media/markup acceptance remain separate gates. Plane #44 stays in progress; this narrow fix does not complete all of its acceptance conditions.
