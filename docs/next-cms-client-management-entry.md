# Next client management entries — CP296 / WK158999-48

The authenticated entry independently discovers native-authorized Menu
Permissions and Client Accounts links. Discovery reads the fixed mode-specific
native source; names, WordPress roles, local write flags, browser query values,
and existing content grants are not authority. Both reads run alongside existing
menu discovery, have the source's five-second bounds, and private snapshots are
discarded after deriving link visibility. Cross-actor responses discard links
and content. An account-only delegate can enter from the content-denied page.

`/admin/client-permissions` and `/admin/client-accounts` load current private
snapshots on the server. Neither accepts actor/target/role query fields. They
render safe projected data and a native logout control; the refresh link performs
a new server navigation. No cookie or nonce becomes a component prop. Matrix
and account-list components retain their owner/version guards independently.

Both `/api/cms/client-permissions` and `/api/cms/client-accounts` are GET-only,
fixed-path, query-free private BFFs. Other methods return 405 without contacting
the source (HEAD has no body). Reads use one canonical native cookie and the
request abort signal. Safe error codes replace arbitrary source errors; all
statuses carry private/no-store, Cookie Vary, and nosniff headers.

The account decoder enforces the exact clients-only projection, sorted unique
safe IDs, 1,000-client bound, Unicode labels, independent boolean grants, exact
self/last-manager reasons, and consistency between a listed actor and its grants.
Blank native labels are preserved for the component's display fallback.

## Evidence

Runtime modules were missing in the first RED. Navigation initially lacked its
links and actor fencing (four RED cases). The account decoder rejected its two
new actor-consistency cases only after the fix. The first account missing-module
attempt raced creation and passed; it is retained as a non-RED log. An interim
blank-label rejection test was abandoned in favor of preserving valid native
blank names. Neither is counted as defect RED evidence.

New private routes/pages and existing entry discovery pass the focused offline
tests. One related run timed out because older fixtures lacked mocks for the new
management dependencies; those fixtures now explicitly grant no management
authority, with the original five-second test limits unchanged. The failed log
is retained. Actual authorized Stage reads are not claimed. Read-only gates,
customer data, existing accounts, and the untracked legacy implementation remain
unchanged. Permission edits and account mutations remain work under issue #48.
