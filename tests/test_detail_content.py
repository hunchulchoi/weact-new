"""WK158999-11: detail content — rescue/neuter/breed/size facts, external
video allowlist + click-gated embeds, save-side videos contract.

PHP part runs inside wpcli via eval-file with explicit stage scope
(WEACT_STAGE_TEST_ALLOW=1, weactnew_, run-uuid synthetic rows only,
finally cleanup). Browser part is read-only; only localhost + the video
allowlist hosts may be reached. Secrets are never printed.
"""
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
PHP = ROOT / "tests" / "php" / "detail-content-integration.php"
VIDEO_HOSTS = {"www.youtube-nocookie.com", "youtube-nocookie.com",
               "player.vimeo.com"}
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


class DetailContentTests(unittest.TestCase):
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
                "/workspace/tests/php/detail-content-integration.php"]
        return subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True)

    # -- PHP contract ---------------------------------------------------------

    def test_detail_content_integration(self):
        result = self.run_php()
        self.assertEqual(result.returncode, 0,
                         result.stdout + result.stderr)
        self.assertIn("detail content assertions passed", result.stdout)

    # -- browser: facts + video click-gate ------------------------------------

    def provision(self):
        result = self.run_php("setup")
        self.assertEqual(result.returncode, 0,
                         result.stdout + result.stderr)
        match = re.search(r"WEACT_TEST_ANIMAL=([0-9a-f-]{36})",
                          result.stdout)
        self.assertIsNotNone(match, result.stdout)
        return match.group(1)

    def cleanup(self, animal_uuid):
        self.run_php("cleanup", {"WEACT_TEST_UUID": animal_uuid})

    def test_detail_facts_render_new_fields(self):
        animal = self.provision()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel="chrome", headless=True)
                ctx = browser.new_context()
                ctx.route("**/*", lambda r: r.continue_()
                          if urllib.parse.urlparse(r.request.url).hostname
                          in LOCAL else r.abort())
                page = ctx.new_page()
                try:
                    page.goto(self.home + "/?animal=" + animal,
                              wait_until="domcontentloaded")
                    facts = page.locator(".facts").inner_text()
                    for label in ("중성화", "품종", "체격", "구조"):
                        self.assertIn(label, facts,
                                      "facts missing " + label)
                    self.assertIn("코리안 숏헤어", facts)
                    self.assertIn("합성 구조 장소", facts)
                    self.assertIn("합성 프로젝트", facts)
                    body = page.inner_text("body")
                    self.assertIn("변경", body,
                                  "status change date not shown")
                finally:
                    browser.close()
        finally:
            self.cleanup(animal)

    def test_video_iframe_click_gate(self):
        """No iframe/external request before click; after click only
        youtube-nocookie/player.vimeo iframe sources. All external traffic
        is aborted — embed URLs are asserted, never actually fetched."""
        animal = self.provision()
        external = []
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel="chrome", headless=True)

                def gate(route):
                    host = urllib.parse.urlparse(
                        route.request.url).hostname or ""
                    if host in LOCAL:
                        route.continue_()
                    else:
                        route.abort()

                ctx = browser.new_context()
                ctx.route("**/*", gate)
                page = ctx.new_page()
                page.on("request", lambda r: external.append(
                    urllib.parse.urlparse(r.url).hostname)
                    if urllib.parse.urlparse(r.url).hostname
                    and urllib.parse.urlparse(r.url).hostname not in LOCAL
                    else None)
                try:
                    page.goto(self.home + "/?animal=" + animal,
                              wait_until="domcontentloaded")
                    page.wait_for_timeout(1200)
                    self.assertEqual(page.locator("iframe").count(), 0,
                                     "iframe present before user click")
                    self.assertEqual(external, [],
                                     "external request before click")
                    buttons = page.locator("[data-video]")
                    self.assertGreater(buttons.count(), 0,
                                       "no video button rendered")
                    buttons.first.click()
                    page.wait_for_selector("iframe", timeout=10000)
                    src = page.locator("iframe").first.get_attribute("src")
                    host = urllib.parse.urlparse(src).hostname
                    self.assertIn(host, VIDEO_HOSTS,
                                  "iframe src outside video allowlist")
                    for hit in external:
                        self.assertIn(hit, VIDEO_HOSTS,
                                      "non-allowlisted external request " + hit)
                finally:
                    browser.close()
        finally:
            self.cleanup(animal)


if __name__ == "__main__":
    unittest.main(verbosity=2)
