# CP140: resolve bounded metadata without loading the whole owner

MVP issues: WK158999-59 and WK158999-60. Root's actual stage query profiler
found that missing registered metadata defaults call `get_post_type`, which loads
the complete native post. This introduced 25 SELECT-star queries in a 24-item
page plus sentinel, despite priming a bounded metadata cache. The detail bridge's
`clean_post_cache(ID)` also loads the owner before eviction.

The detail and batch bridges now install a request-local, owner-scoped metadata
filter from their already validated complete SQL snapshots. It preserves first
and multiple values, native unserialization, raw all-metadata maps, registered
subtype defaults and global-default precedence. Missing values are explicit, so
WordPress cannot reload the owner to resolve its subtype. The filter is removed
in `finally`; other owner IDs are unaffected. Direct post-cache eviction replaces
the cache helper's implicit full-row read. Existing publication and final raw
snapshot comparisons remain in place.

## Evidence

- Actual pinned WordPress metadata/default/post functions: 16 assertions passed.
  The control really attempts an unbounded native post read; the production
  resolver prevents it and removing the scoped filter restores native behavior.
- Existing content bridge: 82 assertions passed; batch bridge: 142 passed.
- Actual stage CLI, all five categories: **18 total SQL statements**, with no
  SELECT-star caller. The earlier CP130 measurement was 43 total statements for
  24-item pages; its historical evidence remains unchanged.
- Against baseline `10ea5c1`, all five current first-page responses remain
  byte-for-byte identical. No synthetic version, date or reordering is introduced.
- Artifacts: `next-cms-cp140-native-query-callers-after.log`,
  `next-cms-cp140-native-equivalence.log`, `next-cms-cp140-metadata-final-green.log`.

This is native metadata selection, not a claim that every existing media byte
endpoint is bounded. CLI evidence is separate from deployed HTTPS acceptance.
Customer data, S3 objects and database schema were not modified by qualification.
