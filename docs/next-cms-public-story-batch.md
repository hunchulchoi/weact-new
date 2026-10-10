# CP130: bounded public story batches

MVP issue: WK158999-60. The anonymous public story bridge now reads the page's
maximum 25 candidate owners as bounded batches, including the pagination sentinel.
It preserves the existing publication checks, source ordering, null dates and DTO.

Each read uses two sets of projection, native and metadata snapshots. SQL withholds
oversized values before transfer; the read has a 16 MiB aggregate transfer budget,
1 MiB body bounds and the existing per-owner metadata limits. Current snapshots,
candidate membership and layout are compared again before responding. Metadata
caches are request local and cleared on success or failure. No schema, customer
data or storage mutation is introduced.

The category prefilter uses the first metadata row per native key, retaining the
existing native category inference while removing repeated correlated subqueries.

## Evidence

- Native tests: batch 142 assertions, story bridge 83 assertions, content bridge
  82 assertions. Genuine missing-module and old-query failures preceded fixes.
- Actual stage CLI comparison against commit `10ea5c1`: all five first-page JSON
  responses are byte-for-byte identical, including order and pagination.
- Actual stage CLI timings: rescue 1.240 s, animal updates 1.255 s, press 1.417 s,
  notice 0.168 s, report 0.170 s. The three 24-item categories use 43 total
  WordPress SQL queries; the isolated model counts 18 core statements. These are
  different measurements, not a claim of 18 total queries in production.
- Root artifacts: `next-cms-cp130-root-native-profile.log`,
  `next-cms-cp130-root-native-equivalence.log`, `next-cms-cp130-root-batch.log`
  and `next-cms-cp130-root-stories.log`.

The measurements above are CLI checks of real stage data. They do not yet prove
the deployed HTTPS path meets the Next source's whole-operation five-second
deadline. HTTPS and browser checks follow deployment. Customer writes, S3 writes
and DDL writes were zero for these measurements.
