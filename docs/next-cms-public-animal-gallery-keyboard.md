# Public animal gallery keyboard selection (CP236)

## Product behavior

The existing public photo selection group now uses one roving Tab stop. Its
selected numbered button has `tabIndex=0` and `aria-pressed=true`; other numbered
buttons have `tabIndex=-1`. Native buttons and the existing `사진 선택` group
remain buttons/group, without introducing an unsupported tab-panel interface.

- Right/Down selects the next photo in the supplied native receipt order.
- Left/Up selects the preceding photo; directional keys wrap at the ends.
- Home/End selects the first/last photo.
- Handled navigation moves focus to the selected numbered button, updates the
  image ALT/current position and existing polite position announcement.
- Enter/Space/click retains ordinary button selection. Previous/next controls
  retain their existing disabled end boundaries; they do not wrap.
- Tab remains browser navigation and is never trapped. Modified shortcuts and
  unrelated keys are not intercepted.

Selection remains local UI state. No source fetch, sorting, new photo URL,
automatic retry or publication/rights decision is introduced. Image requests
retain the existing current `publicId`, opaque `galleryVersion` and position
proof and the existing viewport scheduler/decoder.

## Lifecycle and accessibility fences

Composition anywhere in the gallery blocks selection until composition ends.
The keyboard handler additionally checks native `isComposing`, legacy key code
229, connected/current button identity, mounted lifecycle and unavailable
controls/ancestors (`disabled`, disabled fieldset, `inert`, `aria-disabled`).
Forced synthetic clicks obey the same composition/unavailable gate.

Metadata owner, gallery proof, ALT or order replacement retains the existing
keyed remount, resetting selection to the first new receipt photo and discarding
old controls/state. Invalid or empty metadata renders no gallery. It does not
move focus from an unrelated place on replacement. StrictMode cleanup/setup
resets mounted/composition refs without disabling the live remount.

A browser image error does not reveal whether a photo was withdrawn, absent or
had a proof conflict. The existing failure recovery link reloads the fixed
current animal detail. There is no attempt to reuse an old ALT/order proof for
an automatically retried image. Real current authorization remains at the
unchanged source/native endpoints, not this keyboard module.

The existing official green styles, 44px buttons, wrapping choices, portrait
image handling and <=500px layout remain unchanged. Tests simulate DOM keyboard
and composition events; real operating-system IME, screen-reader behavior and
375px/1440px browser geometry were not requalified in this checkpoint.

## Evidence and owned scope

Owned files only:

1. `apps/cms/src/components/PublicAnimalGallery.tsx`
2. `apps/cms/tests/public-animal-gallery-keyboard.test.tsx`
3. This document.

Actual baseline: 9 failed/4 passed in
`artifacts/next-cms-cp236-gallery-keyboard-red.log`. A later narrow regression
found composition on the previous/next controls escaped a group-only fence;
1 failed/13 passed is retained separately in
`artifacts/next-cms-cp236-gallery-composition-red.log`. Moving composition capture
to the gallery section resolves that real local-selection gap.

Final 14 new tests and six related suites (160 tests total) pass under pinned
Node 24.21.0; full TypeScript check exits 0. Results:
`artifacts/next-cms-cp236-gallery-keyboard-green.log`,
`artifacts/next-cms-cp236-gallery-keyboard-typescript.log`.
No server/schema/source/cache/URL helper, runtime gate, customer data, Git,
Plane, deployment or native search file is changed.
