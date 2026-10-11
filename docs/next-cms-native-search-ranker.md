# CP221: pinned Relevanssi ranking policy in memory

`NativeSearchRanker` adds an actual TF-IDF and conditional fuzzy candidate-ranking
policy to the independent search modules. It is not registered in WordPress or
connected to a serving route. CP223 subsequently connects this ranker to `NativeSearchIndexReader`; see
[next-cms-native-reader-ranking.md](next-cms-native-reader-ranking.md) for the
actual reader integration and preserved current-source authority. This module alone
does not complete MVP #61 or establish full native search parity.

## API

```php
$candidates = (new Weact\NativeSearchRanker())->rank($snapshot, $preparedQuery);
$current = $trustedCurrentProjector->project($candidates, $asOf);
```

`rank` returns only a ranked list of `{id,digest}` candidates, never title/body,
raw indexed tokens, internal weights or serving URLs. Digests and IDs are inputs
to `NativeSearchCandidateProjector`, not publication grants. This candidate API
is internal, not an HTTP response. Projection must still happen before public
pagination/counting; batches remain subject to the projector's existing limits.

The complete memory snapshot is reconstructed through
`NativeSearchIndexSnapshot::replace` and must strictly equal the supplied
canonical snapshot, including generation, count, bytes, every complete record
and sorted IDs. This check also runs for an empty query-term list. Prepared query
keys/order and normalized query are the same as CP213: modes results/suggest,
page1..1000, exact mode limit/offset, up to32 distinct two-character-or-longer
UTF-8 terms capped320bytes, no ASCII whitespace/controls/DEL. No analyzer, SQL,
WordPress or index write is invoked by product code.

## Implemented vendor rules

