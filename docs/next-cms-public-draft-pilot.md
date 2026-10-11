# Public HTTPS draft pilot (CP388)

The Next CMS adapter can expose create and save for one native, owned synthetic
`stories.rescue` account while `WEACT_CMS_WRITE_ENABLED=0` and
`WEACT_CMS_WRITE_SCOPE=disabled` remain in effect. This does not enable publish,
trash, restore, visibility, uploads, board layout, account or animal mutations.

## Server configuration

Set both `WEACT_CMS_DRAFT_PILOT_ALLOW=1` and
`WEACT_CMS_DRAFT_PILOT_RUN=<canonical lowercase UUIDv4>`. The approved upstream
must be `http://weact-new-nginx-1` with `WEACT_CMS_ALLOW_STAGE_HTTP=1`; the public
origin must be `https://weact-new.devfor.link`. Incomplete configuration, generic
write enablement, a different scope, source or public origin is rejected.
The separate native `WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW/RUN` gate must agree.
No deployment environment was changed by this checkpoint.

## Native session proof

Only the native signed session endpoint may attest
`draftPilot: {version:1,actorId,run,resource:'stories.rescue',expiresAt}`.
The expiry is milliseconds, future, at most 30 minutes away, and no later than
the signed session expiry. The actor and configured run must match exactly.
Extra keys, malformed proof and inconsistent identities fail closed. Ordinary
sessions without this field retain read-only behavior.

The adapter stores attestation in a private WeakMap keyed by the exact frozen
session it authenticated. A copied, serialized, constructed or browser-supplied
session/proof cannot authorize a pilot mutation. BFF requests authenticate anew;
Native CMS remains responsible for current scope, ownership, grants, nonce,
version checks, content validation and transaction checks through commit.
Proof, run, nonce and cookies are not added to client editor/workspace responses.

Only state-preserving native `save` intent and rescue draft creation are admitted.
The existing editor's `draft` save command is canonicalized to `save` only for
an authenticated pilot; generic fixture commands retain their existing intent. Non-draft saves and
unexpected source results fail. Workspace is restricted to rescue; list/detail
editing is enabled only for drafts. Delete, publication, trash and visibility
controls remain false. Existing generic private fixture behavior is preserved.

## Qualification

The new test suite first failed 28 of 41 cases on the existing implementation.
After implementing the separate config/session/adapter/BFF path, all 41 pass.
The initial related run passes 77 tests across four matched files; paths not
present in the repository are not counted as suites. TypeScript check passes.
Tests use synthetic source responses and the actual catchall route. They do not
provision Stage accounts or prove real HTTPS save/reopen. Actual deployment,
owned fixture provisioning, HTTPS acceptance and cleanup are separate evidence.

Follow-up integration review reproduced the draft-button command mismatch and
fixed the adapter mapping. The real BlogEditor button now saves through the
adapter using AuthenticatedWorkspace's bounded payload. A source response after
attestation expiry is refused. `bulkPublication:false` hides unavailable bulk
publication controls without hiding edit or create. Final related qualification:
146 tests across 11 files, including 42 source/BFF, one real-editor integration,
five pilot bulk-control tests and existing config/auth/route/editor behavior.
TypeScript check remains PASS. The first full run was taken during TDD and
preserves its one command-mismatch failure; it is not a final qualification.
