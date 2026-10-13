# Korean inline formatting controls

## Requirement and user flow

Plane MVP #43 (`6b110640-2366-4345-bd64-0be1805edc83`) requires basic
formatting through a fixed Korean toolbar and editing existing content without
code or raw HTML. The existing editor schema and native basic-body validator
already support underline (`u`) and strike (`s`). Previously their controls
were absent, so an operator could not select an existing marked phrase and
remove that formatting through the toolbar.

The fixed toolbar now provides **밑줄** and **취소선**, next to **굵게** and
**기울임**. Each button toggles only its own mark on the current selection,
preserving other marks and approved links. A collapsed cursor applies the mark
to subsequent typing. `aria-pressed` follows current engine selection and marks
through the installed Tiptap `useEditorState` selector, rather than a stale
React render. No body replacement or editor recreation occurs on selection.

## Existing boundaries

The controls use the existing formatting guard, including current editor,
resource/post/source/version/scope/epoch, view/edit/compatibility, pending
operations, composition and inert state. Read-only content has no editable
toolbar. Ordinary save-only content can edit these already-supported body
marks, and its status and media restrictions remain unchanged.

There is no extension/schema/native/API/gate change, new HTML permission,
upload, metadata lookup, automatic save or publication. Existing compact
toolbar CSS keeps horizontal overflow inside the toolbar on mobile; no form
or additional sticky row is introduced. The current undo/redo engine and
normal save payload are reused.

## Offline evidence

The actual Tiptap component regression initially failed because the Korean
controls were absent. It verifies application/removal, imported combined
marks and links, selected-state updates, cursor typing, engine undo/redo,
ordinary save-only serialization, pending save, inert/composition controls,
captured callbacks after owner/version/scope/permission transitions and
read-only omission. Existing editor regressions are run separately.

The tests use disposable local component data. Synthetic composition events
do not establish OS Korean IME acceptance, and component save callbacks do not
establish native write authorization or actual Stage/customer persistence.
