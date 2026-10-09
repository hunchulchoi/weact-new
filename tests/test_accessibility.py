"""WK158999-12: axe-core WCAG 2A/AA + 2.1 A/AA on stage (owned fixtures for content reviews).

Playwright + system Chrome. Injects pinned local axe.min.js (npm primary,
sha256-verified cache) — no runtime CDN, no app-bundle changes.
External non-localhost requests aborted (fonts/CDN stay blocked).
Secrets / .env values / credentials / HAR / screenshots / video never printed
or captured. Admin login uses WP_ADMIN_* from .env.runtime without echo;
HTTP/Playwright errors re-raised as generic AssertionError from None.
Base host is localhost only (no 127.0.0.1).
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import os
import re
import subprocess
import uuid
from contextlib import contextmanager
import sys
import unittest
import urllib.parse

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".env.runtime"
FETCH = ROOT / "scripts" / "accessibility" / "fetch_axe.py"
PROVENANCE = ROOT / "scripts" / "accessibility" / "PROVENANCE.json"
LOADING = "불러오고"
ADMIN_PAGE = "weact-animals"  # WP menu slug (admin list + form)
VIEWPORTS = (
    {"width": 375, "height": 812},
    {"width": 768, "height": 1024},
    {"width": 1440, "height": 900},
)
AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
BAD_IMPACTS = ("critical", "serious")



@contextmanager
def a11y_review_fixture():
    """Create an owned review pair using the existing gated stage helper.

    The helper verifies staging, the weactnew_ prefix, the run UUID, content
    author/slug ownership, and the animal UUID/name/slug during FK cleanup.
    Existing hidden fixtures and imported source records are never modified.
    """
    if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1' or not RUNTIME.is_file():
        raise unittest.SkipTest('Accessibility review requires explicit stage fixture opt-in')
    run_id = str(uuid.uuid4())
    base = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
            'run', '--rm', '-T', '--no-deps', '-v', f'{ROOT}:/workspace:ro',
            '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_TEST_RUN_ID=' + run_id]

    def invoke(mode, animal=None):
        command = base + ['-e', 'WEACT_TEST_MODE=' + mode]
        if animal:
            command += ['-e', 'WEACT_TEST_UUID=' + animal]
        command += ['wpcli', 'eval-file', '/workspace/tests/php/public-contents-integration.php']
        try:
            result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Accessibility fixture ' + mode + ' failed') from None
        if result.returncode != 0:
            raise AssertionError('Accessibility fixture ' + mode + ' failed') from None
        return result.stdout

    output = invoke('setup')
    marker = r'(?m)^WEACT_TEST_(ANIMAL|CONTENT)=([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$'
    identities = dict(re.findall(marker, output))
    animal = identities.get('ANIMAL')
    try:
        if not animal or not identities.get('CONTENT'):
            raise AssertionError('Accessibility fixture identity missing')
        yield identities
    finally:
        # A valid animal marker also permits cleanup after an incomplete
        # content marker. Never guess an animal UUID from old static fixtures.
        if animal:
            cleanup = invoke('cleanup', animal)
            if 'public-contents cleanup done' not in cleanup:
                raise AssertionError('Accessibility fixture cleanup failed')


def a11y_parse_runtime(*keys: str) -> dict[str, str]:
    """Read selected .env.runtime keys. Never log values."""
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


def a11y_base_url() -> str:
    settings = a11y_parse_runtime("WEBPORT")
    return "http://localhost:" + settings["WEBPORT"]


def a11y_ensure_axe() -> pathlib.Path:
    if not FETCH.is_file() or not PROVENANCE.is_file():
        raise unittest.SkipTest("missing scripts/accessibility pin helpers")
    sys.path.insert(0, str(FETCH.parent))
    import fetch_axe  # type: ignore

    return fetch_axe.ensure_axe()


def a11y_local_only(route) -> None:
    host = urllib.parse.urlparse(route.request.url).hostname
    if host == "localhost":
        route.continue_()
    else:
        route.abort()


def a11y_format_violations(violations: list[dict]) -> str:
    lines = []
    for v in violations:
        impact = v.get("impact")
        if impact not in BAD_IMPACTS:
            continue
        nodes = []
        for node in v.get("nodes") or []:
            targets = ",".join(node.get("target") or [])
            ratios = []
            for check in (node.get("any") or []) + (node.get("all") or []):
                data = check.get("data") or {}
                if isinstance(data, dict) and "contrastRatio" in data:
                    ratios.append(
                        "ratio={}/fg={}/bg={}".format(
                            data.get("contrastRatio"),
                            data.get("fgColor"),
                            data.get("bgColor"),
                        )
                    )
            nodes.append("{} [{}]".format(targets, ";".join(ratios) if ratios else "n/a"))
            if len(nodes) >= 5:
                break
        lines.append(
            "{id} impact={impact} help={help} nodes={nodes}".format(
                id=v.get("id"),
                impact=impact,
                help=v.get("help"),
                nodes=" | ".join(nodes) or "(none)",
            )
        )
    return "\n".join(lines) if lines else "(no serious/critical)"


def a11y_run_axe(page, axe_path: pathlib.Path, context_selector: str | None = None) -> dict:
    """Run axe on document or a scoped root (admin: #weact-admin, not WP chrome)."""
    page.add_script_tag(path=str(axe_path))
    return page.evaluate(
        """async ({ tags, contextSelector }) => {
            if (typeof axe === 'undefined') {
                return {error: 'axe missing after inject'};
            }
            let context = document;
            if (contextSelector) {
                const root = document.querySelector(contextSelector);
                if (!root) {
                    return {error: 'axe context missing'};
                }
                context = root;
            }
            const result = await axe.run(context, {
                runOnly: { type: 'tag', values: tags }
            });
            const bad = (result.violations || []).filter(
                v => v.impact === 'critical' || v.impact === 'serious'
            );
            return {
                violations: bad,
                counts: {
                    critical: bad.filter(v => v.impact === 'critical').length,
                    serious: bad.filter(v => v.impact === 'serious').length,
                    total_tagged: (result.violations || []).length
                }
            };
        }""",
        {"tags": AXE_TAGS, "contextSelector": context_selector},
    )


def a11y_assert_clean(test: unittest.TestCase, result: dict, label: str) -> None:
    test.assertNotIn("error", result, result.get("error"))
    counts = result.get("counts") or {}
    critical = int(counts.get("critical") or 0)
    serious = int(counts.get("serious") or 0)
    report = a11y_format_violations(result.get("violations") or [])
    test.assertEqual(
        critical + serious,
        0,
        "{} vp={} critical={} serious={}\n{}".format(
            label,
            result.get("viewport"),
            critical,
            serious,
            report,
        ),
    )


def a11y_wp_login(context, base: str, user: str, password: str) -> None:
    """Cookie login via APIRequestContext. Never include credentials in errors."""
    redirect = base + "/wp-admin/admin.php?page=" + ADMIN_PAGE
    try:
        warm = context.request.get(base + "/wp-login.php")
        if warm.status >= 400:
            raise AssertionError("admin login page unavailable")
        posted = context.request.post(
            base + "/wp-login.php",
            form={
                "log": user,
                "pwd": password,
                "wp-submit": "Log In",
                "redirect_to": redirect,
                "testcookie": "1",
            },
        )
        if posted.status >= 400:
            raise AssertionError("admin login rejected")
        check = context.request.get(redirect)
        final = check.url or ""
        if check.status >= 400 or "wp-login.php" in final:
            raise AssertionError("admin session not established")
    except AssertionError:
        raise
    except Exception:
        raise AssertionError("admin login failed") from None


class AccessibilityPublicTests(unittest.TestCase):
    """Public home / adopt list / detail × 375/768/1440."""

    @classmethod
    def setUpClass(cls):
        cls.axe_path = a11y_ensure_axe()
        cls.base = a11y_base_url()
        cls.home = cls.base + "/"
        cls.adopt = cls.base + "/?view=adopt"
        cls._pw = sync_playwright().start()
        cls.browser = cls._pw.chromium.launch(channel="chrome", headless=True)
        try:
            with cls.browser.new_context() as ctx:
                ctx.route("**/*", a11y_local_only)
                resp = ctx.request.get(
                    cls.base + "/?rest_route=/weact/v1/animals&tab=available&limit=1"
                )
                if resp.status != 200:
                    raise unittest.SkipTest("public animals API unavailable")
                items = resp.json().get("items") or []
                if not items:
                    raise unittest.SkipTest("no public animals for detail scan")
                cls.detail = cls.base + "/?animal=" + items[0]["public_id"]
        except unittest.SkipTest:
            cls.browser.close()
            cls._pw.stop()
            raise

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls._pw.stop()

    def a11y_scan_public(self, url: str, viewport: dict, wait_list: bool = False, expected_selector: str | None = None) -> dict:
        ctx = self.browser.new_context(viewport=viewport)
        ctx.route("**/*", a11y_local_only)
        page = ctx.new_page()
        try:
            response = page.goto(url, wait_until="domcontentloaded", timeout=30000)
            self.assertIsNotNone(response)
            self.assertEqual(response.status, 200, 'Public accessibility page unavailable')
            if expected_selector:
                self.assertEqual(page.locator(expected_selector).count(), 1)
            if wait_list:
                page.wait_for_function(
                    "() => { const s = document.querySelector('#list-status');"
                    " return s && !s.textContent.includes('%s'); }" % LOADING,
                    timeout=20000,
                )
            else:
                page.wait_for_timeout(500)
            result = a11y_run_axe(page, self.axe_path)
            result["viewport"] = viewport
            return result
        finally:
            ctx.close()

    def test_provenance_pin_matches_cache(self):
        meta = json.loads(PROVENANCE.read_text(encoding="utf-8"))
        self.assertEqual(meta["package"], "axe-core")
        self.assertEqual(meta["version"], "4.14.0")
        digest = hashlib.sha256(self.axe_path.read_bytes()).hexdigest()
        self.assertEqual(digest, meta["axe_min_js_sha256"])

    def test_home_no_serious_critical(self):
        for vp in VIEWPORTS:
            with self.subTest(viewport=vp["width"]):
                result = self.a11y_scan_public(self.home, vp)
                a11y_assert_clean(self, result, "home")

    def test_adopt_list_no_serious_critical(self):
        for vp in VIEWPORTS:
            with self.subTest(viewport=vp["width"]):
                result = self.a11y_scan_public(self.adopt, vp, wait_list=True)
                a11y_assert_clean(self, result, "adopt")

    def test_detail_no_serious_critical(self):
        for vp in VIEWPORTS:
            with self.subTest(viewport=vp["width"]):
                result = self.a11y_scan_public(self.detail, vp)
                a11y_assert_clean(self, result, "detail")

    def test_content_and_linked_review_no_serious_critical(self):
        with a11y_review_fixture() as rows:
            urls = {
                'content': self.base + '/?content=' + rows['CONTENT'],
                'linked-review': self.base + '/?animal=' + rows['ANIMAL'],
            }
            for label, url in urls.items():
                for vp in VIEWPORTS:
                    with self.subTest(page=label, viewport=vp['width']):
                        result = self.a11y_scan_public(url, vp, expected_selector='.content-body' if label == 'content' else '.related-contents')
                        a11y_assert_clean(self, result, label)


def a11y_observe_collapse_button(page) -> dict:
    """Readonly DOM observation for WP #collapse-button (no secrets)."""
    return page.evaluate(
        """() => {
            const el = document.querySelector('#collapse-button');
            if (!el) { return {present: false}; }
            const label = el.querySelector('.collapse-button-label');
            const visibleText = ((label && label.innerText) || el.innerText || '').trim();
            const ariaLabel = el.getAttribute('aria-label');
            return {
                present: true,
                tag: el.tagName,
                outerHTML: el.outerHTML.slice(0, 2000),
                visibleText: visibleText,
                textContent: (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 500),
                ariaLabel: ariaLabel,
                ariaExpanded: el.getAttribute('aria-expanded'),
                title: el.getAttribute('title'),
                role: el.getAttribute('role'),
                accessibleNameApprox: ariaLabel || el.getAttribute('title') || visibleText,
                nameMatchesVisible: !!ariaLabel && ariaLabel === visibleText
            };
        }"""
    )


def a11y_assert_collapse_name_match(test: unittest.TestCase, page, phase: str) -> dict:
    obs = a11y_observe_collapse_button(page)
    test.assertTrue(obs.get("present"), phase + ": #collapse-button missing")
    test.assertTrue(
        obs.get("nameMatchesVisible"),
        "{}: visibleText={!r} aria-label={!r}".format(
            phase, obs.get("visibleText"), obs.get("ariaLabel")
        ),
    )
    return obs


def a11y_toggle_collapse(page) -> str:
    """Click menu collapse control; return new aria-expanded (readonly UI)."""
    button = page.locator("#collapse-button")
    before = button.get_attribute("aria-expanded")
    button.click()
    page.wait_for_function(
        "(prev) => {\n"
        "  const el = document.querySelector('#collapse-button');\n"
        "  return el && el.getAttribute('aria-expanded') !== prev;\n"
        "}",
        arg=before,
        timeout=5000,
    )
    return button.get_attribute("aria-expanded") or ""


class AccessibilityAdminTests(unittest.TestCase):
    """Readonly admin axe. Product scope vs full-document audit. No writes."""

    @classmethod
    def setUpClass(cls):
        cls.axe_path = a11y_ensure_axe()
        cls.base = a11y_base_url()
        creds = a11y_parse_runtime("WP_ADMIN_USER", "WP_ADMIN_PASSWORD")
        cls._admin_user = creds["WP_ADMIN_USER"]
        cls._admin_password = creds["WP_ADMIN_PASSWORD"]
        cls._pw = sync_playwright().start()
        cls.browser = cls._pw.chromium.launch(channel="chrome", headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls._pw.stop()
        cls._admin_user = ""
        cls._admin_password = ""

    def a11y_open_admin_list(self, ctx):
        a11y_wp_login(ctx, self.base, self._admin_user, self._admin_password)
        page = ctx.new_page()
        list_url = self.base + "/wp-admin/admin.php?page=" + ADMIN_PAGE
        page.goto(list_url, wait_until="domcontentloaded", timeout=30000)
        page.locator("#weact-admin:not([aria-busy])").wait_for(timeout=30000)
        return page

    def test_admin_product_scope_no_serious_critical(self):
        """Gate: #weact-admin only (list + new form click)."""
        ctx = self.browser.new_context(viewport={"width": 1440, "height": 900})
        ctx.route("**/*", a11y_local_only)
        try:
            page = self.a11y_open_admin_list(ctx)
            try:
                list_result = a11y_run_axe(page, self.axe_path, "#weact-admin")
                list_result["viewport"] = {"width": 1440, "height": 900}
                a11y_assert_clean(self, list_result, "admin-product-list")

                page.get_by_role("button", name="새 개체 등록", exact=True).click()
                page.locator("#weact-name").wait_for(timeout=15000)
                form_result = a11y_run_axe(page, self.axe_path, "#weact-admin")
                form_result["viewport"] = {"width": 1440, "height": 900}
                a11y_assert_clean(self, form_result, "admin-product-new-form")
            finally:
                page.close()
        except AssertionError:
            raise
        except Exception:
            raise AssertionError("admin product-scope flow failed") from None
        finally:
            ctx.close()

    def test_admin_full_document_no_serious_critical(self):
        """Full wp-admin document audit (includes WP chrome). Failures → root."""
        ctx = self.browser.new_context(viewport={"width": 1440, "height": 900})
        ctx.route("**/*", a11y_local_only)
        try:
            page = self.a11y_open_admin_list(ctx)
            try:
                obs = a11y_assert_collapse_name_match(self, page, "initial")
                print(
                    "A11Y_COLLAPSE_OBS "
                    + json.dumps(obs, ensure_ascii=False, separators=(",", ":"))
                )
                full = a11y_run_axe(page, self.axe_path, None)
                full["viewport"] = {"width": 1440, "height": 900}
                a11y_assert_clean(self, full, "admin-full-document")
            finally:
                page.close()
        except AssertionError:
            raise
        except Exception:
            raise AssertionError("admin full-document flow failed") from None
        finally:
            ctx.close()

    def test_admin_collapse_toggle_keeps_name_match(self):
        """Readonly collapse/expand: visible label stays synced to aria-label + axe clean."""
        ctx = self.browser.new_context(viewport={"width": 1440, "height": 900})
        ctx.route("**/*", a11y_local_only)
        try:
            page = self.a11y_open_admin_list(ctx)
            try:
                a11y_assert_collapse_name_match(self, page, "before-toggle")
                expanded_after_first = a11y_toggle_collapse(page)
                obs_mid = a11y_assert_collapse_name_match(self, page, "after-first-toggle")
                print(
                    "A11Y_COLLAPSE_TOGGLE_1 expanded="
                    + expanded_after_first
                    + " "
                    + json.dumps(obs_mid, ensure_ascii=False, separators=(",", ":"))
                )
                mid = a11y_run_axe(page, self.axe_path, None)
                mid["viewport"] = {"width": 1440, "height": 900}
                a11y_assert_clean(self, mid, "admin-full-after-collapse-toggle")

                expanded_after_second = a11y_toggle_collapse(page)
                obs_end = a11y_assert_collapse_name_match(self, page, "after-second-toggle")
                print(
                    "A11Y_COLLAPSE_TOGGLE_2 expanded="
                    + expanded_after_second
                    + " "
                    + json.dumps(obs_end, ensure_ascii=False, separators=(",", ":"))
                )
                end = a11y_run_axe(page, self.axe_path, None)
                end["viewport"] = {"width": 1440, "height": 900}
                a11y_assert_clean(self, end, "admin-full-after-expand-toggle")
                self.assertNotEqual(
                    expanded_after_first,
                    expanded_after_second,
                    "collapse toggle did not flip aria-expanded",
                )
            finally:
                page.close()
        except AssertionError:
            raise
        except Exception:
            raise AssertionError("admin collapse toggle flow failed") from None
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
