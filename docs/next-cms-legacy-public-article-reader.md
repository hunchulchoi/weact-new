# Next PostgreSQL reader for existing content UUIDs

When `WEACT_CMS_PUBLIC_CONTENT_BACKEND=postgres`, `/?content=<UUID>` reads
from `cms_owned_publications` first, then from
`cms_legacy_content_catalog`. Both sources require an existing, lowercase UUID
and a currently published, non-future row. An unavailable PostgreSQL source
does not fall back to WordPress. Legacy lookup also refuses UUIDs already
reserved by a Next owned draft/publication.

Legacy `body_html` is never returned to React. It is parsed server side with
the bounded allowlist renderer and passed through the strict Next public rich
body validator. Media references in the catalog, embedded images, or omitted
links stop the detail response with a generic unavailable result. This avoids
silently dropping legacy images while implying their body is complete, and
does not invoke the former WordPress photo metadata/binary route.

The current catalog schema preserves `content_id`, `source_url`,
`source_post_id`, raw `body_html`, and `media_references` JSON, but does not
provide a verified public attachment-to-object mapping, publication-rights
receipt, current immutable object version, or Next public media grant. Until
those fields and their source data are verified, articles whose body has any
media references remain unavailable through this path. That limitation is
intentional and is not evidence that their media was migrated.

The focused tests exercise UUID preservation, structured HTML projection,
photo and embedded-image fail-closed behavior, cross-source UUID reservation,
and the detail loader's PostgreSQL-only legacy fallback. They use synthetic
rows; they do not prove that the Stage catalog has been populated or that the
existing legacy corpus is renderable.
