"""Read-only browser identity checks against the running stage-backed site."""
import pathlib
import hashlib
from urllib.parse import urlsplit, parse_qs
import unittest
from playwright.sync_api import sync_playwright
from tests import test_public_browser

ROOT = pathlib.Path(__file__).resolve().parents[1]

class BrandBrowserTests(unittest.TestCase):
    def test_responsive_palette_and_favicon(self):
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                for width in (375, 768, 1440):
                    context = browser.new_context(viewport={'width':width,'height':960})
                    context.route('**/*', test_public_browser.PublicBrowserTests._local_only)
                    page = context.new_page()
                    page.goto(f'http://localhost:{test_public_browser.nginx_port()}/', wait_until='networkidle')
                    self.assertEqual(page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()"), '#086872')
                    self.assertEqual(page.locator('meta[name=theme-color]').get_attribute('content'), '#086872')
                    self.assertEqual(page.locator('body').evaluate('e => getComputedStyle(e).backgroundColor'), 'rgb(253, 253, 253)')
                    self.assertEqual(page.locator('.closing').evaluate('e => getComputedStyle(e).backgroundColor'), 'rgb(8, 104, 114)')
                    self.assertEqual(page.locator('.animal-section').evaluate('e => getComputedStyle(e).backgroundColor'), 'rgb(241, 246, 244)')
                    self.assertEqual(page.locator('.intro h2').evaluate('e => getComputedStyle(e).color'), 'rgb(8, 104, 114)')
                    # A green focus ring disappears against the green CTA section.
                    page.keyboard.press('Tab')
                    closing_cta = page.locator('.closing .button')
                    closing_cta.focus()
                    self.assertTrue(closing_cta.evaluate("e => e.matches(':focus-visible')"))
                    self.assertEqual(closing_cta.evaluate('e => getComputedStyle(e).outlineColor'), 'rgb(255, 255, 255)')
                    closing_cta.evaluate('e => e.blur()')
                    donate = page.locator('.nav-donate')
                    self.assertEqual(donate.evaluate('e => getComputedStyle(e).backgroundColor'), 'rgb(8, 104, 114)')
                    if width > 760:
                        donate.hover()
                        self.assertEqual(donate.evaluate('e => getComputedStyle(e).color'), 'rgb(255, 255, 255)')
                        page.mouse.move(0, 0)
                    self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), width)
                    for selector, filename in [('link[rel=stylesheet]', 'style.css'), ('script[src*="/site.js"]', 'assets/site.js')]:
                        resource = page.locator(selector)
                        url = resource.get_attribute('href' if filename == 'style.css' else 'src')
                        expected = hashlib.sha256((ROOT/'wp-content/themes/weact'/filename).read_bytes()).hexdigest()
                        self.assertEqual(parse_qs(urlsplit(url).query).get('v'), [expected])
                        fetched = context.request.get(url)
                        self.assertEqual(fetched.status, 200)
                        self.assertEqual(hashlib.sha256(fetched.body()).hexdigest(), expected)
                    href = page.locator('link[rel=icon]').get_attribute('href')
                    response = context.request.get(href)
                    self.assertEqual(response.status, 200)
                    self.assertTrue(href.endswith('/logo_favicon_32x32.ico'))
                    self.assertIn('image/x-icon', response.headers.get('content-type',''))
                    self.assertEqual(hashlib.sha256(response.body()).hexdigest(), '76b56e0fe2df905894c3f3c735b7fc3f2f96179c7995623d4c6f705f76afdb48')
                    logos = page.locator('a.brand img.brand-logo')
                    self.assertEqual(logos.count(), 2)
                    for logo in logos.all():
                        logo.evaluate('(e) => e.decode()')
                        self.assertTrue(logo.get_attribute('src').endswith('/logo_c.svg'))
                        self.assertEqual(logo.get_attribute('alt'), 'WEACT')
                        box = logo.bounding_box()
                        self.assertAlmostEqual(box['width']/box['height'], 149.24/80.8, places=2)
                        self.assertGreater(box['height'], 35)
                        self.assertEqual(logo.evaluate("e => getComputedStyle(e.parentElement, '::after').content"), 'none')
                    self.assertEqual(page.get_by_role('link', name='WEACT 홈', exact=True).count(), 2)
                    logo_response = context.request.get(logos.first.get_attribute('src'))
                    self.assertEqual(logo_response.status, 200)
                    self.assertEqual(hashlib.sha256(logo_response.body()).hexdigest(), 'c2cb8274fcadd332f69efc30f04e95f9a067260b199fea8ff5715c99c727383e')
                    # Trigger lazy card photographs before the full-page artifact.
                    for photo in page.locator('.animal-card img').all():
                        photo.scroll_into_view_if_needed()
                        photo.evaluate('(e) => e.decode()')
                        self.assertGreater(photo.evaluate('e => e.naturalWidth'), 0)
                    page.evaluate('window.scrollTo(0,0)')
                    page.screenshot(path=str(ROOT/'artifacts'/f'brand-{width}.png'), full_page=True)
                    page.goto(f'http://localhost:{test_public_browser.nginx_port()}/?view=adopt', wait_until='networkidle')
                    self.assertEqual(page.locator('.tab[aria-pressed=true]').evaluate('e => getComputedStyle(e).color'), 'rgb(8, 104, 114)')
                    self.assertEqual(page.locator('.filters').evaluate('e => getComputedStyle(e).backgroundColor'), 'rgb(241, 246, 244)')
                    self.assertEqual(page.locator('.filters input').first.evaluate('e => getComputedStyle(e).borderTopColor'), 'rgb(8, 104, 114)')
                    self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), width)
                    context.close()
            finally:
                browser.close()

if __name__ == '__main__': unittest.main(verbosity=2)
