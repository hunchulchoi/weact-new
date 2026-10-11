# Next-owned UUID draft endpoints

The new private draft path is separated from legacy `wp:{id}` editor documents and REST routes.

- `POST /api/cms/owned-drafts` creates a new stored draft using a supplied UUID4 mutation ID, one of the five fixed story resources, title, and HTML body.
- `PUT /api/cms/owned-drafts/{uuid}` updates only that route UUID at an expected current version, with a new mutation ID.
- `POST /api/cms/owned-drafts/{uuid}/preview` previews only the same owner's current stored version as validated rich display JSON.

Mutations require the opaque `__Host-weact-cms` cookie, exact same-origin `Origin`, HTTPS public origin, JSON with unique keys, exact field sets, and bounded streaming input. The application rechecks current session/identity and exact owner within the draft operations; the client cannot submit actor or role information. Responses are private/no-store, vary by cookie, noindex/nosniff, and strip security identity from the draft receipt. Create/update use compare-and-set versioning, unique mutation receipts, and revision history. Preview exposes no raw HTML or media grant.

The current grant is deliberately owner-only: an authenticated user can read/update only a draft whose `author_id` matches the current session actor. The runtime has no verified delegated-editor or administrator grant map yet, so a valid session alone cannot read or edit another user's UUID. Public publishing separately uses the same owner-only rule.

The new `/admin/login` form calls the Next credential/session endpoint; `/admin/owned-drafts/new` is the Next-owned story editor. The editor saves, updates, and previews its current private draft. It includes a fixed toolbar for headings, lists, marks, quotes, undo/redo, and tables. Photos, a draft listing API, Next-owned publish/revoke, and migrated legacy content reader remain unimplemented. The old `/admin` page, other admin subpages, and public stories pages still use WordPress-backed routes. Stage schema/grants have not been applied; DB configuration and approved account mappings are still required before the new UI can persist data. This work neither changes legacy UUID/URL mappings nor provides evidence that old posts can be removed.
