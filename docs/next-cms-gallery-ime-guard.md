# CMS gallery IME key guard

`cmsGallery` has a custom Backspace/Delete shortcut for removing a selected
photo. The shortcut now yields while ProseMirror reports active composition,
the keyboard event reports `isComposing`, or the legacy IME key code is 229.
This leaves the key event to the editor/browser composition path instead of
removing a gallery photo from the document.

`apps/cms/tests/cms-gallery.test.ts` covers both keys with each composition
signal and verifies the gallery document remains unchanged by the gallery
shortcut. The regression was reproduced before the guard: a selected photo was
removed by the custom handler during the simulated composing state. Focused
gallery/table suites pass (14 tests), and the CMS TypeScript check passes.

These are synthetic ProseMirror/jsdom checks. They do not establish real OS IME
acceptance, especially for iOS keyboards that may not emit composition events
or legacy key code 229. The Windows, macOS, Android, and iOS hardware/browser
matrix and video evidence required by MVP #58 remain outstanding; do not treat
this code checkpoint as completion of that issue.
