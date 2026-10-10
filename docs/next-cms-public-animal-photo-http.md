# CP152: Public animal photo BFF

GET `/public/animal-photos/{lowercase UUID}?variant=card_320|card_640` exposes only verified WebP bytes. Unknown, duplicate or encoded query aliases are refused before configuration/source access. HEAD returns empty 405; other unsupported methods return 405 with Allow GET.

The BFF bounds unresolved parameters and ignored source work by five seconds, copies emitted bytes, independently verifies SHA and Sharp dimensions, and enforces square card_320. The production source fully decodes pixels. Safe 400/404/409/503 responses cannot disclose mutated source error messages. All responses use private no-store, noindex and nosniff; no cookies or ETags are emitted.

Current photo authorization is independent from the plain animal page receipt. This endpoint selects one current gallery photo and does not implement a full gallery, applications, source identity redirects or public-root cutover.
