# CP27: requested real collection on the staging preview

User request on 2026-10-09: replace teal, insert agy-collected materials, add a favicon. CP25 applies burgundy/ivory/apricot and the WEACT SVG icon. CP26 adds bounded retries for transient stage object-store failures. This document describes the separate, bounded real collection import; it does not change the synthetic-only dry-run CLI into a production importer.

## Source and mapping

`collection/records.jsonl` remains the immutable observation input. The agy adapter prepares 155 named canonical profiles, excluding two unnamed legacy shells. Deterministic UUIDv5 IDs use a namespace derived from `weactkorea.org`, with `board-<board>-<index>` slugs. `generated_at` is the latest observation timestamp, so reruns preserve the manifest SHA.

| Original board | Public tab | Count | Operational mapping |
| --- | --- | ---: | --- |
| 11 입양가능 | 가족을 기다려요 | 43 | available; open only with an observed HTTPS application link |
| 20 입양준비중 | 만남을 준비해요 | 29 | available, closed |
| 13 입양완료 | 가족을 만났어요 | 77 | adopted, closed |
| 21 명예의 전당 | 명예의 전당 | 6 | independent Hall flag; closed; available is an internal default, not an adoption finding |

The public source does not expose a protection-status observation. `in_care` is an operational import default required by the current public policy, explicitly recorded in mapping notes; it is not evidence of current medical status. No death is inferred. Species can be explicit in either the breed row or the size/weight row: 라타 has `소형묘`, 도토리/두부 have `토끼`, despite empty species rows. The final observed species distribution is 139 dogs, 12 rabbits, 3 cats, 1 goat. Missing biological evidence maps to `unknown`, displayed as 종류 확인 중.

Birth precision remains exact/month/year/unknown; the canonical first day for partial dates is marked as estimated in the UI. Invalid/future dates are not substituted with factual dates. Missing weight, measurements, rescue-day precision, narratives and medical details remain null. Original fields, date labels, source URL and fetched timestamp remain in `source_records.raw_fields`. Detail pages link to the official original. Imported status timestamps are local operational events, not observed original adoption dates; the detail UI labels them 정보 반영일.

## Photos and provenance

The downloader accepts only HTTPS `weactkorea.org/base/img/adopt/` JPEG/PNG/WebP URLs. It validates redirects, caps each download at 20MiB, requests sequentially, verifies cached originals by SHA256, and writes atomic receipts under ignored `artifacts/collection-media/`. Common UI icons are excluded; redundant Matthew path slashes are normalized only in the prepared URL, preserving the observation.

The completed download covers 879 gallery references: 873 successful references, 857 unique original URLs, 6 source404s. Missing URLs: Anon_01, Okie_02, Boram_00/02/03, Oreum_08. Boram's collected gallery is entirely unavailable; it keeps the image fallback. No guessed photo URL or synthetic replacement is attributed to a real animal.

Media uses the existing `ingest → process → approveRights → setGallery` services. Stage storage remains the existing private stage bucket under `weact-new/`; immutable originals and four WebP variants are retained there. Rights evidence records the user's project import instruction and original URL as staging authorization, without claiming independent copyright ownership. Collected photography is never marked self-created. Reruns refuse operator rights changes, animal revision changes or gallery changes rather than restoring an old approval/order.

Every observed photo URL must have either verified import provenance or the explicit source404 receipt. Timeout,403, corrupt MIME, missing manifest entries and incomplete coverage prevent final publication. Source receipts retain gallery order/alt text, imported asset IDs, URLs, original SHA and unavailable URLs.

## News references

Three verified title-row facts are imported from boards 18,16,7, each with a newly written short introduction and original link. This is metadata/reference import, not copied article bodies. All three publication dates are unknown; the public projection suppresses the creation-time fallback for imported news.

## Scoped execution

Only `staging`, `WEACT_DATA_SCOPE=weact-new`, prefix `weactnew_`, and explicit `WEACT_COLLECTION_APPLY=1` are accepted. No local database or object-store service is started. Read-only `check` precedes `facts`, `media`, `publish`, `verify` phases in `scripts/migration/apply-collection.php`; `apply-news.php` separately imports the three references in one database transaction.

Before writes, `backup-collection.php` captures all 16 domain tables with an explicit REPEATABLE READ consistent snapshot. Redirect stdout to an ignored 0600 local backup. `make_fixture_baseline.py` derives opaque guards from that backup. Existing synthetic animals/articles remain stored, with media untouched. Only the exact fixture identities whose full row/gallery snapshots still match the backup are hidden from the public preview. Completed hiding records its new guarded snapshot for idempotent reruns. All three legacy synthetic seed entrypoints refuse execution when the live-collection option exists, including malformed/falsy values or an option read error; standalone offline self-tests remain available.

