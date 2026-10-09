# CP26: bounded object request retries

The real collection import exposed intermittent transport failures on the stage object store, including an original GET and a staging PUT. The same stored original was subsequently readable with its exact byte count. A whole import restart does not solve failures across thousands of object requests, so `Storage::request` now retries each idempotent object operation.

GET, PUT and DELETE use at most three attempts. Each attempt retains the exact object key, request bytes and conditional headers, and computes SigV4 headers again. The first and second retry delays are 100000 and 300000 microseconds. The optional trusted PHP constructor callback permits offline tests to record these delays without sleeping; normal callers remain compatible.

Only WordPress transport errors and 429/502/503/504 responses trigger retry. Redirects, definitive authorization/precondition errors, other statuses, invalid object keys/configuration and oversized response bodies fail immediately. The 20MiB response bound applies before HTTP-status retry decisions. No error includes a URL, credentials, signature or remote error message. The existing 30-second per-attempt timeout remains; worst-case transport exhaustion can take approximately 90 seconds per object call.

TDD evidence: existing request code failed on the first injected transport error. The implementation passes 425 offline PHP assertions, including byte-identical PUT retries, signing on every attempt, conditional DELETE headers, exact delays, capped exhaustion, immediate definitive failures and oversized 503 refusal. The separate official SigV4 vector and existing PHP domain suite remain GREEN. Inventory listing uses its existing separate transport path and is outside this change.
