"""WK158999-15: public image-proxy cache HTTP acceptance (TDD / RED).

Private WordPress file-proxy (NOT CDN): Media::serve checks
public/rights/association/revision/asset-version (+ optional variant digest)
then private ImageCache (~60s). X-Weact-Media-Cache = status; HIT means same
bytes from private file cache — not edge CDN.

New gallery URLs:
  /weact/v1/media/animal/{owner}/{rev}/{asset}/v{asset_version}/{sha25664}/{variant}.webp
Legacy optional no-digest URI stays compatible. Digest mismatch → 404 before cache.
Variant sha from current DB metadata; cache poison guards: content hash + scope key
+ RIFF/WEBP + hash(bytes). ETag = sha256(body).

Discover URLs from current gallery JSON / detail OG (existing test shape stays valid).
Cookie / Authorization → BYPASS. Random _wpnonce: non-HIT (403 OK); valid
login nonce → 200 BYPASS. Warm/cold stdout = minimal JSON only
(variant/status/len/sha256). Never print .env.runtime values.

Fixture: html-cache-gallery.php via importlib (no TestCase subclass).
Byte cache not yet wired to Media/bootstrap → RED until root connects + CP20 done.
No compose restart. Secrets never printed. Persistent seed untouched.
"""
from __future__ import annotations

import hashlib
import html as html_module
import importlib
import json
import os
import pathlib
import re
import unittest
import urllib.parse
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".env.runtime"
GALLERY_PHP = ROOT / "tests" / "php" / "html-cache-gallery.php"
CACHE_HEADER = "X-Weact-Media-Cache"
CACHE_VALUES = {"HIT", "MISS", "BYPASS", "FALLBACK"}
VARIANTS = ("card_320", "card_640", "detail_960", "detail_1600")
# .../v{asset_version}/{optional_sha25664}/{variant}.webp
DIGEST_IN_PATH = re.compile(
    r"/v(?P<ver>\d+)/(?:(?P<digest>[a-f0-9]{64})/)?(?P<variant>"
    + "|".join(VARIANTS)
    + r")\.webp(?:\?|$)",
    re.I,
)

_gallery = importlib.import_module("tests.test_html_cache_gallery")
_html = importlib.import_module("tests.test_html_cache_http")


def image_cache_log_line(variant: str, status: str, body: bytes) -> dict:
    """Minimal warm/cold evidence. No URLs / cookies / nonces / secrets."""
    return {
        "variant": variant,
        "status": status.upper(),
        "len": len(body),
        "sha256": hashlib.sha256(body).hexdigest(),
    }


def image_cache_assert_webp(test: unittest.TestCase, body: bytes, label: str):
    test.assertGreaterEqual(len(body), 12, label + " too short for WebP")
    test.assertEqual(body[:4], b"RIFF", label + " missing RIFF")
    test.assertEqual(body[8:12], b"WEBP", label + " missing WEBP")


