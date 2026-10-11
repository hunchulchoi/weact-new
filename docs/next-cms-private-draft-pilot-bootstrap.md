# CP389 — private clone startup for the draft pilot

The private clone startup restrictions now accept two explicit contexts:

1. The existing `WEACT_NEXT_CMS_WRITE_SCOPE=fixture` context, with its previous environment, cron, table-prefix and route checks unchanged.
2. `WEACT_NEXT_CMS_WRITE_SCOPE=disabled` only when `WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1` and the canonical lower-case UUID4 `WEACT_NEXT_CMS_DRAFT_PILOT_RUN` equals `WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN`.

A disabled scope without both dedicated fields remains refused. No fixture, environment setting, server grant or public write gate is created or enabled by these modules. The actual actor/owned-draft authorization is still the separate `CmsDraftPilot` gate inside native session/create/save.

## Stable startup context

Both `CmsPrivateFixtureBootstrap` and `CmsPrivateFixtureReadonly` capture the write scope, selected mode, raw dedicated allow flag and run in their private startup snapshots. Even unused dedicated fields in the legacy fixture context are pinned. A later switch between two otherwise valid modes, replacement of both matching runs, or a change to either dedicated field is refused with the existing fixed error. No private context is serialized.

The readonly request tuple retains its original indices, so the existing admin-post and REST handoff comparison is unchanged. The accepted HTTP methods and routes, strict query checks, SQL lexical allowlist, physical connection/thread pin, fatal-handler requirement, cron requirement and owned transaction handling are unchanged. The startup transaction remains `START TRANSACTION READ ONLY`; it is rolled back and its caches cleared only after the existing completed-bootstrap/native-route release fence. The native handler then applies its independent request and authorization checks. Dedicated pilot configuration does not allow SQL DML during startup or add upload/publication/lifecycle routes.

Known automatic role/account/reconciliation callbacks are still pruned. Arbitrary third-party hooks and direct driver/network access are outside this limited startup fence; this is not a complete WordPress write sandbox.

## Evidence

The baseline added valid dedicated-pilot startup calls to the actual two modules and produced two failures among five existing Python tests. `artifacts/next-cms-cp389-private-pilot-red.log` preserves those failures.

Final tests cover legacy fixture mode, valid pilot mode, absent/noncanonical/mismatching dedicated fields, late mode/run/allow transitions, both matching run values changing together, startup DML denial, unchanged route/method restrictions, shutdown rollback and native handoff. Existing fatal/cron refusal and actual pinned WordPress `wpdb` magic-handle/pre-driver refusal tests run without skips. `artifacts/next-cms-cp389-private-pilot-green.log` records seven Python cases including the CP387 draft writer regressions. Pinned direct assertion counts and four PHP syntax checks are recorded in `artifacts/next-cms-cp389-final.log`.

This checkpoint performs no Stage API, container, environment, database, account or object operation. The namespace mysqli port used by the startup transaction tests is synthetic; the separate pinned core test exercises the actual WordPress `wpdb` pre-driver query filter with an unconnected mysqli handle. Neither is a real MariaDB or HTTP acceptance proof. Actual isolated clone operation remains a Root-controlled subsequent step.
