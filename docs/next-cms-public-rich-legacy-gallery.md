# CP179: known imported gallery boundary compatibility

Read-only stage samples selected each board's newest and oldest native published
post, using `post_date_gmt` then native ID (not a claim about the original source
site's historical chronology). Ten bounded samples covered rescue, animal
updates, press, notice and report. Before this change, two converted successfully.
Eight shared one exact imported gallery prefix with a missing outer closing
figure and missing gallery end comment. Their following real paragraphs were
therefore inside the unfinished gallery. Tags, known media classes and entities
were otherwise supported. No customer body, title, UUID or URL value was logged.

The parser now interprets this known prefix in a local display copy:

```html
<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped">
```

This compatibility applies only at the beginning of the body, with one gallery
class occurrence, no gallery end comment, and an otherwise unbalanced source.
There must be 1–20 independently balanced known photo figures before the first
plain `<p>` sibling. That photo-only prefix must itself pass the unchanged strict
parser, produce no displayed nodes or links, and contain one figure per photo.
An outer closing figure and gallery end marker are inserted immediately before
the paragraph in the display copy. The entire copy must then pass the existing
strict syntax, attribute, entity, DOM and JSON checks.

An already balanced gallery is unchanged. Unknown classes or attributes,
unbalanced photo children or paragraphs, multiple/nested galleries, missing
photos, stand-alone images and oversized galleries continue to fail safely.
There is no generic DOM repair, bodyText fallback, remote file update or source
data correction. Original raw owner bytes still determine publication/version
receipts and the bridges' before/after equality fences. All photos remain omitted;
captions follow the existing media omission policy. Public photo grants are not
created by this conversion.

Pinned PHP/network-none RED→GREEN tests demonstrate the formerly missing feature,
preserved paragraph text and strict refusal cases. The same ten stage bodies
passed the exact current parser in process memory and the actual Next strict JSON
validator. Real paragraph/heading/inline-list text block values were compared in
RAM and matched for all ten; only the boolean `textLoss0` was recorded.

Safe evidence lives in `artifacts/next-cms-cp179-stage-story-parser-before.json`
and `artifacts/next-cms-cp179-stage-story-after.json`. Customer writes, remote-file
writes and storage operations were zero. This is native parser qualification,
not live HTTP acceptance or deployment of the compatibility change, and does
not establish compatibility for the entire historical corpus.
