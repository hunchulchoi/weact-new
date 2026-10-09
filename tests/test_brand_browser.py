"""Read-only browser identity checks against the running stage-backed site."""
import pathlib
import unittest
from playwright.sync_api import sync_playwright
from tests import test_public_browser

ROOT = pathlib.Path(__file__).resolve().parents[1]

class BrandBrowserTests(unittest.TestCase):
    def test_responsive_palette_and_favicon(self):
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                for width in (375, 1440):
                    context = browser.new_context(viewport={'width':width,'height':960})
                    context.route('**/*', test_public_browser.PublicBrowserTests._local_only)
                    page = context.new_page()
                    page.goto(f'http://localhost:{test_public_browser.nginx_port()}/', wait_until='networkidle')
                    self.assertEqual(page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()"), '#713b49')
                    self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), width)
                    href = page.locator('link[rel=icon]').get_attribute('href')
                    response = context.request.get(href)
                    self.assertEqual(response.status, 200)
                    self.assertIn('image/svg+xml', response.headers.get('content-type',''))
                    self.assertIn('#713b49', response.text())
                    # Trigger lazy card photographs before the full-page artifact.
                    for photo in page.locator('.animal-card img').all():
                        photo.scroll_into_view_if_needed()
                        photo.evaluate('(e) => e.decode()')
                        self.assertGreater(photo.evaluate('e => e.naturalWidth'), 0)
                    page.evaluate('window.scrollTo(0,0)')
                    page.screenshot(path=str(ROOT/'artifacts'/f'brand-{width}.png'), full_page=True)
                    context.close()
            finally:
                browser.close()

if __name__ == '__main__': unittest.main(verbosity=2)
