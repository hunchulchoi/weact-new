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
`source_post_id`, raw `body_html`, and `media_references` JSON. Migration
`20261011_010_legacy_public_content_media.sql` now supports every source image
position and all four existing derivative sizes. Next also serves the existing
`/wp-json/weact/v1/cms-media/{owner}/{attachment}/{uuid}/v{version}/{sha}/{variant}.webp`
URL shape directly, so the public URL remains stable after WordPress is removed.
The compatibility route reads only an exact current manifest whose catalog
entry is public and whose media rights are approved; it checks the object
digest and WebP bytes in MinIO and rechecks the manifest before responding.

The Stage table and manifest data are still absent or unverified. Migration
`010` remains unapplied, and existing image rows default to pending rights and
hidden publication. Articles whose inline media has no matching approved
manifest therefore remain unavailable through the article reader. This code
does not establish that the legacy media was copied to MinIO or that its rights
were granted.

The focused tests exercise UUID preservation, structured HTML projection,
photo and embedded-image fail-closed behavior, cross-source UUID reservation,
and the detail loader's PostgreSQL-only legacy fallback. They use synthetic
rows; they do not prove that the Stage catalog has been populated or that the
existing legacy corpus is renderable.
