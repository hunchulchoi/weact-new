# CP163: Header search integration

The common Next public header includes the CP158 PublicSiteSearch widget independently of mobile menu visibility. Desktop search uses a wrapping 360px row; at 500px and below it fills the header width. Search Escape keeps input focus and does not also close unrelated mobile navigation. Original logo, five Korean menus and fixed root links are retained.

The stage overlay routes `/public/search/` to Next, exposing CP159 suggestions BFF. CP154 uses the existing native Relevanssi/Nori endpoint and preserves its ranking and mark segments. This is not proof that independent Next index backfill has been completed. Full native search form and result links currently retain the original root search until the separate Next results pilot is integrated.

Actual response limits, whole five second deadlines, latest generation, 250ms debounce, Korean composition events and in-flight spinner are covered by source/BFF/widget tests. OS-level IME and real browser requests require separate qualification; simulated DOM composition does not prove OS input behavior.
