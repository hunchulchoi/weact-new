"""WK158999-11/12: public contents (후기/소식) — REST list/detail contract,
?content= page, detail related section, home latest news, hidden transition.

PHP part runs inside wpcli eval-file with explicit stage scope
(WEACT_STAGE_TEST_ALLOW=1, weactnew_, run-uuid synthetic rows, FK-ordered
cleanup). Browser parts are read-only with all external traffic aborted.
"""
import http.client
import os
import pathlib
import re
import subprocess
import unittest
import urllib.parse
import uuid as uuidlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
RUNTIME = ROOT / ".env.runtime"
LOCAL = {"127.0.0.1", "localhost"}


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


class PublicContentsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = nginx_port()
        cls.home = "http://127.0.0.1:{}".format(cls.port)

    def setUp(self):
        if os.getenv("WEACT_STAGE_TEST_ALLOW") != "1" \
                or not RUNTIME.exists():
            self.skipTest(
                "Stage integration requires WEACT_STAGE_TEST_ALLOW=1")
        self.run_id = str(uuidlib.uuid4())

    def run_php(self, mode="full", extra_env=None):
        cmd = ["docker", "compose", "--env-file", ".env",
               "--env-file", ".env.runtime", "run", "--rm", "--no-deps",
               "-v", "{}:/workspace:ro".format(ROOT),
               "-e", "WEACT_STAGE_TEST_ALLOW=1",
               "-e", "WEACT_TEST_RUN_ID=" + self.run_id,
               "-e", "WEACT_TEST_MODE=" + mode]
        for key, value in (extra_env or {}).items():
            cmd += ["-e", "{}={}".format(key, value)]
        cmd += ["wpcli", "eval-file",
                "/workspace/tests/php/public-contents-integration.php"]
        return subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True)

    def http(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=15)
        conn.request("GET", path,
                     headers={"Host": "localhost:%d" % self.port})
        resp = conn.getresponse()
        body = resp.read()
        conn.close()
        return resp.status, dict(resp.getheaders()), body

    def provision(self):
        result = self.run_php("setup")
        self.assertEqual(result.returncode, 0,
                         result.stdout + result.stderr)
        uuids = dict(re.findall(r"WEACT_TEST_(\w+)=([0-9a-f-]{36})",
                                result.stdout))
        self.assertIn("ANIMAL", uuids)
        self.assertIn("CONTENT", uuids)
        return uuids

    def cleanup(self, uuids):
        result = self.run_php("cleanup", {"WEACT_TEST_UUID": uuids["ANIMAL"]})
        self.assertEqual(result.returncode, 0, 'Synthetic content cleanup failed')

    def page_ctx(self, pw):
        ctx = pw.chromium.launch(channel="chrome", headless=True) \
            .new_context()
        ctx.route("**/*", lambda r: r.continue_()
                  if urllib.parse.urlparse(r.request.url).hostname in LOCAL
                  else r.abort())
        return ctx

    # -- PHP contract ---------------------------------------------------------

    def test_public_contents_integration(self):
        result = self.run_php()
        self.assertEqual(result.returncode, 0,
                         result.stdout + result.stderr)
        self.assertIn("public contents assertions passed", result.stdout)

    # -- theme + REST over HTTP -----------------------------------------------

    def test_content_page_published_200_draft_404(self):
        uuids = self.provision()
        try:
            status, headers, body = self.http(
                "/?content=" + uuids["CONTENT"])
            self.assertEqual(status, 200)
            self.assertIn("text/html", headers.get("Content-Type", ""))
            self.assertIn("no-store",
                          headers.get("Cache-Control", "").lower())
            self.assertIn("합성 소식", body.decode("utf-8", "replace"))
            status, headers, _ = self.http("/?content=" + uuids["DRAFT"])
            self.assertEqual(status, 404)
            self.assertIn("no-store",
                          headers.get("Cache-Control", "").lower())
            status, _, _ = self.http(
                "/?content=" + str(uuidlib.uuid4()))
            self.assertEqual(status, 404)
        finally:
            self.cleanup(uuids)

    def test_content_body_html_stripped_and_escaped(self):
        uuids = self.provision()
        try:
            with sync_playwright() as pw:
                ctx = self.page_ctx(pw)
                page = ctx.new_page()
                try:
                    page.goto(self.home + "/?content=" + uuids["HTML"],
                              wait_until="domcontentloaded")
                    text = page.inner_text("body")
                    self.assertIn("<em>", text,
                                  "title markup must render escaped")
                    self.assertIsNone(
                        page.query_selector("article script"),
                        "script tag survived into rendered content")
                    status, _, _ = self.http(
                        "/?rest_route=/weact/v1/contents/" + uuids["HTML"])
                    self.assertEqual(status, 200)
                finally:
                    ctx.close()
        finally:
            self.cleanup(uuids)

    def test_detail_related_contents_links(self):
        uuids = self.provision()
        try:
            with sync_playwright() as pw:
                ctx = self.page_ctx(pw)
                page = ctx.new_page()
                try:
                    page.goto(self.home + "/?animal=" + uuids["ANIMAL"],
                              wait_until="domcontentloaded")
                    links = page.locator(".related-contents a")
                    self.assertGreater(links.count(), 0,
                                       "no .related-contents section")
                    hrefs = [links.nth(i).get_attribute("href")
                             for i in range(links.count())]
                    self.assertTrue(all("?content=" in h for h in hrefs))
                    joined = " ".join(hrefs)
                    self.assertIn(uuids["CONTENT"], joined,
                                  "related content uuid not linked")
                finally:
                    ctx.close()
        finally:
            self.cleanup(uuids)

    def test_home_latest_news_max_three(self):
        uuids = self.provision()
        try:
            with sync_playwright() as pw:
                ctx = self.page_ctx(pw)
                page = ctx.new_page()
                try:
                    page.goto(self.home + "/", wait_until="domcontentloaded")
                    section = page.locator(".latest-news")
                    self.assertTrue(section.count() > 0,
                                    "home has no .latest-news section")
                    # 섹션 내 CTA(더보기)가 있으므로 콘텐츠 row만 카운트.
                    links = page.locator(".latest-news .news-row")
                    self.assertLessEqual(links.count(), 3,
                                         "latest news exceeds 3 items")
                    hrefs = [links.nth(i).get_attribute("href")
                             for i in range(links.count())]
                    self.assertTrue(all("?content=" in h for h in hrefs))
                finally:
                    ctx.close()
        finally:
            self.cleanup(uuids)

    def test_hidden_transition_not_exposed_and_no_store(self):
        uuids = self.provision()
        try:
            status, _, _ = self.http("/?content=" + uuids["HIDE"])
            self.assertEqual(status, 200, "pre-hide content not visible")
            hidden = self.run_php("hide", {"WEACT_TEST_UUID": uuids["HIDE"]})
            self.assertEqual(hidden.returncode, 0, 'Synthetic content hide failed')
            status, headers, _ = self.http("/?content=" + uuids["HIDE"])
            self.assertEqual(status, 404,
                             "hidden content still served")
            self.assertIn("no-store",
                          headers.get("Cache-Control", "").lower())
            status, headers, _ = self.http(
                "/?rest_route=/weact/v1/contents/" + uuids["HIDE"])
            self.assertEqual(status, 404)
            self.assertIn("no-store",
                          headers.get("Cache-Control", "").lower())
            status, headers, _ = self.http(
                "/?rest_route=/weact/v1/contents&limit=3")
            self.assertEqual(status, 200)
            self.assertIn("no-store",
                          headers.get("Cache-Control", "").lower())
        finally:
            self.cleanup(uuids)


if __name__ == "__main__":
    unittest.main(verbosity=2)
