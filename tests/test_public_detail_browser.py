"""WK158999-10/11/12: detail view, filter combinations, mobile — read-only
browser acceptance tests (Playwright + system Chrome, headless).

Public GETs only; external (non-localhost) traffic is blocked in every
context. Secrets are never printed. 'honorary' semantics are intentionally
not asserted (root is still implementing it).
"""
import json
import pathlib
import re
import subprocess
import unittest
import urllib.parse

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
RUNTIME = ROOT / ".env.runtime"
LOADING = "불러오고"


def nginx_port():
    try:
        out = subprocess.run(
            ["docker", "compose", "--env-file", str(ENV),
             "--env-file", str(RUNTIME), "-f", str(ROOT / "compose.yaml"),
             "port", "nginx", "80"],
            capture_output=True, text=True, timeout=30)
        if out.returncode == 0:
            return int(out.stdout.strip().rsplit(":", 1)[1])
    except Exception:
        pass
    raise unittest.SkipTest("compose nginx port unavailable")


class DetailBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = nginx_port()
        cls.home = "http://127.0.0.1:{}".format(cls.port)
        cls.adopt = cls.home + "/?view=adopt"
        cls._pw = sync_playwright().start()
        cls.browser = cls._pw.chromium.launch(channel="chrome", headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls._pw.stop()

    @staticmethod
    def _local_only(route):
        host = urllib.parse.urlparse(route.request.url).hostname
        if host in ("127.0.0.1", "localhost"):
            route.continue_()
        else:
            route.abort()

    def setUp(self):
        self.ctx = self.browser.new_context()
        self.ctx.route("**/*", self._local_only)
        self.page = self.ctx.new_page()
        self.api_urls = []
        self.page.on("request", lambda r: self.api_urls.append(r.url)
                     if "/weact/v1/animals" in r.url else None)

    def tearDown(self):
        self.ctx.close()

    def last_api_params(self):
        self.assertTrue(self.api_urls, "no /weact/v1/animals request seen")
        return urllib.parse.parse_qs(
            urllib.parse.urlparse(self.api_urls[-1]).query)

    def mobile_page(self):
        ctx = self.browser.new_context(
            viewport={"width": 390, "height": 844}, is_mobile=True)
        ctx.route("**/*", self._local_only)
        return ctx, ctx.new_page()

    def wait_ready(self, page):
        page.wait_for_function(
            "() => { const s = document.querySelector('#list-status');"
            " return s && !s.textContent.includes('%s'); }" % LOADING,
            timeout=20000)

    def api_list(self, params):
        resp = self.ctx.request.get(
            self.home + "/?rest_route=/weact/v1/animals&" + params)
        self.assertEqual(resp.status, 200)
        return resp.json()

    def first_detail_url(self, params=""):
        items = self.api_list(params)["items"]
        self.assertTrue(items, "no animals in list for %s" % params)
        return items, self.home + "/?animal=" + items[0]["public_id"]

    # -- detail navigation ---------------------------------------------------

    def test_card_click_opens_detail(self):
        self.page.goto(self.adopt, wait_until="domcontentloaded")
        self.wait_ready(self.page)
        name = self.page.locator("#animal-results .animal-card h3").first.inner_text()
        self.page.locator("#animal-results .animal-card").first.click()
        self.page.wait_for_selector("body[data-view=detail]", timeout=15000)
        self.assertIn("animal=", self.page.url)
        self.assertEqual(
            self.page.locator("article.detail h1").inner_text(), name)

    def test_detail_main_image_is_gateway_webp(self):
        _, url = self.first_detail_url()
        self.page.goto(url, wait_until="domcontentloaded")
        img = self.page.locator(".detail-image img")
        self.assertTrue(img.count() >= 0 and img.first.is_visible())
        src = img.first.get_attribute("src")
        self.assertIn("/weact/v1/media/", src)
        self.assertTrue(src.endswith(".webp"))
        resp = self.ctx.request.get(src)
        self.assertEqual(resp.status, 200)
        self.assertEqual(resp.headers.get("content-type"), "image/webp")

    def test_detail_gallery_images_webp_and_lazy(self):
        items = self.api_list("")["items"]
        with_gallery = [i for i in items if len(i.get("gallery", [])) > 1]
        if not with_gallery:
            self.skipTest("no multi-photo animal in current seed")
        url = self.home + "/?animal=" + with_gallery[0]["public_id"]
        self.page.goto(url, wait_until="domcontentloaded")
        imgs = self.page.locator(".gallery img")
        self.assertGreater(imgs.count(), 0)
        for i in range(imgs.count()):
            src = imgs.nth(i).get_attribute("src")
            self.assertTrue(src.endswith(".webp"))
            self.assertEqual(imgs.nth(i).get_attribute("loading"), "lazy")

    def test_detail_unknown_values_rendered(self):
        items = self.api_list("")["items"]
        unknown = [i for i in items if i.get("sex") == "unknown"
                   or i.get("weight_kg") is None]
        if not unknown:
            self.skipTest("no animal with unknown fields in current seed")
        url = self.home + "/?animal=" + unknown[0]["public_id"]
        self.page.goto(url, wait_until="domcontentloaded")
        facts = self.page.locator(".facts").inner_text()
        if unknown[0].get("sex") == "unknown":
            self.assertIn("정보 확인 중", facts)
        if unknown[0].get("weight_kg") is None:
            self.assertIn("정보 확인 중", facts)

    def test_adopted_or_closed_detail_hides_apply(self):
        items = self.api_list("tab=adopted")
        if not items["items"]:
            self.skipTest("no adopted animals in current seed")
        url = self.home + "/?animal=" + items["items"][0]["public_id"]
        self.page.goto(url, wait_until="domcontentloaded")
        self.assertEqual(self.page.locator("#apply-adoption").count(), 0,
                         "apply link visible on non-applicable animal")
        self.assertTrue(self.page.locator("#share-animal").is_visible())

    def test_share_button_accessible(self):
        _, url = self.first_detail_url()
        self.page.goto(url, wait_until="domcontentloaded")
        btn = self.page.locator("#share-animal")
        self.assertEqual(btn.evaluate("e => e.tagName"), "BUTTON")
        self.assertTrue(btn.inner_text().strip())
        status = self.page.locator("#share-status")
        self.assertEqual(status.get_attribute("role"), "status")
        btn.click()
        self.page.wait_for_function(
            "() => document.querySelector('#share-status').textContent.trim() !== ''",
            timeout=10000)

    # -- expected-RED: canonical / og / responsive media policy ---------------

    def test_detail_canonical_link(self):
        items, url = self.first_detail_url()
        self.page.goto(url, wait_until="domcontentloaded")
        canonical = self.page.locator("link[rel=canonical]")
        self.assertGreater(canonical.count(), 0,
                           "detail page missing rel=canonical")
        self.assertIn(items[0]["public_id"],
                      canonical.first.get_attribute("href"))

    def test_detail_og_url_and_image(self):
        items, url = self.first_detail_url()
        self.page.goto(url, wait_until="domcontentloaded")
        og_url = self.page.locator("meta[property='og:url']")
        self.assertGreater(og_url.count(), 0, "missing og:url")
        og_img = self.page.locator("meta[property='og:image']")
        self.assertGreater(og_img.count(), 0, "missing og:image")
        content = og_img.first.get_attribute("content")
        self.assertTrue(content.startswith("http") and content.endswith(".webp"))

    def test_detail_media_variants_srcset_and_size(self):
        """Rendered detail image must mirror the API media contract:
        src == detail_url, srcset == detail_srcset (real widths, deduped —
        a 32px source yields a single 32w entry), width/height == API dims.
        Variant-name expectations (960/1600 present) are intentionally not
        asserted; larger-source coverage is owned by root."""
        items = self.api_list("")["items"]
        with_img = [i for i in items if i.get("gallery")]
        self.assertTrue(with_img, "no animal with gallery in seed")
        pid = with_img[0]["public_id"]
        detail = self.ctx.request.get(
            self.home + "/?rest_route=/weact/v1/animals/" + pid).json()
        primary = detail["gallery"][0]
        self.page.goto(self.home + "/?animal=" + pid,
                       wait_until="domcontentloaded")
        img = self.page.locator(".detail-image img").first
        self.assertEqual(img.get_attribute("src"), primary["detail_url"])
        self.assertEqual(img.get_attribute("srcset") or "",
                         primary.get("detail_srcset") or "")
        if primary.get("detail_width"):
            self.assertEqual(int(img.get_attribute("width") or 0),
                             primary["detail_width"])
        if primary.get("detail_height"):
            self.assertEqual(int(img.get_attribute("height") or 0),
                             primary["detail_height"])
        widths = [s.strip().split()[-1]
                  for s in (img.get_attribute("srcset") or "").split(",")
                  if s.strip()]
        self.assertEqual(len(widths), len(set(widths)),
                         "duplicate width descriptors in srcset")

    # -- filters: combination, empty, error recovery ---------------------------

    def test_filter_combination_q_species_sex_age_weight(self):
        self.page.goto(self.adopt, wait_until="domcontentloaded")
        self.wait_ready(self.page)
        self.page.select_option("select[name=species]", "dog")
        self.page.select_option("select[name=sex]", "male")
        self.page.click("#animal-filters details summary")
        self.page.locator(".range-filter[data-unit=month] .range-min").fill("12")
        self.page.locator(".range-filter[data-unit=month] .range-max").fill("150")
        self.page.locator(".range-filter[data-unit=kg] .range-min").fill("5")
        self.page.locator(".range-filter[data-unit=kg] .range-max").fill("40")
        self.page.fill("input[name=q]", "푸치")
        self.page.click("#animal-filters button[type=submit]")
        self.wait_ready(self.page)
        params = urllib.parse.parse_qs(
            urllib.parse.urlparse(self.page.url).query)
        for key in ("species", "sex", "min_age", "max_age",
                    "min_weight", "max_weight", "q"):
            self.assertIn(key, params, "URL missing " + key)
        count = self.page.locator("#result-count").inner_text()
        self.assertRegex(count, r"총 \d+마리")
        self.assertEqual(self.page.locator(".animal-card h3").all_text_contents(), ["푸치"])

    def test_empty_result_and_recovery(self):
        self.page.goto(self.adopt, wait_until="domcontentloaded")
        self.wait_ready(self.page)
        self.page.fill("input[name=q]", "존재하지않는이름zzqq")
        self.page.click("#animal-filters button[type=submit]")
        self.wait_ready(self.page)
        self.assertIn("없어요", self.page.locator("#list-status").inner_text())
        self.assertEqual(self.page.locator("#animal-results .animal-card").count(), 0)
        self.page.fill("input[name=q]", "")
        self.page.click("#animal-filters button[type=submit]")
        self.wait_ready(self.page)
        self.assertGreater(
            self.page.locator("#animal-results .animal-card").count(), 0,
            "list did not recover after clearing the filter")

    def test_error_state_and_recovery(self):
        self.page.goto(self.adopt, wait_until="domcontentloaded")
        self.wait_ready(self.page)
        self.page.route("**/*weact/v1/animals**", lambda r: r.abort())
        self.page.click("[data-tab=preparing]")
        self.wait_ready(self.page)
        self.assertIn("못했어요",
                      self.page.locator("#list-status").inner_text())
        self.assertTrue(self.page.locator("#load-more").is_visible())
        self.page.unroute("**/*weact/v1/animals**")
        self.page.click("#load-more")
        self.wait_ready(self.page)
        self.assertNotIn("못했어요",
                         self.page.locator("#list-status").inner_text())

    # -- debounce / reset (root #10) --------------------------------------------

    def test_q_input_debounce_fires_single_request(self):
        self.page.goto(self.adopt, wait_until="domcontentloaded")
        self.wait_ready(self.page)
        self.api_urls.clear()
        self.page.click("input[name=q]")
        self.page.locator("input[name=q]").press_sequentially("푸치", delay=80)
        self.page.wait_for_timeout(700)
        self.wait_ready(self.page)
        self.assertEqual(len(self.api_urls), 1,
                         "debounce should coalesce typing into one request")
        api = self.last_api_params()
        self.assertEqual(api.get("q"), ["푸치"])
        self.assertEqual(urllib.parse.parse_qs(
            urllib.parse.urlparse(self.page.url).query).get("q"), ["푸치"])

    def test_submit_cancels_pending_debounce(self):
        self.page.goto(self.adopt, wait_until="domcontentloaded")
        self.wait_ready(self.page)
        self.api_urls.clear()
        self.page.click("input[name=q]")
        self.page.locator("input[name=q]").press_sequentially("합", delay=40)
        self.page.click("#animal-filters button[type=submit]")
        self.wait_ready(self.page)
        self.page.wait_for_timeout(700)
        self.assertEqual(len(self.api_urls), 1,
                         "pending debounce produced a duplicate request")

    def test_reset_clears_filters_keeps_tab(self):
        self.page.goto(self.adopt, wait_until="domcontentloaded")
        self.wait_ready(self.page)
        self.page.select_option("select[name=species]", "dog")
        self.page.fill("input[name=q]", "푸치")
        self.page.click("#animal-filters button[type=submit]")
        self.wait_ready(self.page)
        self.page.click("[data-tab=adopted]")
        self.wait_ready(self.page)
        self.api_urls.clear()
        self.page.click("#filter-reset")
        self.wait_ready(self.page)
        for key in ("q", "species", "sex", "min_age", "max_age",
                    "min_weight", "max_weight"):
            value = self.page.eval_on_selector(
                "#animal-filters [name=%s]" % key, "e => e.value")
            self.assertEqual(value, "", key + " not cleared by reset")
        params = urllib.parse.parse_qs(
            urllib.parse.urlparse(self.page.url).query)
        self.assertEqual(params.get("tab"), ["adopted"])
        for key in ("q", "species", "sex", "min_age", "max_age",
                    "min_weight", "max_weight"):
            self.assertNotIn(key, params, "reset left %s in URL" % key)
        api = self.last_api_params()
        self.assertEqual(api.get("tab"), ["adopted"])
        self.assertEqual(api.get("offset"), ["0"])
        for key in ("q", "species", "sex"):
            self.assertNotIn(key, api)

    # -- viewport matrix + keyboard -------------------------------------------

    def test_viewports_no_overflow_and_screenshots(self):
        items = self.api_list("")["items"]
        detail = (self.home + "/?animal=" + items[0]["public_id"]) if items else None
        out = ROOT / "artifacts"
        out.mkdir(exist_ok=True)
        for width in (375, 768, 1440):
            ctx = self.browser.new_context(
                viewport={"width": width, "height": 900},
                is_mobile=(width < 768))
            ctx.route("**/*", self._local_only)
            page = ctx.new_page()
            try:
                for label, url in (("home", self.home + "/"),
                                   ("adopt", self.adopt),
                                   ("detail", detail)):
                    if url is None:
                        continue
                    page.goto(url, wait_until="domcontentloaded")
                    if "view=adopt" in url:
                        self.wait_ready(page)
                    over = page.evaluate(
                        "document.documentElement.scrollWidth -"
                        " document.documentElement.clientWidth")
                    self.assertLessEqual(
                        over, 1, "overflow {}px at {} {}".format(over, width, label))
                    page.screenshot(
                        path=str(out / "public-{}-{}.png".format(label, width)),
                        full_page=False)
            finally:
                ctx.close()

    def test_skip_link_keyboard_flow(self):
        self.page.goto(self.home + "/", wait_until="domcontentloaded")
        self.page.keyboard.press("Tab")
        self.assertTrue(self.page.evaluate(
            "document.activeElement &&"
            " document.activeElement.classList.contains('skip')"),
            "first Tab did not focus the skip link")
        self.page.keyboard.press("Enter")
        self.page.wait_for_function("location.hash === '#main'", timeout=5000)

    # -- mobile ----------------------------------------------------------------

    def test_mobile_no_horizontal_overflow(self):
        ctx, page = self.mobile_page()
        try:
            for url in (self.home + "/", self.adopt):
                page.goto(url, wait_until="domcontentloaded")
                if "view=adopt" in url:
                    self.wait_ready(page)
                over = page.evaluate(
                    "document.documentElement.scrollWidth - document.documentElement.clientWidth")
                self.assertLessEqual(over, 1,
                                     "horizontal overflow {}px at {}".format(over, url))
        finally:
            ctx.close()

    def test_mobile_menu_toggle_accessible(self):
        ctx, page = self.mobile_page()
        try:
            page.goto(self.home + "/", wait_until="domcontentloaded")
            btn = page.locator(".menu-toggle")
            self.assertEqual(btn.get_attribute("aria-expanded"), "false")
            btn.click()
            self.assertEqual(btn.get_attribute("aria-expanded"), "true")
            self.assertTrue(page.locator("#site-nav.is-open").count() == 1)
            btn.click()
            self.assertEqual(btn.get_attribute("aria-expanded"), "false")
        finally:
            ctx.close()

    def test_mobile_keyboard_focus_moves(self):
        ctx, page = self.mobile_page()
        try:
            page.goto(self.home + "/", wait_until="domcontentloaded")
            page.keyboard.press("Tab")
            self.assertNotEqual(
                page.evaluate("document.activeElement && document.activeElement.tagName"),
                "BODY")
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
