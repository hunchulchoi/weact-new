# CP168: Next pilot navigation and full search

The public segment layout explicitly enables Next pilot navigation. Five menus resolve to the existing fixed page, adoption and story pilot routes. The header submits full searches to `/public/search?q=...` without the original root view query. Suggestions reconstruct only verified known native content/page URLs to fixed pilot paths. Unknown external or aliased URLs remain rejected at the source and UI boundary.

The isolated search SSR pilot preserves native ranking, mark/plain segments and hasMore. It does not invent total counts or dates. Original root URLs and canonical metadata remain the original targets, pilots remain noindex and homepage still resolves to the existing site. This changes navigation within Next pilots; public-root cutover and legacy redirects remain separate acceptance.

Results CSS uses a separate namespace from the header widget. Mobile menu visibility and Escape focus remain independent from search. Runtime result paths are limited to the original root or fixed Next search path; arbitrary form action props cannot introduce external navigation.
