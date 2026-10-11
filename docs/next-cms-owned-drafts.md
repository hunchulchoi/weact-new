# Next-owned UUID draft endpoints

The new private draft path is separated from legacy `wp:{id}` editor documents and REST routes.

- `POST /api/cms/owned-drafts` creates a new stored draft using a supplied UUID4 mutation ID, one of the five fixed story resources, title, and HTML body.
- `PUT /api/cms/owned-drafts/{uuid}` updates only that route UUID at an expected current version, with a new mutation ID.
- `POST /api/cms/owned-drafts/{uuid}/preview` previews only the same owner's current stored version as validated rich display JSON.

Mutations require the opaque `__Host-weact-cms` cookie, exact same-origin `Origin`, HTTPS public origin, JSON with unique keys, exact field sets, and bounded streaming input. The application rechecks current session/identity and exact owner within the draft operations; the client cannot submit actor or role information. Responses are private/no-store, vary by cookie, noindex/nosniff, and strip security identity from the draft receipt. Create/update use compare-and-set versioning, unique mutation receipts, and revision history. Preview exposes no raw HTML or media grant.

These endpoints are an independent CMS slice. There is not yet a login UI, draft listing API, editor UI, Next-owned publish/revoke workflow, or migrated legacy content reader. The browser editor and public stories pages still use old WordPress-backed routes. Stage schema/grants have not been applied; DB configuration and approved account mappings are still required before any endpoint can serve data. This work neither changes legacy UUID/URL mappings nor provides evidence that old posts can be removed.
