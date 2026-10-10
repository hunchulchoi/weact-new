# Native client management reads — CP294 / WK158999-48

`ClientManagementBridge` registers a mode-bound signed-cookie bootstrap and one
GET endpoint under the existing Next bridge switch. It does not activate the
untracked legacy ClientAccounts/ClientPolicy implementation.

## Authority

- Permissions mode requires `read`, an active signed WordPress session, no
  `weact_client` role, and the explicit boolean capability
  `weact_manage_client_policies`. An administrator role or `manage_options`
  alone never grants this authority. This change does not provision capabilities.
- Accounts mode independently allows that developer authority or an active user
  with exactly `weact_client` and a version-1 `accounts.create` or `accounts.delete`
  grant. Ordinary content access is not required. Native REST additionally
  requires the server-produced WordPress nonce.
- Cache invalidation and repeated native session validation reject disabled,
  expired, revoked, or changed actors. No policy, user, password, audit, token,
  index, marker, or customer row is written by this bridge.

## Snapshot

The query bounds candidates to 1,001; more than 1,000 fails rather than returning
a partial cohort. Each freshly read user must have exactly the client role.
Mixed-role and developer users are excluded. Responses contain safe positive
IDs, original display labels (including blank names), disabled state, independent
account grants, and the nine tracked CMS resource settings. Labels retain at
most 250 Unicode scalars / 1,000 UTF-8 bytes, without controls. Emails, logins,
roles, capabilities, password hashes, and raw metadata are absent.

Two complete projections must agree and final actor/session authority is checked
again. Duplicate policy/status metadata, unsupported policy version, malformed
flags, database errors, oversized responses, and changed cohorts fail closed.
The `sha256:` receipt hashes the safe projection, not a secret or an executable
grant. It is a comparison receipt, not a global atomic database snapshot.

Matrix states describe stored `allow`, `deny`, `unset`, and page create/delete
`na`. A stored edit allowance with denied view remains visible as configuration;
it does not grant execution. Accounts self protection and the last active client
with either account-management grant are derived from the complete cohort.
`canEdit` is always false. No account disable endpoint is added.

## Evidence and limits

Network-disabled pinned PHP tests exercise the real bridge with isolated
WordPress function doubles: explicit developer authority, four delegation
variants, sensitive field exclusion, bounded/ambiguous source rejection, online
revocation/cohort races, GET-only routes, private headers, and stable registration.
Missing bridge/registration and SQL-error cases were recorded RED before their
fixes. No actual Stage account permissions or fixtures were changed. Actual
authorized account reads and permission/account mutations remain separate work.
