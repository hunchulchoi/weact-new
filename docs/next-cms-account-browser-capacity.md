# CP360 — account list transport capacity

CP356's browser transport initially reused the board-layout 64 KiB limit for account lists. The existing account read contract permits 1,000 rows and the server source has a 4 MiB ceiling. Valid account lists with normal bounded labels can exceed 64 KiB. The browser now uses the same 4 MiB limit for GET, retaining 64 KiB for the fixed six-field POST receipt.

Browser fetch exposes decoded response bytes while compressed response headers can still describe the wire representation. `gzip`, `br` and `deflate` are accepted; decoded bytes must stay below the relevant ceiling. Exact Content-Length equality still applies to uncompressed responses. Unsupported encodings, oversized decoded bodies, bad media types/UTF-8/BOM, redirects and invalid projections remain errors. The five-second deadline and nonblocking abort cleanup are unchanged.

The existing 1,000-row projection and three supported compressed-header cases first failed in actual transport tests. Mutation receipts retain their smaller limit. This checkpoint changes only the browser transport and its tests/documentation; no account, native permission, Stage write setting, fixture, schema or object is changed.
