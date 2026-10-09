"""WK158999-9: adopt-view browser behaviour — URL filter/tab state, refresh
and back/forward restore, lazy pagination, stale-response blocking.

Playwright + system Chrome (channel="chrome"), read-only public GETs against
the running stack. Secrets are never printed.
"""
import json
import pathlib
import re
import subprocess
import time
import unittest
import urllib.parse

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
RUNTIME = ROOT / ".env.runtime"
CARDS = "#animal-results .animal-card"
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


class PublicBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = nginx_port()
        cls.base = "http://127.0.0.1:{}/?view=adopt".format(cls.port)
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
        self.api_payloads = []
        self.page.on("request", lambda r: self.api_urls.append(r.url)
                     if "/weact/v1/animals" in r.url else None)
        self.page.on("response", lambda r: self._capture(r))

    def _capture(self, response):
        if "/weact/v1/animals" in response.url and response.status == 200:
            try:
                self.api_payloads.append((response.url, response.json()))
            except Exception:
                pass

    def tearDown(self):
        self.ctx.close()

    def adopt(self, params="", page=None):
        page = page or self.page
        url = self.base + ("&" + params if params else "")
        page.goto(url, wait_until="domcontentloaded")
        self.wait_ready(page)

    def wait_ready(self, page=None):
        page = page or self.page
        page.wait_for_function(
            "() => { const s = document.querySelector('#list-status');"
            " return s && !s.textContent.includes('%s'); }" % LOADING,
            timeout=20000)

    def cards(self, page=None):
        return (page or self.page).locator(CARDS).count()

    def url_params(self):
        return urllib.parse.parse_qs(urllib.parse.urlparse(self.page.url).query)

    def last_api_params(self):
        self.assertTrue(self.api_urls, "no /weact/v1/animals request seen")
        return urllib.parse.parse_qs(
            urllib.parse.urlparse(self.api_urls[-1]).query)

    # -- tests ---------------------------------------------------------------

    def test_initial_load_caps_at_24(self):
        self.adopt()
        count = self.cards()
        self.assertGreater(count, 0, "no animal cards rendered")
        self.assertLessEqual(count, 24)
        self.assertEqual(self.last_api_params().get("limit"), ["24"])

    def test_load_more_appends_next_page(self):
        self.adopt()
        more = self.page.locator("#load-more")
        first = self.cards()
        if more.is_visible():
            more.click()
            self.page.wait_for_function(
                "n => document.querySelectorAll('%s').length > n" % CARDS,
                arg=first, timeout=20000)
            self.assertGreater(self.cards(), first)
            self.assertTrue(self.api_urls[-1].find("offset=24") >= 0
                            or "offset%3D24" in self.api_urls[-1])
        else:
            total = int(re.search(r"(\d+)",
                        self.page.locator("#result-count").inner_text()).group(1))
            self.assertEqual(first, total,
                             "load-more hidden but cards != total")

    def test_filter_submit_updates_url_and_request(self):
        self.adopt()
        self.page.select_option("select[name=species]", "dog")
        self.page.fill("input[name=q]", "푸치")
        self.api_urls.clear()
        self.page.click("#animal-filters button[type=submit]")
        self.wait_ready()
        params = self.url_params()
        self.assertEqual(params.get("species"), ["dog"])
        self.assertEqual(params.get("q"), ["푸치"])
        api = self.last_api_params()
        self.assertEqual(api.get("species"), ["dog"])
        self.assertEqual(api.get("q"), ["푸치"])

    def test_tab_click_updates_url_and_resets_list(self):
        self.adopt()
        self.api_urls.clear()
        self.page.click("[data-tab=adopted]")
        self.wait_ready()
        self.assertEqual(self.url_params().get("tab"), ["adopted"])
        self.assertEqual(self.page.locator("[data-tab=adopted]")
                         .get_attribute("aria-pressed"), "true")
        self.assertLessEqual(self.cards(), 24)
        self.assertEqual(self.last_api_params().get("tab"), ["adopted"])

    def test_url_params_restore_state_on_load(self):
        self.adopt("tab=adopted&species=cat&sex=female&min_age=3&max_age=60")
        self.assertEqual(self.page.eval_on_selector(
            "select[name=species]", "e => e.value"), "cat")
        self.assertEqual(self.page.eval_on_selector(
            "select[name=sex]", "e => e.value"), "female")
        self.assertEqual(self.page.eval_on_selector(
            "input[name=min_age]", "e => e.value"), "3")
        self.assertEqual(self.page.eval_on_selector(
            "input[name=max_age]", "e => e.value"), "60")
        self.assertEqual(self.page.locator("[data-tab=adopted]")
                         .get_attribute("aria-pressed"), "true")
        api = self.last_api_params()
        self.assertEqual(api.get("species"), ["cat"])
        self.assertEqual(api.get("tab"), ["adopted"])

    def test_reload_restores_state(self):
        self.adopt("species=dog&sex=male")
        self.page.reload(wait_until="domcontentloaded")
        self.wait_ready()
        self.assertEqual(self.page.eval_on_selector(
            "select[name=species]", "e => e.value"), "dog")
        self.assertEqual(self.page.eval_on_selector(
            "select[name=sex]", "e => e.value"), "male")

    def test_popstate_restores_filters_and_tab(self):
        self.adopt()
        self.page.select_option("select[name=species]", "dog")
        self.page.click("#animal-filters button[type=submit]")
        self.wait_ready()
        self.page.click("[data-tab=adopted]")
        self.wait_ready()
        self.page.go_back(wait_until="domcontentloaded")
        self.wait_ready()
        params = self.url_params()
        self.assertEqual(params.get("species"), ["dog"])
        self.assertNotEqual(params.get("tab", [""])[0], "adopted")
        self.assertEqual(self.page.eval_on_selector(
            "select[name=species]", "e => e.value"), "dog")
        self.assertEqual(self.last_api_params().get("species"), ["dog"])

    def test_only_selected_tab_is_fetched(self):
        self.adopt("tab=adopted")
        self.assertEqual(len(self.api_urls), 1,
                         "more than one animals request on load")
        self.assertEqual(self.last_api_params().get("tab"), ["adopted"])
        self.api_urls.clear()
        self.page.click("[data-tab=available]")
        self.wait_ready()
        self.assertEqual(len(self.api_urls), 1)
        self.assertEqual(self.last_api_params().get("tab"), ["available"])

    def test_inactive_tab_media_never_requested(self):
        images = []
        self.page.on("request", lambda r: images.append(r.url)
                     if r.resource_type == "image" and
                        ("/weact/v1/media/" in r.url or "cms-media" in r.url)
                     else None)
        self.adopt("tab=adopted")
        rendered = self.page.eval_on_selector_all(
            "#animal-results img",
            "els => els.flatMap(e => [e.src, e.currentSrc,"
            " ...(e.srcset || '').split(',').map(s => s.trim().split(' ')[0])])")
        lazy = self.page.eval_on_selector_all(
            "#animal-results img",
            "els => els.every(e => e.loading === 'lazy')")
        self.assertTrue(lazy or not rendered,
                        "card images must use lazy loading")
        for url in images:
            self.assertIn(url, rendered,
                          "image fetched for a non-rendered animal card")

    def test_pagination_uuids_disjoint_and_total_matches(self):
        self.adopt()
        seen = []
        more = self.page.locator("#load-more")
        while more.is_visible():
            before = len(self.api_urls)
            more.click()
            self.wait_ready()
            self.assertGreater(len(self.api_urls), before,
                               "load-more did not issue a request")
        for _, payload in self.api_payloads:
            seen += [item["public_id"] for item in payload["items"]]
        self.assertEqual(len(seen), len(set(seen)),
                         "duplicate public_id across pages")
        total = self.api_payloads[-1][1]["total"]
        self.assertEqual(len(set(seen)), total,
                         "paged uuids do not cover selected tab total")
        self.assertEqual(self.cards(), total,
                         "rendered cards != selected tab total")

    def test_delayed_first_response_does_not_overwrite_latest(self):
        self.adopt()
        delay_once = {"armed": True}

        def handler(route):
            if (delay_once["armed"]
                    and "/weact/v1/animals" in route.request.url):
                delay_once["armed"] = False
                time.sleep(0.9)
            try:
                route.continue_()
            except Exception:
                pass

        self.page.route("**/*weact/v1/animals**", handler)
        self.api_payloads.clear()
        try:
            self.page.click("[data-tab=preparing]")
            self.page.click("[data-tab=adopted]")
            self.wait_ready()
        finally:
            self.page.unroute("**/*weact/v1/animals**", handler)
        self.assertEqual(self.url_params().get("tab"), ["adopted"])
        adopted = [u for u in self.api_urls
                   if "tab=adopted" in urllib.parse.unquote(u)]
        self.assertTrue(adopted, "latest adopted-tab request missing")
        expected = self.ctx.request.get(adopted[-1]).json()["total"]
        shown = re.search(r"(\d+)",
                          self.page.locator("#result-count").inner_text())
        self.assertIsNotNone(shown)
        self.assertEqual(int(shown.group(1)), int(expected),
                         "stale delayed response overwrote the latest state")
        self.assertEqual(self.page.locator("[data-tab=adopted]")
                         .get_attribute("aria-pressed"), "true")

    def test_capture_public_artifacts(self):
        out = ROOT / "artifacts"
        out.mkdir(exist_ok=True)
        ctx = self.browser.new_context(
            viewport={"width": 1440, "height": 900},
            record_har_path=str(out / "public-adopt.har"))
        ctx.route("**/*", self._local_only)
        page = ctx.new_page()
        try:
            self.adopt(page=page)
            page.screenshot(path=str(out / "public-adopt-desktop.png"),
                            full_page=True)
        finally:
            ctx.close()
        self.assertTrue((out / "public-adopt.har").exists())
        self.assertTrue((out / "public-adopt-desktop.png").exists())

        mob = self.browser.new_context(
            viewport={"width": 390, "height": 844}, is_mobile=True)
        mob.route("**/*", self._local_only)
        mpage = mob.new_page()
        try:
            self.adopt(page=mpage)
            mpage.screenshot(path=str(out / "public-adopt-mobile-390.png"),
                             full_page=True)
        finally:
            mob.close()
        self.assertTrue((out / "public-adopt-mobile-390.png").exists())

    def test_stale_response_does_not_overwrite_latest(self):
        self.adopt()
        self.api_payloads.clear()
        self.page.select_option("select[name=species]", "dog")
        self.page.click("#animal-filters button[type=submit]")
        self.page.click("[data-tab=adopted]")
        self.wait_ready()
        last_url = self.api_urls[-1]
        self.assertIn("tab=adopted", urllib.parse.unquote(last_url))
        expected = self.ctx.request.get(last_url).json()["total"]
        shown = re.search(r"(\d+)",
                          self.page.locator("#result-count").inner_text())
        self.assertIsNotNone(shown)
        self.assertEqual(int(shown.group(1)), int(expected),
                         "rendered total does not match the latest request")


if __name__ == "__main__":
    unittest.main(verbosity=2)
