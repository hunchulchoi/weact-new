# Current animal gallery receipt — CP184

MVP #59/#62: the SSR gallery now includes a required `galleryVersion`, a lowercase SHA-256 of the validated full native public detail JSON serialization. It exposes no native URL, asset identity or storage grant. It is a consistency witness, not authentication, a monotonic revision or a WordPress CAS version.

`PublicAnimalGallery` sends that witness with each explicit position. The photo BFF accepts only the canonical query `?variant=card_640&position=N&galleryVersion=HASH` (card_320 is also supported), rejects duplicate/encoded/unknown parameters, and forwards no cookie. Current native metadata is read first: a mismatch returns 409 before any image download, rather than pairing old ALT/order with new bytes. The existing full second metadata fence, SHA and full decode remain required before emitting bytes. Native withdrawal remains 404; failures remain private/no-store and noindex.

Existing decorative list-card calls and explicit position calls without a witness remain compatible. Actual SSR gallery calls always use the witness, and the SSR/props validators reject missing or malformed witnesses. A changed proof remounts the photo and resets gallery selection. Empty galleries remain empty.

Whole receipt changes, including body text or source key order changes, conservatively invalidate the proof. Refreshing the detail page obtains current facts; the image does not silently retry with new facts. This does not make separately read animal body and gallery atomic, withdraw pixels already displayed in a browser, or enable customer writes. Unit tests exercise real pre-download drift, current success, strict query validation, owner withdrawal and DOM remount; stage qualification is reported separately.
