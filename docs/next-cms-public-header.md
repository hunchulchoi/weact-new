# CP138: public pilot header

MVP issue: WK158999-60. Public pilot pages share the original 149 × 81 WEACT
logo and the existing five Korean navigation labels and local destinations from
the native theme. The active activity menu, semantic navigation and original
green `#146d63` are preserved. The public segment layout adds only the header;
the root skip link, each page's main region and metadata remain in place.

Server rendering leaves navigation usable without JavaScript. After hydration,
the menu becomes a disclosure at 500 px and below. Escape, explicit closure,
arrow-down entry and viewport changes preserve keyboard focus. Native Tab
navigation is retained. No fabricated autocomplete or extra source request is
introduced.

Evidence: 13 new tests and 150 related tests passed; a genuine viewport-focus
failure preceded its fix. Type checking passed. Actual viewport acceptance is
performed after deployment. Root public URLs and the main-site cutover are not
changed by this pilot layout.
