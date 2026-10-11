# Owner-only independently-owned stored draft preview

`OwnedCmsDraftPreviewService({drafts, authority, renderer}).preview({resource, id, version})` is a framework-independent private application service. It previews only the current **stored** new UUID draft. It does not accept unsaved title/body, persist, publish, or expose a public URL. No HTTP route, WordPress fallback or database operation is wired here.

## Current owner and receipt checks

Inject the authorized `OwnedCmsDraftService` as `drafts`, and the same trusted current `DraftAuthorityPort` used by that service. A raw repository or caller-claimed actor must not replace these ports. The service validates exact request keys, the existing five story resources, lower UUID4 and positive safe numeric version before authority/read calls.

It verifies the current read frame, calls `OwnedCmsDraftService.read({resource,id})`, and verifies the frame again. Read permission alone is insufficient: the draft's exact `authorId` must equal the current frame's opaque `actorId`. Requested version must equal the stored draft version. Foreign owner or changed current authority yields fixed `FORBIDDEN`; stale requested version yields fixed `CONFLICT`. Missing/mismatched object/resource returns null only under current authority. Malformed or non-owned/non-draft source rows fail closed.

After rendering, it calls the authorized read again and rechecks the exact current actor/security frame. The **whole** original stored snapshot—including raw body, title, dates, owner, resource and version—must still match. Same-version changes conflict. Disappearance returns null and owner change is denied; no partly rendered receipt is returned. Reads are temporal fences, not a global transactional snapshot or permanent grant. Authority can change after the final check, so a later route/request must authenticate again and must never cache this result as public content.

The result contains only validated ID/resource/version/title, safe display structure and the explicit metadata `publication:'draft'`, `access:'owner-only'`, `cacheControl:'private, no-store'`, `robots:'noindex, nofollow'`. It excludes raw body/HTML, author/security frame, media/source URLs and a publication/publicity grant. It is frozen; returned title/text still require text rendering, never raw HTML injection.

## Rendering audit and required convergence

The existing `PublicRichBody` component and `publicRichBodyValue` validator are source-neutral: they import safe display types/link validation and render React text, supported marks, lists and tables without raw HTML injection or WordPress source access. The service reuses that strict structured validator; a focused SSR test passes its clean output to the existing `PublicRichBody` to verify React escaping. This is display-structure compatibility, **not proof of identical end-to-end HTML sanitization or public preview parity**.

The existing `content-preview-value.ts` HTML preparation path depends on `CmsSourceError`, `prepareForEditor` and `cms-photo-body.ts`'s `wp:*` ownership. Existing client `ContentPreview` consumes that prepared HTML/media pipeline. They cannot safely stand in for an owned UUID source. Owned draft `body` remains a private original HTML string, not editor JSON, and the current canonical HTML-to-rich JSON parser is native PHP. It is not reused as a WordPress runtime fallback.

The injected `OwnedDraftPreviewRenderer.render(body)` must implement a trusted source-neutral conversion to exact `{document, omittedMedia, omittedLinks}`. Its implementation is **not provided** here; fake tests return synthetic structures, never pretend to parse the raw body. A later unit must implement and qualify the shared canonical conversion against original content, then use the same conversion and `PublicRichBody` presentation for owned draft previews and owned public content. Unsupported or lossy structure must fail safely rather than invent structure or treat original HTML as safe.

The service validates the returned canonical display document with `publicRichBodyValue` and checks it is already that exact clean structure, permitting harmless object key order differences. Unknown nodes/attrs, accessors, cycles or media nodes that would be silently removed are rejected. Omission counters must be exact nonnegative safe integers ≤10000. Media/gallery/card URLs are never a display grant or fetched by this service; explicit omissions are preserved. There is no source-neutral media authorization adapter in this slice.

Bounds reuse existing owned source title 300 scalars/1200 UTF8 bytes and body 2MiB, and shared structured display validation limits: JSON 2MiB, text 1MiB, 10000 nodes/depth32, bounded tables/cell spans. Thus a valid 2MiB private source may be unrenderable under display limits; this yields a safe fixed failure, not truncation or raw HTML fallback. Unknown dependency errors map to fixed `SOURCE_UNAVAILABLE` without original body/error/cause.

## Route/CDN and deployment gaps

Returned cache/robots strings are requirements, not emitted HTTP headers. A later preview route must enforce current session/object ownership, bounded request/dependency cancellation, explicit private no-store headers, noindex/nofollow, CDN/proxy cache exclusion, credential privacy and revocation handling. No public query/static build/feed/search indexing or shared preview URL may expose a draft. UI must discard stale owner/version/session receipts. This application service has no hard dependency timeout and cannot preempt a hung trusted port; future transports must supply execution bounds.

The converter, owned media grants, HTTP/SSR component wiring, cookie/session transport, CDN/revocation policy and live Postgres authorization are unimplemented or unqualified. No Stage, local service, database, Plane, runtime gate, WordPress account/content or public API is changed. The missing service produced a genuine RED; offline tests cover owner/version/current-authority checks, full receipt races, safe structured result validation, actual owned read composition and source-neutral component rendering.
