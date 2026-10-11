# CP374 — readable scoped draft creation

MVP #73 requires a test account to create and reopen its own draft. A scoped
account could previously allocate and commit a draft which was missing from its
read allowlist, then receive a 404 from the creation response. The new offline
integration test reproduced that failure after the existing 67 creation
assertions passed.

`CmsCreate` now calls `CmsDemoScope::recordCreated` after native owner,
projection, revision and receipt checks, within the same caller-owned database
transaction. It refreshes the session and creation grant, and obtains the
actor-visible detail before COMMIT. A scope update or detail failure rolls back
the native owner, metadata, revision, projection, receipt and scope together.
Rollback also evicts the actor's user metadata cache. Search effects remain
queued after COMMIT. An exact receipt replay adds no scope membership and cannot
restore a membership removed by an operator.

Verification uses the pinned PHP image with network disabled and the repository
mounted read only:

- Genuine RED: scoped creation committed a new owner and returned 404.
- GREEN: 15 new integration assertions, including reopen, receipt replay and
  three rollback cases; the fixture also runs the existing 67 creation assertions.
- Related standalone creation 67, creation input 45, mutation 48, demo scope 111
  and created scope 107 assertions pass; PHP lint passes for all three touched PHP
  files. Counts repeated by integration tests are not additional coverage.

Proof logs are `artifacts/next-cms-cp374-scoped-create-{red,green}.log` and
`artifacts/next-cms-cp374-native-related.log`.

This is offline integration evidence. No Stage account, database or object
fixture was created, and neither public write gate was enabled. Actual signed
HTTP create/save/reopen acceptance remains pending.