Source receipts use the same-connection repository beforeCommit callback for the initial draft and final publication. S3 operations happen outside those database transactions. An interruption between gallery linking and receipt update is refused by revision guards and requires reconciliation against retained originals and the backup; this bounded stage entrypoint does not promise crash-safe production DB/S3 rollback. The general issue22 durable intent/lease/rollback work remains open.

## Validation evidence

TDD: brand/adapter/source-reference/media-coverage tests reproduce RED before implementation. agy mapping, downloader and news parser tests pass offline. Stage public acceptance tests first fail against the synthetic preview, then must pass after publication. Browser validation covers 375/1440px, favicon HTTP 200/SVG, actual-source IDs in every tab, real photo loading, profile source links and news date handling. Exact final stage counts, rerun results and regression outcomes are recorded in the checkpoint report.

## Stage checkpoint evidence

- Facts: 155 created; rerun 0 created / 155 existing.
- Media: 873 successful per-owner gallery references; interrupted runs reused ready assets, and the final pass completed all records. No synthetic image was assigned to a real profile.
- Publication: 155 real profiles published, 155 unchanged synthetic profiles hidden. Rerun: 0 published / 0 hidden.
- News: 3 verified source-linked introductions created; rerun 0 created / 3 existing.
- Verify: 873 original hashes/asset ownership/ordered galleries/four variants verified; 6 explicit source404s; public totals 43 / 29 / 77 / 6; 155 mapped animal receipts.
- Before full regression: 310 retained animals, 1012 retained assets, 4048 variants, 6 retained contents; cache/GC temporary animals/assets/users are zero.
- Offline collection/domain/seed/a11y lifecycle bundle: 61 tests passed. Imported date-label and positive actual-profile filter checks also reproduce feature RED before GREEN.
- Mobile real photographs exposed an existing gallery image height issue. A rendered-square assertion reproduced RED (740px width/height difference) before explicit width/auto-height fixed the gallery. Screenshots are captured after decoding lazy photographs.

The local consistent-snapshot backup and downloaded originals remain ignored artifacts; no credentials, storage signatures or full private backups are committed.

First full stage regression: 230 tests in 445.768s, with one obsolete content-key allowlist failure. The public source reference is now explicitly permitted and its URL/time-only shape is checked; the focused contents/mapper rerun passes 21 tests. Further mutation-time fences identified in review are handled by the following checkpoint.

## CP28: mutation-time preservation

The checked animal revision is retained through each later mutation rather than adopting a newly read operator revision. Receipts validate canonical source URL/time/owner/type/mapping state, and updates compare the full checked receipt while holding its row lock. News reruns also validate the complete imported source projection, including excluded state and source URL changes. Synthetic articles are rechecked under a row lock before hiding; retained animal/gallery snapshots are checked before writing their new baselines.

Rights are rechecked after processing, then approved with an optional four-field expected snapshot. SQL compares status/uploader/evidence as binary strings so the database's case/accent-insensitive collation cannot treat a changed review as unchanged; null evidence uses `IS NULL`. Existing five-argument manual approval callers remain supported.

Hidden baselines and the live marker require exact option read-back before the batch is reported validated. A false `update_option` result is accepted only when the already stored value is exactly equal. The bounded importer still requires reconciliation after interruptions between gallery/link/receipt or hide/baseline steps; it does not provide production crash rollback.

New pure guard coverage: 58 assertions; rights pre-read/update-time race and legacy caller coverage reproduces RED before implementation. Guarded stage publication/news reruns remain no-op, and guarded verify again confirms 155 profiles, 873 photographs, 6 source404s and totals 43/29/77/6. Actual wpdb NULL and byte-comparison fixture results and the final full regression are recorded below after completion.

Rights SQL coverage: 216 offline assertions pass, including explicit numeric-owner/version and binary-string predicates. The actual stage metadata-only fixture passes (1.728s): SQL NULL and non-null approvals plus three injected fresh-read-to-update case/space/accent races; it verifies those pairs compare equal under utf8mb4_unicode_ci while byte CAS rejects them and preserves review. HTTP is blocked and the exact owned row is removed after the test.

Final full regression after CP28: **233 tests passed in 437.621s**, with explicit stage fixture opt-in and serialized stage mutations. Post-suite verification again passes 155 mapped profiles, 873 verified photograph references, 6 source404s and public totals 43/29/77/6. Final aggregate audit: 310 retained animals / 1012 assets / 4048 variants / 6 contents / 158 source receipts / 2 import batches, with 155 public animals and 3 mapped source-linked contents. Rights-fence/pct/cache/GC temporary assets, animals and cache users are zero. The prepared animal manifest SHA remains unchanged.
