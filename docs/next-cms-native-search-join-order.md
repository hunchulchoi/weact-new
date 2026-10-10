# Native search source: domain cursor join order

MVP issue WK158999-61, checkpoint CP204.

`NativeContentsSearchSource` retains its existing SELECT-only source projection,
public UUID ownership checks, original dates, metadata limits, 8 MiB window,
current receipt reread and c.id cursor. The inner projection uses
`SELECT STRAIGHT_JOIN` so that the declared contents → identity → native post
join order is respected. No data model, database index or timeout changes.

## Why

A real stage read with the previous source hit MariaDB SQLSTATE 70100 / driver
1969 under the existing five-second statement limit. Both the corpus read and
current-UUID lookup refused the operation and rolled back; no partial corpus
was accepted. The offline contract tests passed, so this was an actual query
execution gap.

The read-only EXPLAIN of the old query started with native posts using
`type_status_date` (655 estimated rows), then identity metadata and the contents
UUID index, followed by the domain ID sort. This path can evaluate correlated
owner and metadata projections before the small requested cursor window has
been obtained. STRAIGHT_JOIN keeps the domain cursor as the leading input.

A diagnostic using native prepares and unbuffered PDO with only this SQL change
completed both 20- and 100-document windows and their current UUID rereads under
the unchanged five-second deadline. Exact DTO equality and reversed request
rank were preserved, including the 211 unique parameters for 100 UUIDs.
This diagnostic is an explicitly modified-query experiment; the archived product
source must pass its own qualification before it is reported as deployed.

## Regression boundaries

- Add the join-order contract expectation before the product change: genuine RED.
- Keep BINARY UUID/meta-key ownership predicates and indexed ordinary comparisons.
- Preserve all publication/password/future/deletion/category checks and metadata
  duplicate-owner refusal.
- Keep source snapshot and document digests, request ranking and cursor unchanged.
- Preserve SQLSTATE errors, bounded transfer and rollback; no partial result or
  raised statement deadline is accepted.
- No WordPress bootstrap, customer/index/DDL mutation, schema/statistics update,
  server restart or global optimizer setting is part of this change.

Operational raw logs and qualification receipts are in ignored `artifacts/`.
A READ COMMITTED two-read receipt is not a global corpus snapshot or a later
publication grant. Independent serving must still validate current receipts.