The historical compatibility reference is the official pinned
[Relevanssi4.28.4 archive](https://downloads.wordpress.org/plugin/relevanssi.4.28.4.zip).
The archive was used only to compare ranking behavior; the removed root
WordPress Dockerfile no longer downloads or installs it:

```text
archive SHA256: 44a042ee2c255fc5a1eb2a9793643147e528b4400e0b0949a58ef772f2eddff5
lib/search.php SHA256: df1d57da53ad944fa0a3856a56c0a2fa70906a16b94a87bce948984aaeef82ed
```

The unchanged `lib/search.php` is included as the test-only fixture
`tests/fixtures/relevanssi-4.28.4-search.php`; its hash is asserted before use.
The fixture retains the original author/package/GPL notice. Relevanssi is
copyright2026 eurodata comesio solutions GmbH, authored by Mikko Saari, under the
GNU General Public License; the archive plugin notice permits GPLv3-or-later and
its plugin metadata also specifies GPLv2-or-later. This copied search source and
its derivatives retain the upstream GPL licensing; see
[GNU GPL](https://www.gnu.org/licenses/gpl-3.0.html) and the original source header.
The fixture is not required by production code and does not install a plugin.

The implemented subset follows these original functions:

- `relevanssi_calculate_tf` (`search.php:1403`): for the CMS's three represented
  fields, TF=`titleCount*6 + excerptCount + contentCount`. Title boost6 is fixed by
  `CmsSearch::options`; content boost1 is the vendor default. Comments, links,
  author, taxonomy/custom fields are outside the existing native index contract.
- `relevanssi_generate_df_counts` (`search.php:1559`): DF counts distinct documents,
  not matching token rows. Terms are processed in ascending DF order, preserving
  original query-term order on equal DF.
- `relevanssi_search` (`search.php:274`):
  IDF=`max(1, log((docCount+1)/(df+1))²)`. Each matching token row contributes
  `TF*IDF`; matching rows/terms accumulate per document. All terms must match
  before a document becomes a candidate (AND), with no OR fallback.
- Suggestions use prefix-only partial matching, matching the current
  `CmsSearch::register` fuzzy-query override. Suffix-only matches are excluded.
- Results first collect exact token matches. The vendor's `sometimes` retry is
  triggered only when **no exact SQL match rows exist for any query term**, before
  `relevanssi_post_ok` and before final AND filtering (`search.php:347`). It is not
  triggered merely because the final AND/authorized result set is empty. The
  second pass matches token prefixes OR suffixes, never arbitrary substrings.
- Even in an exact pass without fuzzy retry, a term whose exact DF is zero uses
  fuzzy DF for term-processing order/IDF (`search.php:1592`).

Native Nori tokens are unchanged; this module does not reanalyze, lowercase,
truncate or fabricate a token. Per-document title/summary/body entries for the
same token are combined as the vendor's one document/token row. Terms such as
`12` and `012` retain distinct byte strings. Literal `%`/`_` characters in a term
are not treated as SQL wildcards.

Document count is the number of snapshot records containing at least one token
row, equivalent to a fresh `COUNT(DISTINCT(doc))` over this represented corpus.
Empty records do not invent indexed documents. It does not read a cached native
`relevanssi_doc_count` option or reproduce the vendor's random100 fallback when
that option/update is unavailable.

## Explicit compatibility boundaries

Tests demonstrate vendor weight-order/candidate equivalence for the fixed
represented token corpus and CMS field defaults. They do not establish:

1. Native SQL equal-score/equal-TF row order. The memory snapshot lacks native
   WordPress IDs and SQL insertion/collation order. Equal total weights use stable
   original ID byte order; a test explicitly demonstrates an allowed native tie
   difference. This must not be called exact total-order parity.
2. Database term collation, vendor re-tokenization/stopword/synonym/stemming or
   phrase parsing. The differential harness injects prepared token input through
   a port, since those concerns precede this policy. Only byte exact/prefix/suffix
   matching of the existing validated index terms is implemented.
3. Additional persisted content/post-type boosts, recency plugins, external
   `relevanssi_match/results/search_again` hooks or a corpus containing other
   indexed types/fields. `CmsSearch` fixes titleboost6 and AND/OR behavior, but does
   not globally override every such extension or saved option.
4. DF/global document-count scope outside the supplied snapshot, stale cached
   native counts or native SQL query restrictions not represented by the corpus.
   Current publication is still enforced by the trusted projector after ranking.
5. Vendor SQL throttling beyond1000 matching document/token rows per selected
   query term. This policy refuses that complete read instead of pretending to
   reproduce vendor LIMIT/include-match queries with unavailable SQL row order.

These are migration work items, not switches to bypass current authorization or
serve an approximate fallback. The existing native Relevanssi+Nori runtime and
its gate remain unchanged.

## Bounds and all-or-nothing behavior

Snapshot/record bounds remain CP207/CP203:1000records,16MiB encoded snapshot
records,4MiB per record,1MiB token strings and50,000distinct field entries per
record. Query-term comparisons across the corpus are capped at4,000,000. The
ranker aggregates one document at a time rather than duplicating a complete
expanded term-row table. Per-term match storage is capped at1001 sentinel rows;
selected matching sets over1000 refuse the read before returning candidates.
These are operation/encoded-size bounds, not a worst-case heap guarantee.

Malformed plans/snapshots, changed digests, budgets and unsupported throttle
windows throw exactly `RuntimeException('Search ranking unavailable')` with no
previous cause/private SQL/content. No partial ranking is returned. A valid empty
corpus or valid empty prepared terms returns an empty candidate list; analyzer or
source failure is not converted to fabricated empty results.

## TDD and actual differential evidence

Missing module baseline is recorded in
`artifacts/next-cms-cp221-ranker-red.log`. The final pinned offline PHP harness
reports365assertions in `artifacts/next-cms-cp221-ranker-assertions.log`.

The harness calls the actual unchanged vendor `relevanssi_search` function, not a
copied expected ranking formula. Vendor DF queries, fuzzy-loop decisions, TF/IDF,
weight accumulation, AND elimination and relevance sorting execute from the
fixture. Only WordPress option/filter/prepared-token/cache ports and in-memory
SELECT result rows are modeled. These ports use the current CMS title6,
content1, AND,1000-row and suggestions-prefix settings. There is no WP runtime,
network or database. This is algorithm differential, not SQL/HTTP parity.

Coverage includes an IDF-driven ranking reversal against the unchanged CP213 TF
reader on the same corpus,24deterministic randomized corpora comparing candidate
sets and all unequal vendor weight order, exact/cross-field AND, multiple fuzzy
rows per document, suffix distinction, partial-exact AND0 without fuzzy, revoked
exact candidate without fuzzy, Korean terms, field-row aggregation,1000/1001row
bounds, malformed whole snapshots/plans, and real current-projector removal of
the highest-ranked candidate. Exact equal-score ordering is separately tested
and documented as non-equivalent. Pinned PHP uses its default128MiB heap.

Fresh checkouts reproduce the differential offline because the approved GPL
source fixture is tracked with the harness. The Python runner mounts the repo
read-only in the pinned PHP container and disables network. The module/reader/
snapshot/record/projector/query/fallback/token regression outputs and source lint
are recorded in `artifacts/next-cms-cp221-ranker-related.log` and
`artifacts/next-cms-cp221-ranker-lint.log`.
