# Next public search runtime

The default Next public search source reads live, published rows from the
legacy import catalog and `weact_cms.cms_owned_publications` in PostgreSQL, and calls the private
OpenSearch Nori analyzer directly at `http://opensearch-nori:9200/_analyze`.
Neither public result rendering nor autocomplete uses `/native-search` or
`/wp-json`. Configuration rejects `WEACT_CMS_SEARCH_BACKEND=wordpress`.

The response retains the existing public contract: `query`, `mode`, `page`,
`hasMore`, `terms`, and title/excerpt text segments; content URLs remain
`/?content=<UUID>`, and rendering continues to use React `<mark>` segments.
Only status `published` rows whose scheduled time has arrived are eligible.
The source caps its corpus at 1,000 rows and fails closed if the limit is
exceeded or PostgreSQL/OpenSearch returns malformed/unavailable data.

## Migration boundary

Legacy UUIDs, original source URLs, categories, status and media references
come from `cms_legacy_content_catalog`; existing query paths are kept as
`/?content=<UUID>`. The table requires migration `20261011_006` and the reviewed
export import before production search can serve the legacy corpus. If the
catalog table is missing, the query fails closed; it does not fall back to PHP.

The existing PHP native algorithm ranks a filesystem token snapshot and
rechecks candidates in the WordPress MySQL projection. This Next checkpoint
uses direct Nori query analysis plus bounded current PostgreSQL corpus ranking;
it does not claim exact Relevanssi score parity or fixed-page coverage. A
remaining acceptance gate is to compare Korean morphology and ranking against
the approved legacy search fixture corpus, then add indexed current-document
authority for fixed pages if those pages must remain searchable.

No Stage database, MinIO, OpenSearch index, or deployment resource was changed
by this checkpoint.

The public stories listing reads the same PostgreSQL catalog directly. It
preserves the existing category query and canonical links, selects only
published, non-future rows, and uses stable date/UUID ordering. The old
`/wp-json/weact/v1/public-cms/stories` adapter is no longer used by that Next
page. Article editing, client authentication and permissions, animal
management, and approved public animal photos now have Next-owned
PostgreSQL/MinIO paths. Older `/wp-json/.../cms-media/...` image URLs remain
served by a mounted Next route from the approved PostgreSQL manifest and
MinIO object; this preserves imported content links and does not call
WordPress.

The source checkout may retain migration and historical qualification
fixtures for the legacy plugin. The production image is built only from
`apps/cms/Dockerfile`; the former root WordPress/PHP image Dockerfile has been
removed. The actual Stage Portainer stack still requires a separate Next-only
cutover and post-deploy verification.
