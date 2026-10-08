"""WK158999-27: public HTTP surface regression checks (read-only).

GET/POST-denial probes against the local compose nginx port only.
No restarts, no writes, no external requests. The stack must already be
running (scripts/dev/up.sh). Synthetic seed is incomplete, so no exact
count assertions — only shape/behaviour contracts.
"""
import http.client
import json
import pathlib
import re
import subprocess
import unittest
import urllib.parse
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENV_FILE = ROOT / ".env"
RUNTIME_FILE = ROOT / ".env.runtime"
FORBIDDEN_PUBLIC_KEYS = {
    "original_key", "actor_ref", "actor", "internal_version", "version",
    "staging_key", "upload_session", "media_jobs",
}


def nginx_port():
    try:
        out = subprocess.run(
            ["docker", "compose", "--env-file", str(ENV_FILE),
             "--env-file", str(RUNTIME_FILE), "-f", str(ROOT / "compose.yaml"), "port", "nginx", "80"],
            capture_output=True, text=True, timeout=30)
        if out.returncode == 0:
            return int(out.stdout.strip().rsplit(":", 1)[1])
    except Exception:
        pass
    raise unittest.SkipTest("compose nginx port unavailable")


def request(method, path, body=None, headers=None, port=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    conn.request(method, path, body=body, headers=headers or {})
    try:
        resp = conn.getresponse()
        data = resp.read()
        return resp.status, dict(resp.getheaders()), data
    finally:
        conn.close()


def all_keys(node):
    found = set()

    def walk(n):
        if isinstance(n, dict):
            for key, value in n.items():
                found.add(key)
                walk(value)
        elif isinstance(n, list):
            for item in n:
                walk(item)

    walk(node)
    return found


class PublicHttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = nginx_port()

    def get(self, path):
        return request("GET", path, port=self.port)

    def get_json(self, path):
        status, headers, data = self.get(path)
        self.assertEqual(status, 200, data[:200])
        return json.loads(data), headers

    # -- markup --------------------------------------------------------------

    def test_home_ok_html(self):
        status, headers, body = self.get("/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers.get("Content-Type", ""))

    def test_all_primary_navigation_views_resolve(self):
        for view in ('about', 'adopt', 'stories', 'volunteer', 'donate'):
            with self.subTest(view=view):
                self.assertEqual(self.get('/?view=' + view)[0], 200)

    def test_home_korean_lang_skip_link_and_h1(self):
        _, _, body = self.get("/")
        html = body.decode("utf-8", "replace")
        self.assertRegex(html, r'lang="ko')
        self.assertIn("skip", html.lower())
        self.assertRegex(html, r"<h1[\s>]")

    def test_hero_webp_served_with_webp_mime(self):
        _, _, body = self.get("/")
        html = body.decode("utf-8", "replace")
        srcs = re.findall(r'src="([^"]+\.webp)"', html)
        self.assertTrue(srcs, "no webp hero image referenced")
        path = urllib.parse.urlparse(srcs[0]).path
        status, headers, _ = self.get(path)
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), "image/webp")

    # -- adopt view ------------------------------------------------------------

    def test_adopt_view_filters_present(self):
        status, _, body = self.get("/?view=adopt")
        self.assertEqual(status, 200)
        html = body.decode("utf-8", "replace")
        for field in ("species", "sex", "min_age", "max_age",
                      "min_weight", "max_weight", "q"):
            self.assertIn('name="{}"'.format(field), html,
                          "missing filter {}".format(field))
        for species in ("dog", "cat"):
            self.assertIn('value="{}"'.format(species), html)

    def test_adopt_view_selected_tab(self):
        status, _, body = self.get("/?view=adopt")
        self.assertEqual(status, 200)
        html = body.decode("utf-8", "replace")
        self.assertIn("tab", html)
        selected = re.findall(r'aria-pressed="true"|aria-selected="true"', html)
        self.assertEqual(len(selected), 1,
                         "exactly one selected tab expected, got {}".format(len(selected)))

    # -- REST ------------------------------------------------------------------

    def test_rest_list_items_and_limit_cap(self):
        payload, _ = self.get_json("/?rest_route=/weact/v1/animals")
        self.assertIsInstance(payload.get("items"), list)
        self.assertIn("total", payload)
        small, _ = self.get_json("/?rest_route=/weact/v1/animals&limit=2")
        self.assertLessEqual(len(small["items"]), 2)
        capped, _ = self.get_json("/?rest_route=/weact/v1/animals&limit=100")
        self.assertLessEqual(len(capped["items"]), 24,
                             "limit must cap at 24")
        if payload["items"]:
            keys = all_keys(payload["items"][0])
            self.assertIn("public_id", keys)

    def test_rest_unknown_uuid_404(self):
        status, _, _ = self.get(
            "/?rest_route=/weact/v1/animals/" + str(uuid.uuid4()))
        self.assertEqual(status, 404)

    def test_public_response_has_no_internal_fields(self):
        for path in ("/?rest_route=/weact/v1/animals",):
            payload, _ = self.get_json(path)
            keys = all_keys(payload)
            leaked = keys & FORBIDDEN_PUBLIC_KEYS
            self.assertEqual(leaked, set(),
                             "internal fields leaked: {}".format(sorted(leaked)))
        _, _, single = self.get("/?rest_route=/weact/v1/animals")
        items = json.loads(single)["items"]
        if items:
            one, _ = self.get_json(
                "/?rest_route=/weact/v1/animals/" + items[0]["public_id"])
            leaked = all_keys(one) & FORBIDDEN_PUBLIC_KEYS
            self.assertEqual(leaked, set(),
                             "detail leaked: {}".format(sorted(leaked)))

    # -- write denial / validation / routing -----------------------------------

    def test_anonymous_manage_write_denied(self):
        status, _, _ = request(
            "POST", "/?rest_route=/weact/v1/manage/animals",
            body=b"{}", headers={"Content-Type": "application/json"},
            port=self.port)
        self.assertEqual(status, 401)

    def test_invalid_min_max_params_422(self):
        for path in ("/?rest_route=/weact/v1/animals&min_age=abc",
                     "/?rest_route=/weact/v1/animals&min_age=99&max_age=1"):
            status, _, body = self.get(path)
            self.assertEqual(status, 422,
                             "{} -> {} {}".format(path, status, body[:120]))

    def test_missing_view_404(self):
        status, _, _ = self.get("/?view=definitely-not-a-view")
        self.assertEqual(status, 404)

    # -- cache policy ------------------------------------------------------------

    def test_public_responses_no_store(self):
        for path in ("/", "/?view=adopt", "/?rest_route=/weact/v1/animals"):
            _, headers, _ = self.get(path)
            self.assertIn("no-store", headers.get("Cache-Control", ""),
                          "{} missing no-store Cache-Control".format(path))


if __name__ == "__main__":
    unittest.main(verbosity=2)
