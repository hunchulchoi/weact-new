# CP359 — photo ALT editor connection

BlogEditor now mounts `SelectedPhotoAlt` for the selected body or gallery photo. ALT typing stays local until **대체 텍스트 적용**; **대체 텍스트 편집 취소** restores the current photo's original ALT. The hint states that application is required before the value becomes part of the body. The existing caption, photo order, replacement, and deletion controls remain in place.

The connection supplies the current resource/id/version, source scope, editable permissions, current metadata owner, busy and composition state. The component validates the exact live photo selection. Applying changes only ALT, preserves media identity and caption, and has a separate Undo step.

Two actual BlogEditor tests first failed because the explicit controls were absent. After connection they verify local typing/cancel, applied ALT in the existing HTML save payload with the same attachment/UUID/caption, and permission revocation. The existing photo save regression now applies ALT before saving; invalid ALT remains editable locally but is rejected on apply, and the actual body retains its original value. Related photo tests: 37 PASS in three suites.

No native adapter, storage object, upload API, current account, Stage gate, or customer content changes were made in this checkpoint. Browser simulations do not establish real OS IME or actual signed Stage write acceptance.
