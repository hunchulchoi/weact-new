# CP243: standalone native search HTTP serving

This adds an actual serving entrypoint for the independent search runtime.
It does not connect the deployed nginx, Next source, WordPress REST route or
current public search to it. The existing `/wp-json/weact/v1/search` remains
`CmsSearch` with Relevanssi; the Next public search source still calls that
endpoint. WordPress registration would violate this entrypoint's independent
bootstrap boundary, so no WordPress route/hook is added.

## Fixed serving port

`scripts/search/native-search-http.php` is a standalone PHP router script. It
uses `NativeSearchModuleLoader::directory()` to load the fixed checkout or
immutable `/opt/weact/plugins/weact-core/src` module graph. It never requires
`wp-load.php` or reads WordPress configuration. A future trusted operator can
serve it with PHP's built-in server or an equivalent dedicated HTTP/FPM port;
listener/routing/deployment and production server capacity are separate work.
This checkpoint does not start a stage listener or change compose/nginx.

Only the literal `/native-search` path is served. Other paths, including PHP
files, encoded path aliases and traversal-shaped paths, return a fixed private
404 response. No static file fallback is provided. Known-path methods other
than GET return 405 and `Allow: GET`. HEAD has no body/content type/content
length. GET accepts only raw form-encoded `q`, optional `page`, optional `mode`.
The request URI is bounded to 4,128 bytes and its query to 4,096 bytes on this
path; the controller applies its smaller effective encoded-pair accounting
bound and exact request grammar. Query splitting preserves duplicate keys,
encoded aliases, empty segments and malformed escapes so the existing strict
preflight rejects them. `parse_str`, `$_GET`, normalized path reconstruction
and `QUERY_STRING` overrides are not used.

Method/path/query errors return before **any** environment callback or PDO,
Nori or snapshot activity. URI query parameters cannot select an endpoint,
SQL, credentials or filesystem path. Host, cookies and other HTTP headers are
not inputs to source configuration, no session starts, and no Cookie/nonce is
forwarded. JSON is encoded in full before status/headers are emitted. Responses
retain private/no-store, nosniff and noindex/noarchive; no permissive CORS header
or cache is introduced. The controller's native five-field receipt and exact
safe text/highlight contract are unchanged.

## Disabled by default

`NativeSearchHttpEntrypoint::serve()` receives only the original server method
and request URI, and gathers a fixed allowlist through PHP `getenv()`. It does
not merge HTTP parameters/headers into environment, infer credentials from
WordPress constants or override hostnames. Trusted embedding/test callbacks
are never selected by public input.

A valid request additionally requires `WEACT_SEARCH_HTTP_SERVE_ALLOW=1`.
Absent/other values return generic 503 without connecting. The existing
`WEACT_SEARCH_HTTP_RUNTIME_ALLOW=1` remains required independently, together
with CP237's exact staging/data scope/database host/prefix flags,
`WEACT_SEARCH_ENDPOINT=http://opensearch-nori:9200`,
`WEACT_ALLOW_STAGE_HTTP=1`, and a trusted preexisting private snapshot directory.
Source database credentials remain process-private. Existing CMS write/worker
and publication gates are neither altered nor replaced.

The production script uses a fresh nonpersistent PDO factory; it exposes no
HTTP fixture/analyzer/factory switch. It supports dependency/layout failures
with the same generic 503 body, without outputting stack traces or file paths.
A valid request can succeed only after the actual CP237 PDO native-current
read, Nori, file load, service and controller flow completes with verified
read-only transaction cleanup. No fallback to unverified indexed text or
silently empty results is introduced.

## Limits and evidence

CP237 retains the 15-second monotonic cooperative runtime budget, separate
five-second native SQL and three-second Nori bounds. Production `getenv`,
bootstrap and response emission precede/follow that runtime budget; this module
cannot preempt synchronous blocking trusted ports. Connection-aborted status
is a cooperative cancellation hint and cannot detect every disconnected client
before a write. READ COMMITTED/source rechecks are not a global publication
CAS. No stage/proxy throughput, process pool, continuous index freshness or
cutover has been qualified here.

The dedicated PHP test launches actual PHP built-in servers on **127.0.0.1**
inside a network-disabled pinned PHP 8.2 container and sends real HTTP/1.1
requests with a localhost client. Its synthetic router uses the actual serving
class/runtime/controller, real disposable 0700/0600 FileStore, native PDO
source classes with typed synthetic ports and actual Nori transport parsing.
It tests ready JSON, byte lengths/private headers, duplicate/raw/invalid query
handling, default-disabled serving, HEAD/method/path contracts, cookie/Host
independence, current-source races and rollback/settings failures. The actual
production router script is also exercised over HTTP with default opt-ins
absent. Temporary server/proof/log files and listeners are cleaned up. These
are disposable synthetic filesystem writes only; there is no local database,
MinIO, customer account/data, S3, index/DDL write or remote network use.

Completing this port is a step toward an independent backend. It does not mark
the original full WordPress removal/search migration issue complete.
