# Next public search backend selection

> Superseded by [Next-only public search runtime](./next-cms-public-search-next-runtime.md). The backend selector no longer routes to PHP/WordPress; only `native` is accepted and it now means the Next PostgreSQL + direct Nori path. Deployment settings and legacy-corpus import still require the migration gate described there.

MVP WK158999-61, CP246.

Server-only `WEACT_CMS_SEARCH_BACKEND` accepts `wordpress` or `native`.
When absent the existing WordPress REST search remains authoritative. Native
selects only `/native-search` on the already allowlisted source origin. Invalid
configuration fails before requests. Public query parameters cannot select a
backend, origin, file, or alternative index.
The deployment overlay forwards this server variable from Portainer, defaulting
to WordPress; it introduces no services, networks, storage, or write permissions.

Both SSR results and autocomplete pass their trusted configuration selection
to the same bounded source. Query, pagination, rank, current-public-document
DTO validation and escaped highlight segments retain the existing contract.
Every search performs exactly one anonymous request. Native errors remain
errors; there is no fallback to potentially stale WordPress results.

Fetch exposes decoded response bytes for gzip/br/deflate. Content-Length still
describes wire bytes. The source therefore compares exact length only for
identity responses and retains its 512 KiB limit for all decoded bodies.
Malformed lengths, unknown encodings and oversized decoded responses fail.

The standalone native entrypoint and configured snapshot/source gates must
be ready before selecting native. This checkpoint enables the code path;
it does not change stage Environment, activate an index, cut over the existing
search, or establish live full-corpus result parity. Integration qualification
and source withdrawal/rollback checks remain required.
