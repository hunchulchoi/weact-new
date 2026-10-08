"""WK158999-9: adopt-view browser behaviour — URL filter/tab state, refresh
and back/forward restore, lazy pagination, stale-response blocking.

Playwright + system Chrome (channel="chrome"), read-only public GETs against
the running stack. Secrets are never printed.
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

    def setUp(self):
        self.ctx = self.browser.new_context()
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

    def adopt(self, params=""):
        url = self.base + ("&" + params if params else "")
        self.page.goto(url, wait_until="domcontentloaded")
        self.wait_ready()

    def wait_ready(self):
        self.page.wait_for_function(
            "() => { const s = document.querySelector('#list-status');"
            " return s && !s.textContent.includes('%s'); }" % LOADING,
            timeout=20000)

    def cards(self):
        return self.page.locator(CARDS).count()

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
        self.page.fill("input[name=q]", "합성")
        self.api_urls.clear()
        self.page.click("#animal-filters button[type=submit]")
        self.wait_ready()
        params = self.url_params()
        self.assertEqual(params.get("species"), ["dog"])
        self.assertEqual(params.get("q"), ["합성"])
        api = self.last_api_params()
        self.assertEqual(api.get("species"), ["dog"])
        self.assertEqual(api.get("q"), ["합성"])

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

    def test_stale_response_does_not_overwrite_latest(self):
        self.adopt()
        self.api_payloads.clear()
        self.page.select_option("select[name=species]", "dog")
        self.page.click("#animal-filters button[type=submit]")
        self.page.click("[data-tab=adopted]")
        self.wait_ready()
        last_url, last_payload = self.api_payloads[-1]
        self.assertIn("tab=adopted", urllib.parse.unquote(last_url))
        shown = re.search(r"(\d+)",
                          self.page.locator("#result-count").inner_text())
        self.assertIsNotNone(shown)
        self.assertEqual(int(shown.group(1)), int(last_payload["total"]),
                         "rendered total does not match the latest request")


if __name__ == "__main__":
    unittest.main(verbosity=2)
