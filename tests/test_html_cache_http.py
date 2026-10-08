"""WK158999-19: public HTML cache HTTP acceptance (TDD).

Expects theme public 200 GET filesystem HTML cache (~60s) with
X-Weact-HTML-Cache: HIT|MISS|BYPASS|FALLBACK while Cache-Control stays no-store.
Cookie/Authorization/preview/unknown-query/REST bypass. Fingerprint invalidates
on publish/hide/edit. Real-clock TTL:~61s same-query MISS after HIT.
Logged-in manage private GET (WP_ADMIN_*) then anon theme 404 when creds exist;
else permissions suite owns role matrix. Own synthetic animals only via
html-cache-integration.php.

No compose restart. Secrets never printed. Persistent fixture seed untouched.
"""
from __future__ import annotations

import http.client
import os
import pathlib
import re
import subprocess
import time
import unittest
import urllib.parse
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
RUNTIME = ROOT / ".env.runtime"
PHP = ROOT / "tests" / "php" / "html-cache-integration.php"
CACHE_HEADER = "X-Weact-HTML-Cache"
CACHE_VALUES = {"HIT", "MISS", "BYPASS", "FALLBACK"}


def html_cache_nginx_port() -> int:
    try:
        out = subprocess.run(
            [
                "docker",
                "compose",
                "--env-file",
                str(ENV),
                "--env-file",
                str(RUNTIME),
                "-f",
                str(ROOT / "compose.yaml"),
                "port",
                "nginx",
                "80",
            ],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if out.returncode == 0:
            return int(out.stdout.strip().rsplit(":", 1)[1])
    except Exception:
        pass
    raise unittest.SkipTest("compose nginx port unavailable")


def html_cache_parse_runtime(*keys: str) -> dict[str, str]:
    """Parse selected .env.runtime keys. Never log values."""
    if not RUNTIME.is_file():
        raise unittest.SkipTest(".env.runtime missing")
    wanted = set(keys)
    out: dict[str, str] = {}
    for line in RUNTIME.read_text(encoding="utf-8").splitlines():
        if "=" not in line or line.lstrip().startswith("#"):
            continue
        key, value = line.split("=", 1)
        if key in wanted:
            out[key] = value
    missing = [k for k in keys if k not in out or out[k] == ""]
    if missing:
        raise unittest.SkipTest("runtime keys missing: " + ",".join(missing))
    return out


def html_cache_header_map(headers: dict) -> dict[str, str]:
    return {k.lower(): v for k, v in headers.items()}


class HtmlCacheHttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = html_cache_nginx_port()
        # Prefer localhost host like other stage HTTP suites
        try:
            cls.webport = html_cache_parse_runtime("WEBPORT")["WEBPORT"]
        except unittest.SkipTest:
            cls.webport = str(cls.port)

    def setUp(self):
        if os.getenv("WEACT_STAGE_TEST_ALLOW") != "1" or not RUNTIME.exists():
            self.skipTest(
                "Stage HTML cache requires WEACT_STAGE_TEST_ALLOW=1 and .env.runtime"
            )
        self.run_id = str(uuid.uuid4())
        self.animal_uuid = None

    def tearDown(self):
        if self.animal_uuid:
            self.html_cache_php("cleanup", uuid=self.animal_uuid)

    def html_cache_php(self, mode: str, uuid: str | None = None) -> str:
        cmd = [
            "docker",
            "compose",
            "--env-file",
            ".env",
            "--env-file",
            ".env.runtime",
            "run",
            "--rm",
            "--no-deps",
            "-v",
            f"{ROOT}:/workspace:ro",
            "-e",
            "WEACT_STAGE_TEST_ALLOW=1",
            "-e",
            "WEACT_TEST_RUN_ID=" + self.run_id,
            "-e",
            "WEACT_TEST_MODE=" + mode,
            "-T",
            "wpcli",
            "wp",
            "eval-file",
            "/workspace/tests/php/html-cache-integration.php",
        ]
        if uuid:
            # inject env before service name
            idx = cmd.index("-T")
            cmd[idx:idx] = ["-e", "WEACT_TEST_UUID=" + uuid]
        result = subprocess.run(
            cmd, cwd=ROOT, text=True, capture_output=True, check=False
        )
        out = (result.stdout or "") + (result.stderr or "")
        self.assertEqual(result.returncode, 0, out[-3000:])
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")
        return result.stdout or ""

    def html_cache_http_raw(
        self,
        path: str,
        headers: dict | None = None,
        method: str = "GET",
        body: bytes | None = None,
    ) -> tuple[int, dict[str, str], bytes, list[str]]:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        req_headers = {"Host": "localhost:" + self.webport}
        if headers:
            req_headers.update(headers)
        conn.request(method, path, body=body, headers=req_headers)
        try:
            resp = conn.getresponse()
            pairs = resp.getheaders()
            set_cookies = [v for k, v in pairs if k.lower() == "set-cookie"]
            data = resp.read()
            return resp.status, html_cache_header_map(dict(pairs)), data, set_cookies
        finally:
            conn.close()

    def html_cache_http(
        self, path: str, headers: dict | None = None
    ) -> tuple[int, dict[str, str], bytes]:
        st, h, body, _ = self.html_cache_http_raw(path, headers=headers)
        return st, h, body

    def html_cache_cookie_header(self, set_cookies: list[str], prior: str = "") -> str:
        jar: dict[str, str] = {}
        if prior:
            for part in prior.split(";"):
                part = part.strip()
                if "=" in part:
                    name, value = part.split("=", 1)
                    jar[name.strip()] = value.strip()
        for raw in set_cookies:
            first = raw.split(";", 1)[0].strip()
            if "=" in first:
                name, value = first.split("=", 1)
                jar[name.strip()] = value.strip()
        return "; ".join(k + "=" + v for k, v in jar.items())

    def html_cache_wp_login(self) -> tuple[str, str]:
        """Return (Cookie header, REST nonce). Never echo credentials."""
        try:
            creds = html_cache_parse_runtime("WP_ADMIN_USER", "WP_ADMIN_PASSWORD")
        except unittest.SkipTest:
            self.skipTest(
                "WP_ADMIN_* missing — private manage/anon404 role matrix stays in "
                "tests/test_permissions.py + tests/php/permissions-integration.php "
                "(op manage draft/hidden 200; anon public draft/hidden 404)"
            )
        user = creds["WP_ADMIN_USER"]
        password = creds["WP_ADMIN_PASSWORD"]
        st, _, _, cookies = self.html_cache_http_raw("/wp-login.php")
        self.assertLess(st, 500, "login page unavailable")
        cookie = self.html_cache_cookie_header(cookies)
        if cookie:
            cookie = cookie + "; wordpress_test_cookie=WP Cookie check"
        else:
            cookie = "wordpress_test_cookie=WP Cookie check"
        form = urllib.parse.urlencode(
            {
                "log": user,
                "pwd": password,
                "wp-submit": "Log In",
                "redirect_to": "/wp-admin/",
                "testcookie": "1",
            }
        ).encode("utf-8")
        st2, h2, _, cookies2 = self.html_cache_http_raw(
            "/wp-login.php",
            headers={
                "Cookie": cookie,
                "Content-Type": "application/x-www-form-urlencoded",
            },
            method="POST",
            body=form,
        )
        cookie = self.html_cache_cookie_header(cookies2, prior=cookie)
        loc = h2.get("location", "")
        if loc:
            parsed = urllib.parse.urlparse(loc)
            path = parsed.path or "/wp-admin/"
            if parsed.query:
                path = path + "?" + parsed.query
            _, _, _, cookies3 = self.html_cache_http_raw(
                path, headers={"Cookie": cookie}
            )
            cookie = self.html_cache_cookie_header(cookies3, prior=cookie)
        elif st2 >= 400:
            self.fail("admin login rejected")
        if "wordpress_logged_in" not in cookie:
            self.fail("admin session cookie missing after login")
        st4, _, admin_html, cookies4 = self.html_cache_http_raw(
            "/wp-admin/", headers={"Cookie": cookie}
        )
        cookie = self.html_cache_cookie_header(cookies4, prior=cookie)
        self.assertEqual(st4, 200, "wp-admin after login")
        html = admin_html.decode("utf-8", "replace")
        nonce_m = re.search(
            r'wpApiSettings\s*=\s*\{[^}]*"nonce"\s*:\s*"([a-zA-Z0-9]+)"', html
        )
        if not nonce_m:
            nonce_m = re.search(r'"nonce"\s*:\s*"([a-zA-Z0-9]+)"', html)
        self.assertTrue(nonce_m, "REST nonce missing from wp-admin")
        return cookie, nonce_m.group(1)

    def html_cache_assert_no_store(self, headers: dict[str, str], label: str):
        cc = headers.get("cache-control", "").lower()
        self.assertIn("no-store", cc, label + " missing Cache-Control no-store")

    def html_cache_assert_status_header(
        self, headers: dict[str, str], expected: str, label: str
    ):
        value = headers.get(CACHE_HEADER.lower())
        self.assertIsNotNone(value, label + " missing " + CACHE_HEADER)
        self.assertEqual(value.upper(), expected.upper(), label + " cache status")

    def html_cache_provision(self) -> tuple[str, str]:
        out = self.html_cache_php("setup")
        match = re.search(r"WEACT_TEST_ANIMAL=([0-9a-f-]{36})", out, re.I)
        marker = re.search(r"WEACT_TEST_MARKER=([a-z0-9-]+)", out, re.I)
        self.assertTrue(match, "setup missing WEACT_TEST_ANIMAL")
        self.assertTrue(marker, "setup missing WEACT_TEST_MARKER")
        self.animal_uuid = match.group(1)
        return self.animal_uuid, marker.group(1)

    # -- static / header contract -------------------------------------------

    def test_php_helper_exists(self):
        self.assertTrue(PHP.is_file())
        text = PHP.read_text(encoding="utf-8")
        self.assertNotRegex(
            text, r"(?m)^\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;"
        )

    def test_home_miss_then_hit_keeps_no_store(self):
        # unique known filter key (q) — unknown lang values BYPASS
        path = "/?view=adopt&q=hit-" + self.run_id.replace("-", "")[:12]
        status, headers, _ = self.html_cache_http(path)
        self.assertEqual(status, 200)
        self.html_cache_assert_no_store(headers, "adopt1")
        self.html_cache_assert_status_header(headers, "MISS", "adopt1")

        status2, headers2, _ = self.html_cache_http(path)
        self.assertEqual(status2, 200)
        self.html_cache_assert_no_store(headers2, "adopt2")
        self.html_cache_assert_status_header(headers2, "HIT", "adopt2")

    def test_cookie_and_authorization_bypass_then_anonymous_hit_isolated(self):
        path = "/?view=adopt&q=bypass-" + self.run_id.replace("-", "")[:12]
        # warm anonymous → MISS then ready for HIT
        st0, h0, _ = self.html_cache_http(path)
        self.assertEqual(st0, 200)
        self.html_cache_assert_status_header(h0, "MISS", "warm")

        st, h, _ = self.html_cache_http(path, headers={"Cookie": "weact_cache_probe=1"})
        self.assertEqual(st, 200)
        self.html_cache_assert_no_store(h, "cookie")
        self.html_cache_assert_status_header(h, "BYPASS", "cookie")

        st2, h2, _ = self.html_cache_http(
            path, headers={"Authorization": "Bearer cache-probe-token"}
        )
        self.assertEqual(st2, 200)
        self.html_cache_assert_status_header(h2, "BYPASS", "authorization")

        # anonymous must still HIT the warmed entry (bypass must not poison store)
        st3, h3, _ = self.html_cache_http(path)
        self.assertEqual(st3, 200)
        self.html_cache_assert_status_header(h3, "HIT", "anon after bypass")

    def test_preview_and_unknown_query_bypass(self):
        st, h, _ = self.html_cache_http("/?preview=1")
        self.assertIn(st, (200, 404))
        if st == 200:
            self.html_cache_assert_status_header(h, "BYPASS", "preview")
            self.html_cache_assert_no_store(h, "preview")

        st2, h2, _ = self.html_cache_http("/?view=adopt&not_a_filter=xyz")
        self.assertEqual(st2, 200)
        self.html_cache_assert_status_header(h2, "BYPASS", "unknown query")

    def test_query_page_lang_keys_separate(self):
        suffix = self.run_id.replace("-", "")[:10]
        # allowed keys include page, per_page, lang (unknown → BYPASS elsewhere)
        paths = [
            "/?view=adopt&q=ck-" + suffix,
            "/?view=adopt&q=ck-" + suffix + "&page=2",
            "/?view=adopt&q=ck-" + suffix + "&per_page=12",
            "/?view=adopt&q=ck-" + suffix + "&lang=en",
            "/?view=adopt&q=ck-" + suffix + "b",
        ]
        for path in paths:
            with self.subTest(path=path, phase="miss"):
                st, h, _ = self.html_cache_http(path)
                self.assertEqual(st, 200)
                self.html_cache_assert_no_store(h, path + " miss")
                self.html_cache_assert_status_header(h, "MISS", path + " miss")
        for path in paths:
            with self.subTest(path=path, phase="hit"):
                st, h, _ = self.html_cache_http(path)
                self.assertEqual(st, 200)
                self.html_cache_assert_status_header(h, "HIT", path + " hit")

    def test_rest_animals_list_no_store_and_not_html_hit(self):
        st, h, body = self.html_cache_http("/?rest_route=/weact/v1/animals&limit=1")
        self.assertEqual(st, 200)
        self.html_cache_assert_no_store(h, "rest list")
        cache = h.get(CACHE_HEADER.lower())
        if cache is not None:
            self.assertIn(cache.upper(), {"BYPASS", "FALLBACK"})
        self.assertIn(b"items", body)

    # -- fingerprint / mutation ---------------------------------------------

    def test_detail_update_misses_and_serves_new_marker(self):
        animal, marker_v1 = self.html_cache_provision()
        path = "/?animal=" + animal
        st, h, body = self.html_cache_http(path)
        self.assertEqual(st, 200)
        self.html_cache_assert_no_store(h, "detail1")
        self.html_cache_assert_status_header(h, "MISS", "detail1")
        html = body.decode("utf-8", "replace")
        self.assertIn(marker_v1, html)

        st2, h2, _ = self.html_cache_http(path)
        self.html_cache_assert_status_header(h2, "HIT", "detail2")

        out = self.html_cache_php("update", uuid=animal)
        marker_v2 = re.search(r"WEACT_TEST_MARKER=([a-z0-9-]+)", out, re.I)
        self.assertTrue(marker_v2)
        marker_v2 = marker_v2.group(1)

        st3, h3, body3 = self.html_cache_http(path)
        self.assertEqual(st3, 200)
        self.html_cache_assert_status_header(h3, "MISS", "detail after update")
        html3 = body3.decode("utf-8", "replace")
        self.assertIn(marker_v2, html3)
        self.assertNotIn(marker_v1, html3)

    def test_detail_hide_404_without_og(self):
        animal, _ = self.html_cache_provision()
        path = "/?animal=" + animal
        self.assertEqual(self.html_cache_http(path)[0], 200)
        self.html_cache_php("hide", uuid=animal)
        st, h, body = self.html_cache_http(path)
        self.assertEqual(st, 404)
        self.html_cache_assert_no_store(h, "hidden detail")
        # 404/missing must not be served from HTML HIT store
        self.html_cache_assert_status_header(h, "BYPASS", "hidden detail")
        html = body.decode("utf-8", "replace").lower()
        self.assertNotIn('property="og:image"', html)
        self.assertNotIn("property='og:image'", html)

    def test_private_uuid_404_no_store(self):
        st, h, _ = self.html_cache_http("/?animal=" + str(uuid.uuid4()))
        self.assertEqual(st, 404)
        self.html_cache_assert_no_store(h, "missing animal")
        self.html_cache_assert_status_header(h, "BYPASS", "missing animal")

    # -- real-clock TTL / logged-in private ---------------------------------

    def test_same_query_miss_hit_then_ttl_miss(self):
        """Hard TTL at 60s: same query MISS→HIT, wait ~61s, expect MISS again."""
        path = "/?view=adopt&q=ttl-" + self.run_id.replace("-", "")[:12]
        st, h, _ = self.html_cache_http(path)
        self.assertEqual(st, 200)
        self.html_cache_assert_no_store(h, "ttl miss1")
        self.html_cache_assert_status_header(h, "MISS", "ttl miss1")

        st2, h2, _ = self.html_cache_http(path)
        self.assertEqual(st2, 200)
        self.html_cache_assert_status_header(h2, "HIT", "ttl hit")

        # real wall clock — no service restart; unit clock tests stay root-owned
        time.sleep(61)

        st3, h3, _ = self.html_cache_http(path)
        self.assertEqual(st3, 200)
        self.html_cache_assert_no_store(h3, "ttl miss2")
        self.html_cache_assert_status_header(h3, "MISS", "ttl after 61s")

    def test_operator_login_private_manage_then_anon_404(self):
        """Logged-in weact_manage session: private manage 200+no-store; anon theme 404.

        Uses WP_ADMIN_* (admin has weact_manage). Operator/subscriber/anon role
        matrix remains in tests/test_permissions.py + permissions-integration.php
        (op manage draft/hidden 200; anon/subscriber public draft/hidden 404).
        """
        animal, _ = self.html_cache_provision()
        self.html_cache_php("hide", uuid=animal)

        cookie, nonce = self.html_cache_wp_login()
        manage = "/?rest_route=/weact/v1/manage/animals/" + animal
        st, h, body = self.html_cache_http(
            manage,
            headers={"Cookie": cookie, "X-WP-Nonce": nonce},
        )
        self.assertEqual(st, 200, "logged-in private manage GET")
        self.html_cache_assert_no_store(h, "manage private")
        cache = h.get(CACHE_HEADER.lower())
        if cache is not None:
            self.assertIn(cache.upper(), {"BYPASS", "FALLBACK"})
        # body must reference animal; never assert credential material
        self.assertIn(animal.encode("ascii"), body)

        st2, h2, _ = self.html_cache_http("/?animal=" + animal)
        self.assertEqual(st2, 404)
        self.html_cache_assert_no_store(h2, "anon after private")
        self.html_cache_assert_status_header(h2, "BYPASS", "anon after private")


if __name__ == "__main__":
    unittest.main(verbosity=2)
