# CP222: private native search snapshot file storage

`NativeSearchFileSnapshotStore` persists and reloads the exact CP207 memory
snapshot through one private local file. It is an unregistered storage module:
there is no runtime route, WordPress bootstrap, OpenSearch/index alias, active
search gate, event delivery, database/DDL or customer/S3 write. The qualification
writes synthetic records only into disposable local temporary directories.

## API and ownership boundary

```php
$store = new Weact\NativeSearchFileSnapshotStore($trustedAbsoluteDirectory);
$snapshot = $store->load();
$snapshot = $store->save($validatedSnapshot, $expectedPreviousGeneration);
```

The directory must already exist, be owned by the process effective UID and
have exactly mode `0700`. It must have an absolute canonical `realpath`, with
no symlink components. Its device/inode are recorded and checked again during
operations. Neither method accepts a path or basename. The only names are
`native-search-snapshot.json`, `.native-search-snapshot.lock` and randomly named
exclusive `.native-search-snapshot-<hex>.tmp` files in that same directory.

Snapshot and lock files must be regular, effective-UID owned, single-link files
with exactly mode `0600`. Symlinks, hard links, directories, FIFOs, foreign
owners, unsafe/special permissions and directory identity changes fail closed.
The PHP runtime must provide `posix_geteuid`; ownership is not inferred from the
source file's owner or process environment. The class never creates a directory
or changes a foreign object's ownership/permissions.

This directory and its ancestor namespace are **trusted configuration**, not a
path supplied by an external request. PHP lacks portable `openat`/`renameat`
directory handles and `O_NOFOLLOW` descriptor opening here. Repeated `lstat`,
descriptor/path inode comparisons and private permissions do not eliminate a
TOCTOU attack by a malicious process with the same UID or authority to replace
an ancestor namespace. Those actors are excluded from this module's threat
boundary. A trusted local filesystem and cooperating writers are required;
there is no claim to secure arbitrary attacker-controlled or network-mounted
directories, resist privileged actors, or hard-preempt blocked OS I/O.

## Exact validation and file limits

Files contain canonical UTF-8 JSON, without whitespace framing or a trailing
newline. The exact snapshot fields are `generation`, `recordCount`, `totalBytes`
and `records`, in CP207 order. Loading reconstructs a new
`NativeSearchIndexSnapshot` from all records, verifies complete strict equality
with the decoded snapshot, and requires its canonical serialization to match
the original file bytes. This also rejects duplicate keys at every depth,
escaped key aliases, alternate object/array forms, float/scientific integer
spellings, malformed UTF-8, unknown fields, invalid record/digest/metadata,
truncation and appended data. No ambiguous JSON is silently normalized.

The full file cap is **16 MiB + 16 KiB**, allowing snapshot fields and list
commas around CP207's at most 1000 records/16 MiB of encoded record bytes. The
record cap is not enlarged. Reads reject oversized `stat` sizes before reading,
read fixed chunks with an actual byte limit, and compare file descriptor and
path identities/size/timestamps around the read. Count/byte metadata, source
and record digests, canonical ordering and the generation hash are all
reconstructed, not trusted from disk. Returned snapshots are detached CP207
values; modifying inputs or returned arrays cannot alter stored bytes.

A missing, deleted, corrupt or invalid file makes `load()` fail. It never
pretends such a file is a valid empty generation. A deliberately empty corpus
is a real validated snapshot that can be saved and loaded explicitly.

## Compare-and-save and terminal commit

`expectedPreviousGeneration` is either `null` (the snapshot file must not exist)
or an exact lowercase 64-hex SHA256 of a validated existing file generation.
Mismatch fails without overwriting. Even an identical desired snapshot cannot
bypass a stale expected generation. An identical retry with the current
generation is valid and yields the same logical generation.

Readers use shared and writers exclusive nonblocking `flock` on the permanent
private lock file. CP228 requires an existing private lock for reads and opens
it with `rb`; reads never create a lock or acquire a writable file handle. Only
exclusive saves provision a missing lock. Actual readonly Docker bind mounting
is covered in [CP228](next-cms-native-snapshot-readonly.md). Contention returns a fixed failure immediately; the class
does not wait indefinitely. Cooperating store instances use the same fixed
lock, verify the expected generation while locked, and retain that lock through
replacement. This is filesystem serialization/CAS, not database or distributed
CAS; noncooperating writers and removing/replacing the lock are excluded by the
trusted-directory boundary.

Saving validates the candidate before any replacement, exclusively creates a
new private temporary file, handles positive short writes, flushes it and calls
`fsync` when the PHP runtime supports it. Temporary inode, final length and
permissions are checked, the prior file identity is checked again, and `rename`
in the same directory is the terminal commit. Before rename, validation/CAS,
write, permission, flush, fsync or rename failure preserves the previous file.
The owned temporary inode is cleaned in `finally`; unrelated files are never
deleted. If the OS cannot stat/unlink an owned temporary inode, safe cleanup
cannot be guaranteed, and no broader deletion is attempted.

There is no postcommit exception or compensation that would falsely report the
old file as preserved. On ordinary local POSIX filesystems the same-directory
rename provides atomic file visibility. This class does not fsync the directory
entry after rename, journal multiple generations, recover backups or guarantee
power-loss durability. `fsync` availability alone does not promise an OS,
filesystem, mount or hardware durability guarantee. Filesystem/runtime failure
can make completion uncertain; callers must reload and inspect the actual
generation instead of inventing a successful save.

All handled failures expose only the fixed `RuntimeException` message
`Search file snapshot unavailable`, with no chained filesystem/JSON exception,
path, source data or secret. No raw document or operation log is emitted.

## Publication authority remains separate

A saved snapshot is a previously read corpus, not a current public grant.
CP202 current candidate projection is still mandatory before serving it.
Loading valid files does not revalidate native publication, protect later
withdrawals or enable a runtime index. Stable content UUID and page IDs, original
source identity and unknown publication dates remain unchanged; no native CAS,
fake page UUID or new permission is added.

## Offline qualification

The pinned PHP 8.2 harness runs with `--network none`, a read-only repository
bind and the unchanged default 128 MiB heap. It creates/cleans its own synthetic
temporary directory only. Genuine missing-module RED and temporary permission
failure cleanup RED are retained separately.

Tests exercise round trips and empty snapshots, whole-record integrity,
missing/corrupt/deleted files, duplicate and escaped JSON keys, foreign owners,
symlink/hardlink/FIFO/permission refusal, real lock contention, two-instance
generation conflicts, partial writes and injected write/flush/fsync/rename
failures with previous-file conservation and temporary cleanup. A valid
1000-record near-16 MiB corpus produces a file larger than the record limit and
round-trips under the unchanged heap. Page IDs and multiline text/null dates
also round-trip. No real remote data, active index, storage service or customer
file is used.
