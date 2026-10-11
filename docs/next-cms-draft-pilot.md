# CP387 — CMS draft pilot native gate

This module is a dedicated synthetic CMS draft pilot, not a general WordPress write switch. No fixture, account, grant, environment flag or runtime is provisioned by this change.

## Configuration and authority

The native gate requires `WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1`, a canonical lower-case UUID4 `WEACT_NEXT_CMS_DRAFT_PILOT_RUN`, staging, `weactnew_`, `WEACT_DATA_SCOPE=weact-new`, the canonical staging home URL, bridge enabled and worker disabled. `WEACT_NEXT_CMS_WRITE_SCOPE` must remain `disabled`.

The signed current user must have exactly the `weact_client` role, native read capability and no enabled capability beyond read/weact_client. The exact single `_weact_next_cms_write_pilot_run` row must match the configured run. The only policy resource is `stories.rescue`, with view/create/edit true and publish/delete false. The existing creation grant and `CmsDemoScope` must have the same actor/run/expiry and rescue-only membership. Expiry is future and at most 1800 seconds. Every scope member is freshly checked as an existing own, password-free native rescue draft with the matching fixture run and exact public identity. Duplicate, malformed or failed metadata reads cannot supply authority.

`CmsDraftPilot::authority()` contains private RAM context only. `sessionProof()` compares two fresh frames and emits only `{version:1,actorId,run,resource:'stories.rescue',expiresAt}` with expiry in milliseconds. Cookie material and private metadata are never part of that attestation. A normal unmarked user receives no attestation. When the dedicated flag is absent, existing session shape and behavior are unchanged.

The CMS-content workspace can advertise `writesEnabled:true` only for a verified pilot actor; its policy exposes only rescue. This is not the generic `CmsMutation::enabled()` flag. The latter is unchanged and false in this configuration. Board layouts, account changes, domain animal writes, upload, publication, restore, trash and visibility still use their existing disabled gates.

## Allowed operations

* `CmsCreate::create`: the existing validated rescue title/category request creates a real blank draft, origin metadata, projection, revision and existing mutation receipt. `CmsDemoScope::recordCreated` adds its owner inside the same existing transaction. The old membership must remain intact and at most one properly marked created owner can be appended.
* `CmsMutation::save`: `intent:'save'` only, own current rescue draft only. Current and proposed canonical content must be basic supported prose or exact validated native tables. Existing ordinary-link validation remains in the basic-prose contract. Cards, photos, gallery blocks, featured metadata and pending-media promotion are not admitted by this pilot.

No publish, unpublish, draft intent, private/schedule/lifecycle transition, imported unmarked post or other resource is accepted. The Next adapter can map its already authorized draft button to native save; that adapter is outside CP387.

Captured private authority is checked again after the existing post/actor lock and before commit. Save requires identical scope membership. Creation allows only the controlled membership append. Existing version CAS, revisions, projection checks, mutation replay rules, native connection safeguards, rollback and post-commit effects handoff remain in use. Replay still requires fresh current pilot authority and current owner/version; it is not a persistent permission grant.

## Evidence and limits

`tests/php/next-cms-draft-pilot.php` executes actual CmsBridge, CmsCreate, CmsMutation, CmsDemoScope, editor-body/table and gate classes against disposable memory ports. WordPress post/block parsing/serialization/KSES comes from the pinned WordPress image, with networking disabled. The baseline produced two actual disabled-writer failures before the gate was added. Final pinned runs pass 219 save assertions and 154 create assertions; the 9 related Python cases pass, and all 6 changed/new PHP files pass pinned syntax checks. Logs are `artifacts/next-cms-cp387-draft-pilot-red.log`, `artifacts/next-cms-cp387-final.log` and `artifacts/next-cms-cp387-native-related.log`. Tests cover signed attestation, text and table saves, create/reopen/scope append, replay with no content DML, invalid environment/metadata/actor/scope, other status/resource/media denial and lock/post/metadata-hook revocation rollback.

These are offline behavioral tests. They do not establish HTTP, MariaDB transaction, Nori effects, staging acceptance or customer data acceptance. The existing transaction operates at READ COMMITTED and provides the same final-read fences as the fixture writers; it is not a global authorization CAS. Actual fixture provisioning, session issuance, Next integration and isolated staging acceptance belong to subsequent controlled checkpoints. No production environment setting is changed here.