def image_cache_local_path(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if host not in ("localhost", "127.0.0.1"):
        raise AssertionError("non-localhost image URL host blocked")
    path = parsed.path or "/"
    if parsed.query:
        path = path + "?" + parsed.query
    # prefer rest_route form when pretty permalink path is /wp-json/...
    if path.startswith("/wp-json/"):
        route = path[len("/wp-json") :]
        return "/?rest_route=" + urllib.parse.quote(route, safe="/")
    return path


def image_cache_path_digest(path: str) -> str | None:
    match = DIGEST_IN_PATH.search(path)
    if not match:
        return None
    return match.group("digest")


def image_cache_corrupt_digest_path(path: str) -> str | None:
    """Flip one hex nibble in digest segment → mismatch URL (404 before cache)."""
    digest = image_cache_path_digest(path)
    if not digest:
        return None
    flip = "0" if digest[0].lower() != "0" else "1"
    bad = flip + digest[1:]
    if bad == digest:
        bad = ("f" if digest[0].lower() != "f" else "e") + digest[1:]
    return path.replace("/" + digest + "/", "/" + bad + "/", 1)


def image_cache_to_preview_path(public_path: str) -> str:
    """Manage preview has no digest segment — strip sha25664 from public media URL."""
    preview = public_path.replace("/media/animal/", "/manage/preview-media/")
    if "rest_route=" in preview:
        preview = preview.replace(
            "/weact/v1/media/animal/",
            "/weact/v1/manage/preview-media/",
        )
    preview = re.sub(
        r"(/v\d+)/([a-f0-9]{64})/(" + "|".join(VARIANTS) + r")\.webp",
        r"\1/\3.webp",
        preview,
        flags=re.I,
    )
    return preview


class ImageCacheHttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = _html.html_cache_nginx_port()
        try:
            cls.webport = _html.html_cache_parse_runtime("WEBPORT")["WEBPORT"]
        except unittest.SkipTest:
            cls.webport = str(cls.port)

    def setUp(self):
        if os.getenv("WEACT_STAGE_TEST_ALLOW") != "1" or not RUNTIME.exists():
            self.skipTest(
                "Stage image cache requires WEACT_STAGE_TEST_ALLOW=1 and .env.runtime"
            )
        self.run_id = str(uuid.uuid4())
        self._fixture_ready = False

    def tearDown(self):
        if self._fixture_ready:
            self.image_cache_gallery_php("cleanup")

    def image_cache_html_helper(self):
        """Borrow HTTP/login helpers without subclassing (no test duplicate).

        TestCase ctor requires an existing method name on HtmlCacheHttpTests;
        we never invoke runner.run() — only reuse helpers.
        """
        helper = _html.HtmlCacheHttpTests("html_cache_http")
        helper.port = self.port
        helper.webport = self.webport
        return helper

    def image_cache_gallery_php(self, mode: str) -> str:
        runner = _gallery.HtmlCacheGalleryTests("run_php")
        runner.run_id = self.run_id
        out = runner.run_php(mode)
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")
        return out

    def image_cache_http(
        self, path: str, headers: dict | None = None
    ) -> tuple[int, dict[str, str], bytes]:
        return self.image_cache_html_helper().html_cache_http(path, headers=headers)

    def image_cache_provision(self) -> dict[str, str]:
        out = self.image_cache_gallery_php("setup")
        markers = dict(re.findall(r"WEACT_TEST_(\w+)=([0-9a-f-]{36})", out, re.I))
        self.assertIn("ANIMAL", markers)
        self.assertIn("ASSET", markers)
        self._fixture_ready = True
        return markers

    def image_cache_public_urls(self, animal: str) -> dict[str, str]:
        """Discover public derivative paths from current gallery JSON + OG.

        New shape may include /v{ver}/{sha25664}/{variant}.webp; legacy
        optional no-digest remains valid — discovery does not invent URLs.
        """
        st, _, html = self.image_cache_http("/?animal=" + animal)
        self.assertEqual(st, 200, "detail for OG discovery")
        text = html.decode("utf-8", "replace")
        urls: dict[str, str] = {}
        og = re.search(r'property="og:image"\s+content="([^"]+)"', text)
        if not og:
            og = re.search(r"property='og:image'\s+content='([^']+)'", text)
        self.assertTrue(og, "detail missing og:image")
        og_url = html_module.unescape(og.group(1))
        urls["og"] = image_cache_local_path(og_url)

        st2, _, body2 = self.image_cache_http(
            "/?rest_route=/weact/v1/animals/" + animal
        )
        if st2 != 200:
            st2, _, body2 = self.image_cache_http(
                "/?rest_route=/weact/v1/animals&q=" + animal
            )
        self.assertEqual(st2, 200, "REST animal for gallery URLs")
        payload = json.loads(body2.decode("utf-8"))
        item = payload if isinstance(payload, dict) and "gallery" in payload else None
        if item is None and isinstance(payload, dict):
            items = payload.get("items") or []
            for candidate in items:
                if candidate.get("public_id") == animal:
                    item = candidate
                    break
        self.assertIsInstance(item, dict, "REST animal payload")
        gallery = item.get("gallery") or []
        self.assertTrue(gallery, "REST gallery empty")
        first = gallery[0]
        for key in ("url", "detail_url", "card_url"):
            if isinstance(first.get(key), str) and first[key]:
                urls[key] = image_cache_local_path(first[key])
        srcset = first.get("detail_srcset") or first.get("srcset") or ""
        for part in str(srcset).split(","):
            token = part.strip().split(" ")[0]
            if not token:
                continue
            path = image_cache_local_path(token)
            for variant in VARIANTS:
                if path.rstrip("/").endswith(variant + ".webp") or (
                    "/" + variant + ".webp" in path
                ):
                    urls[variant] = path
        self.assertTrue(
            any(v in urls for v in VARIANTS) or "og" in urls,
            "no public derivative path discovered",
        )
        # when gallery emits digest segment, keep it (DB metadata sha) for mismatch test
        for key, path in list(urls.items()):
            digest = image_cache_path_digest(path)
            if digest:
                self.assertRegex(digest, r"^[a-f0-9]{64}$")
                urls["digest:" + key] = digest
        return urls

    def image_cache_assert_media_header(
        self, headers: dict[str, str], expected: str, label: str
    ):
        value = headers.get(CACHE_HEADER.lower())
        self.assertIsNotNone(value, label + " missing " + CACHE_HEADER)
        self.assertEqual(value.upper(), expected.upper(), label + " cache status")
        self.assertIn(value.upper(), CACHE_VALUES)

    def image_cache_assert_no_store(self, headers: dict[str, str], label: str):
        cc = headers.get("cache-control", "").lower()
        self.assertIn("no-store", cc, label + " missing Cache-Control no-store")

    def image_cache_assert_etag(self, headers: dict[str, str], body: bytes, label: str):
        etag = headers.get("etag")
        self.assertIsNotNone(etag, label + " missing ETag")
        digest = hashlib.sha256(body).hexdigest()
        normalized = etag.strip().strip('"').lower()
        self.assertEqual(normalized, digest, label + " ETag != sha256(body)")

    # -- static -------------------------------------------------------------

    def test_gallery_helper_exists_for_reuse(self):
        self.assertTrue(GALLERY_PHP.is_file())
        text = GALLERY_PHP.read_text(encoding="utf-8")
        for mode in ("setup", "adopt", "revoke", "cleanup"):
            self.assertIn(mode, text)
        # hide not in helper — root must add if publication-hide coverage required
        self.assertNotRegex(text, r"\$mode\s*===\s*'hide'")

    # -- warm / cold --------------------------------------------------------

    def test_public_webp_miss_then_hit_same_bytes(self):
        markers = self.image_cache_provision()
        urls = self.image_cache_public_urls(markers["ANIMAL"])
        path = urls.get("detail_960") or urls.get("detail_url") or urls["og"]
        variant = "detail_960"
        for name in VARIANTS:
            if name in path:
                variant = name
                break

        st1, h1, b1 = self.image_cache_http(path)
        self.assertEqual(st1, 200)
        self.image_cache_assert_no_store(h1, "miss")
        self.image_cache_assert_media_header(h1, "MISS", "miss")
        image_cache_assert_webp(self, b1, "miss")
        self.image_cache_assert_etag(h1, b1, "miss")
        miss_log = image_cache_log_line(variant, "MISS", b1)
        print(json.dumps(miss_log, separators=(",", ":")), flush=True)

        st2, h2, b2 = self.image_cache_http(path)
        self.assertEqual(st2, 200)
        self.image_cache_assert_no_store(h2, "hit")
        self.image_cache_assert_media_header(h2, "HIT", "hit")
        image_cache_assert_webp(self, b2, "hit")
        self.image_cache_assert_etag(h2, b2, "hit")
        hit_log = image_cache_log_line(variant, "HIT", b2)
        print(json.dumps(hit_log, separators=(",", ":")), flush=True)

        self.assertEqual(b1, b2, "warm/cold body bytes diverge")
        self.assertEqual(miss_log["len"], hit_log["len"])
        self.assertEqual(miss_log["sha256"], hit_log["sha256"])
        self.assertEqual(h1.get("etag"), h2.get("etag"))

    def test_cookie_authorization_nonce_bypass(self):
        markers = self.image_cache_provision()
        urls = self.image_cache_public_urls(markers["ANIMAL"])
        path = urls.get("card_640") or urls.get("url") or urls["og"]
        # warm
        st0, h0, _ = self.image_cache_http(path)
        self.assertEqual(st0, 200)
        self.image_cache_assert_media_header(h0, "MISS", "warm")

        st, h, _ = self.image_cache_http(
            path, headers={"Cookie": "weact_media_probe=1"}
        )
        self.assertEqual(st, 200)
        self.image_cache_assert_no_store(h, "cookie")
        self.image_cache_assert_media_header(h, "BYPASS", "cookie")

        st2, h2, _ = self.image_cache_http(
            path, headers={"Authorization": "Bearer media-cache-probe"}
        )
        self.assertEqual(st2, 200)
        self.image_cache_assert_media_header(h2, "BYPASS", "authorization")

        # random _wpnonce may hit WP auth filter 403 before Media cache — never
        # require 200 BYPASS. Accept reject (non-HIT + no-store) or BYPASS.
        nonce_path = path + ("&" if "?" in path else "?") + "_wpnonce=media-probe"
        st3, h3, _ = self.image_cache_http(nonce_path)
        self.assertNotEqual(st3, 500, "random nonce must not 500")
        cache3 = h3.get(CACHE_HEADER.lower())
        if cache3 is not None:
            self.assertNotEqual(cache3.upper(), "HIT", "random nonce HIT forbidden")
        if "cache-control" in h3:
            self.image_cache_assert_no_store(h3, "random _wpnonce")
        if st3 == 200:
            self.image_cache_assert_media_header(h3, "BYPASS", "random nonce 200")

        # valid rest nonce + session → public media still BYPASS (logged-in)
        cookie, nonce = self.image_cache_html_helper().html_cache_wp_login()
        st_n, h_n, _ = self.image_cache_http(
            path,
            headers={"Cookie": cookie, "X-WP-Nonce": nonce},
        )
        self.assertEqual(st_n, 200, "valid nonce session media GET")
        self.image_cache_assert_no_store(h_n, "valid nonce")
        self.image_cache_assert_media_header(h_n, "BYPASS", "valid nonce")

        st4, h4, _ = self.image_cache_http(path)
        self.assertEqual(st4, 200)
        self.image_cache_assert_media_header(h4, "HIT", "anon after bypass")

    # -- digest / invalidation ----------------------------------------------

    def test_digest_mismatch_404_before_cache(self):
        """Wrong sha25664 segment → 404 before ImageCache (no HIT poison)."""
        markers = self.image_cache_provision()
        urls = self.image_cache_public_urls(markers["ANIMAL"])
        path = (
            urls.get("detail_960")
            or urls.get("detail_url")
            or urls.get("card_640")
            or urls.get("url")
            or urls["og"]
        )
        bad = image_cache_corrupt_digest_path(path)
        if bad is None:
            # legacy no-digest URI still compatible — inject fake digest segment
            match = re.search(
                r"(/v\d+/)(" + "|".join(VARIANTS) + r")(\.webp)", path, re.I
            )
            self.assertTrue(match, "cannot locate version/variant for digest inject")
            fake = "a" * 64
            bad = path[: match.start(2)] + fake + "/" + path[match.start(2) :]
        st_ok, h_ok, _ = self.image_cache_http(path)
        self.assertEqual(st_ok, 200)
        self.image_cache_assert_media_header(h_ok, "MISS", "good url warm")

        st, h, body = self.image_cache_http(bad)
        self.assertEqual(st, 404, "digest mismatch must 404 before cache")
        self.image_cache_assert_no_store(h, "digest mismatch")
        cache = h.get(CACHE_HEADER.lower())
        if cache is not None:
            self.assertNotEqual(cache.upper(), "HIT")
            self.assertIn(cache.upper(), {"BYPASS", "FALLBACK", "MISS"})
        self.assertNotEqual(body[:4], b"RIFF", "mismatch must not return WebP body")

        st2, h2, _ = self.image_cache_http(path)
        self.assertEqual(st2, 200)
        self.image_cache_assert_media_header(h2, "HIT", "good url after mismatch")

    def test_revoke_rights_makes_public_url_404(self):
        markers = self.image_cache_provision()
        urls = self.image_cache_public_urls(markers["ANIMAL"])
        path = urls.get("og") or urls.get("detail_url") or next(
            urls[v] for v in VARIANTS if v in urls
        )
        self.assertEqual(self.image_cache_http(path)[0], 200)
        self.image_cache_gallery_php("revoke")
        st, h, _ = self.image_cache_http(path)
        self.assertEqual(st, 404)
        self.image_cache_assert_no_store(h, "revoked")
        cache = h.get(CACHE_HEADER.lower())
        if cache is not None:
            self.assertIn(cache.upper(), {"BYPASS", "FALLBACK"})

    def test_adopt_revision_stale_url_404(self):
        """adopt bumps animal revision — old revision in URL must 404."""
        markers = self.image_cache_provision()
        urls = self.image_cache_public_urls(markers["ANIMAL"])
        old = urls.get("og") or urls.get("detail_url") or urls.get("url")
        self.assertIsNotNone(old)
        st0, _, body0 = self.image_cache_http(old)
        self.assertEqual(st0, 200)
        image_cache_assert_webp(self, body0, "pre-adopt")

        self.image_cache_gallery_php("adopt")
        st, h, _ = self.image_cache_http(old)
        self.assertEqual(st, 404, "stale revision URL must not serve")
        self.image_cache_assert_no_store(h, "stale revision")
        cache = h.get(CACHE_HEADER.lower())
        if cache is not None:
            self.assertIn(cache.upper(), {"BYPASS", "FALLBACK"})

    def test_private_preview_not_public_media_cache_hit(self):
        """Logged-in manage preview must not be public ImageCache HIT.

        Uses WP_ADMIN_* (weact_manage). Role matrix stays in permissions suite.
        """
        markers = self.image_cache_provision()
        urls = self.image_cache_public_urls(markers["ANIMAL"])
        public = urls.get("card_640") or urls.get("url") or urls["og"]
        preview = image_cache_to_preview_path(public)
        self.assertNotRegex(
            preview,
            r"/v\d+/[a-f0-9]{64}/",
            "preview path must not keep public digest segment",
        )
        cookie, nonce = self.image_cache_html_helper().html_cache_wp_login()
        st, h, body = self.image_cache_http(
            preview,
            headers={"Cookie": cookie, "X-WP-Nonce": nonce},
        )
        self.assertEqual(st, 200, "private preview GET")
        self.image_cache_assert_no_store(h, "preview")
        image_cache_assert_webp(self, body, "preview")
        cache = h.get(CACHE_HEADER.lower())
        if cache is not None:
            self.assertNotEqual(cache.upper(), "HIT", "preview must not HIT public cache")
            self.assertIn(cache.upper(), {"BYPASS", "FALLBACK", "MISS"})

    # -- browser srcset (read-only) -----------------------------------------

    @staticmethod
    def image_cache_local_only(route) -> None:
        host = urllib.parse.urlparse(route.request.url).hostname
        if host in ("127.0.0.1", "localhost"):
            route.continue_()
        else:
            route.abort()

    @staticmethod
    def image_cache_parse_srcset(srcset: str) -> list[tuple[str, int | None]]:
        """Return [(url, width_descriptor_or_None), ...] — no logging of urls."""
        out: list[tuple[str, int | None]] = []
        for part in (srcset or "").split(","):
            tokens = part.strip().split()
            if not tokens:
                continue
            url = tokens[0]
            width: int | None = None
            for tok in tokens[1:]:
                if tok.endswith("w") and tok[:-1].isdigit():
                    width = int(tok[:-1])
            out.append((url, width))
        return out

    @staticmethod
    def image_cache_variant_from_url(url: str) -> str | None:
        match = DIGEST_IN_PATH.search(urllib.parse.urlparse(url).path)
        if match:
            return match.group("variant")
        for variant in VARIANTS:
            if url.rstrip("/").endswith(variant + ".webp") or (
                "/" + variant + ".webp" in url
            ):
                return variant
        return None

    def test_browser_srcset_current_src_at_375_and_1440(self):
        """Read-only: local-only traffic; digest+whitelist; srcset candidate match.

        Fixture source is 32×32 PNG (`fixtures/images/synthetic-001.png`);
        physical WebP encode stays 32×32. Printed naturalWidth is browser
        density-corrected CSS width — not encoded pixel dims. Decode smoke only;
        real 320/640/960/1600 widths live in root 1800×1200 stage suite.
        """
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            self.skipTest("playwright unavailable")

        markers = self.image_cache_provision()
        detail = "http://127.0.0.1:" + str(self.port) + "/?animal=" + markers["ANIMAL"]

        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome", headless=True)
            try:
                for viewport_w in (375, 1440):
                    ctx = browser.new_context(
                        viewport={"width": viewport_w, "height": 900},
                    )
                    ctx.route("**/*", self.image_cache_local_only)
                    page = ctx.new_page()
                    page.goto(detail, wait_until="networkidle", timeout=60000)
                    page.wait_for_function(
                        "() => { const img=document.querySelector('.detail-image img');"
                        " return img && img.complete && img.naturalWidth > 0; }",
                        timeout=30000,
                    )
                    info = page.eval_on_selector(
                        ".detail-image img",
                        "img => ({currentSrc: img.currentSrc, naturalWidth: img.naturalWidth,"
                        " srcset: img.srcset || ''})",
                    )
                    ctx.close()
                    self.assertIsInstance(info, dict)
                    current = info.get("currentSrc") or ""
                    srcset = info.get("srcset") or ""
                    natural = int(info.get("naturalWidth") or 0)
                    # decode smoke only — 32×32 source cannot prove large resize
                    self.assertGreater(natural, 0, "vp=" + str(viewport_w) + " not decoded")

                    parsed = urllib.parse.urlparse(current)
                    self.assertIn(parsed.hostname, ("localhost", "127.0.0.1"))
                    digest = image_cache_path_digest(parsed.path)
                    self.assertIsNotNone(digest, "vp=" + str(viewport_w) + " missing digest64")
                    self.assertRegex(digest or "", r"^[a-f0-9]{64}$")

                    variant = self.image_cache_variant_from_url(current)
                    self.assertIn(
                        variant,
                        VARIANTS,
                        "vp=" + str(viewport_w) + " variant not whitelisted",
                    )

                    candidates = self.image_cache_parse_srcset(srcset)
                    self.assertTrue(candidates, "vp=" + str(viewport_w) + " empty srcset")
                    matched_width: int | None = None
                    current_path = parsed.path
                    for cand_url, cand_w in candidates:
                        cand_path = urllib.parse.urlparse(cand_url).path
                        if cand_url == current or cand_path == current_path:
                            matched_width = cand_w
                            break
                        # rest_route vs pretty path: compare media/animal…webp tail
                        if "media/animal/" in cand_url and "media/animal/" in current:
                            if cand_url.split("media/animal/", 1)[-1] == current.split(
                                "media/animal/", 1
                            )[-1]:
                                matched_width = cand_w
                                break
                    self.assertIsNotNone(
                        matched_width,
                        "vp="
                        + str(viewport_w)
                        + " currentSrc not a declared srcset candidate",
                    )
                    self.assertIsInstance(matched_width, int)
                    self.assertGreater(matched_width, 0)

                    # sanitized measurement only — no URLs
                    print(
                        json.dumps(
                            {
                                "viewport": viewport_w,
                                "variant": variant,
                                "srcset_w": matched_width,
                                "naturalWidth": natural,
                            },
                            separators=(",", ":"),
                        ),
                        flush=True,
                    )
            finally:
                browser.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
