# CP247: fixed nginx-to-FPM independent search path

The existing nginx server now sends only the exact normalized location
`/native-search` to its existing `wordpress:9000` PHP-FPM service, with literal
`SCRIPT_FILENAME=/workspace/scripts/search/native-search-http.php`. The
production nginx Dockerfile's existing replacement also changes this new
upstream occurrence to `weact-new-php:9000`. No listener/service, network,
compose environment or deployed gate is added or enabled in this checkpoint.

The script's fixed module loader and CP243 entrypoint execute without WordPress
bootstrap. `REQUEST_URI=$request_uri` preserves the original raw path and
encoded duplicate query pairs. The fixed logical script name and empty
PATH_INFO cannot select a file from public input. There is no `try_files`,
document-root-derived script path or static-file fallback in this location.
Nginx normalization does not grant encoded/traversal aliases: the entrypoint
checks the original literal `/native-search` path and refuses them with 404.
The slash-suffixed `/native-search/` continues to use the original site fallback;
this patch does not add a prefix route or change unrelated locations.

## Closed by default and private responses

Normal valid requests remain 503 while the existing independent serving/runtime
allow flags are absent. These gates are evaluated by the standalone PHP script,
not enabled through FastCGI request parameters, HTTP headers or query values.
Malformed raw requests still return 400 before configuration, non-GET methods
return 405, and HEAD returns 405 with Allow GET and no body. No configured
snapshot, database credential or analyzer endpoint is created/inferred by
nginx. Existing WordPress REST/public/admin and worker/write/publication gates
remain unchanged.

FastCGI caching is explicitly disabled. Cache-Control, nosniff and noindex
headers are replaced by one fixed private/no-store value on this location,
including gateway error responses. The gateway connect/send timeouts are five
seconds and read timeout twenty seconds, alongside CP237's cooperative
15-second runtime budget and individual SQL/Nori bounds. A disconnected FPM
can still return nginx's 502/504; this patch does not invent a native JSON
success or convert every gateway failure into native 503.

## HEAD defect found through the real transport

The previous CP243 test combined `!isset(content-length, content-type)`, which
proved only that at least one header was absent. Actual nginx/FPM exposed PHP's
automatic `Content-Type: text/html; charset=UTF-8` on HEAD 405. The original RED
is preserved. The entrypoint body-null emitter and dependency-failure HEAD
fallback now suppress `default_mimetype` and explicitly remove both headers;
GET JSON encoding/content types are unchanged. The old PHP assertion now uses
separate absent checks joined by AND, and the actual nginx/FPM test separately
checks each header. This is a follow-up fix to the frozen CP243 version.

## Offline actual HTTP evidence

`tests/test_native_search_nginx_fpm.py` uses the pinned nginx/PHP images,
read-only deployed-style script/module binds and synthetic document-root files.
The FPM container has `--network none`; nginx shares only that disposable
container's isolated namespace, with no new Docker network or published host
port. The test changes only its disposable upstream address to loopback and
listener to port 8080. A real socket HTTP client runs inside that namespace.
The FPM fixture has a writable 8 MiB `/tmp` tmpfs; an isolated read-only
PHP/user33 standalone-server diagnostic also failed without `/tmp` tmpfs and
ran with it. This is not a claim about every production image's requirements.

Tests reproduce the missing route (static trap returned 200), then verify
closed 503, raw duplicate/encoded/control/query-size 400, methods/HEAD 405,
nginx-normalized aliases rejected by original URI, and unchanged synthetic
WordPress fallback, static file, health and private-upload rules. Incoming
Cookie and environment-shaped HTTP headers cannot open the gate. No source
PDO/Nori read is enabled: successful closed-path behavior is **not** a real
stage corpus HTTP qualification. Container UUID ownership labels guard cleanup,
including partially failed creates; disposable fixture files are removed.
No customer/DB/S3/index/DDL writes or infra deployment take place.
