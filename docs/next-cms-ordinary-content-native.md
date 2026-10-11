# Existing CMS content: native save scope

This checkpoint adds the native half of the existing-content writer. It does not enable Stage writes or prove HTTP/browser acceptance.

## Configuration

Explicit `WEACT_NEXT_CMS_CONTENT_WRITE_ENABLED=1` and `WEACT_NEXT_CMS_CONTENT_WRITE_SCOPE=cms` are required, together with bridge enabled, global write scope disabled, data scope `weact-new`, WordPress staging, prefix `weactnew_`, and worker/pilot disabled or absent. Generic fixture `enabled()` stays false. Workspace declares optional `contentWriteScope: cms`; this is transport configuration, not an object permission.

## Existing posts

Only the four known page resources and five known story resources, with unambiguous native UUID/category, draft or published status, and no password, fixture marker or active demo scope, are eligible. Native `CmsBridge::postFor(..., edit)` verifies the current signed session and online resource/object permission. Original author ownership is preserved; authorized editors may edit an imported post written by another author.

The input intent must be `save`. Title and supported body can change; publication status, author, slug, original URLs, classification, original publication dates, excerpt, UUID and existing featured relationship are preserved. Story projections preserve imported unknown source dates as null. Native fixed pages have no contents projection; their canonical post, identity, version and body are checked directly. Featured input and pending media promotion are refused. Create, restore, trash, visibility and publication transitions are not enabled by this scope.

The existing transaction, row lock, CAS version, mutation receipt/replay, before/after revisions, original snapshots, projection and effects marker remain in use. Object permission and dedicated configuration are rechecked after hooks and final metadata reads. Changes or revocation roll back the transaction.

## Evidence

Pinned PHP synthetic tests cover all nine resources, imported author and dates, UUID replay/conflict, identity mutation, ordinary/fixture isolation, malformed or disabled configuration, late permission/session/configuration revocation, and unchanged fixture/pilot behavior. Test models exercise the production native methods; they do not establish Stage acceptance. First ordinary activation requires integrated Next source/UI checks and an owned real HTTP/browser trial.
