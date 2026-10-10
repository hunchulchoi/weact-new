# CP151: Public animal photo source

Anonymous photo reads use the existing current native animal detail and media routes. Only the first gallery photo is selected. A strict full detail receipt is read before and after storage; changed receipts fail with 409 and withdrawn owners fail with 404. Plain public animal DTOs do not authorize bytes. No document version or synthetic CAS is added.

The source reconstructs the configured native media path from checked owner UUID, revision, asset UUID/version, SHA and variant. It does not fetch arbitrary gallery URLs. A single five second deadline covers metadata, storage and decoding. Metadata is capped at 20 MiB + 64 KiB, bytes at 20 MiB, images at 40 million pixels. These operational limits are not a claim about all legacy records.

SHA, strict WebP structure and full Sharp pixel decoding bind returned dimensions to bytes. Native ImageProcessor crops card variants without upscaling: small source images therefore preserve their actual square size; duplicate-width srcset may contain only card_320. Full before/after native wire comparison includes fields discarded from the photo output.

No incoming credentials are forwarded, no DB/S3 writes occur, and late/aborted bodies are cleaned up. This does not promise instant withdrawal of bytes already displayed by a browser or atomic authorization across unrelated body and photo requests.
