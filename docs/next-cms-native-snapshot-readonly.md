# CP228: snapshot reads on a readonly filesystem

MVP #61: shared `NativeSearchFileSnapshotStore.load()` opens a provisioned private
lock with `rb`, retaining shared nonblocking flock and all ownership/inode checks.
Missing locks fail without creating a file. Exclusive save behavior is unchanged.
This allows a query process to mount its existing private snapshot directory
readonly. A missing snapshot still refuses; no empty generation is fabricated.

## Actual TDD

`tests/test_native_search_file_snapshot_readonly.py` uses the pinned PHP Docker
image with no network, readonly root, all capabilities dropped and no new
privileges. A disposable private directory under ignored artifacts is initialized
through actual `save`, remounted `ro`, and loaded through the product method.
Original bytes remain exact. Removing the lock and reading on a writable test
mount additionally proves no lock creation. Fixtures are empty synthetic corpora,
not customer indexes, and are cleaned by the temporary-directory context.

Initial harness runs could not provision because the Docker VM did not share the
system temporary path, then because its shared bind files appeared UID 0 rather
than the host UID. Those setup failures are preserved separately. The actual
product RED after matching the bind's UID failed on `load` from the readonly
mount (`artifacts/next-cms-cp228-readonly-store-red-mount.log`).

No runtime route, stage index, filesystem permission boundary, writer authority,
external mount or customer data is changed by this checkpoint.
