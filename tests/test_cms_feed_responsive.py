"""Offline browser geometry checks for real CMS feed markup and stylesheet."""
import pathlib
import unittest
from playwright.sync_api import sync_playwright
from tests import test_cms_theme
ROOT = pathlib.Path(__file__).resolve().parents[1]

class CmsFeedResponsiveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(channel='chrome', headless=True)
        cls.css = (ROOT/'wp-content/themes/weact/style.css').read_text()
        image = {'url':'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
                 'srcset':'', 'width':900, 'height':1200, 'alt':'Test image'}
        fixture = test_cms_theme.CmsThemeTests()
        cls.with_image = fixture.render_stories('feed', image=image)
        cls.without_image = fixture.render_stories('feed')
    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
    def page(self, width, markup):
        page = self.browser.new_page(viewport={'width':width,'height':1000})
        page.route('**/*', lambda r:r.abort())
        page.set_content('<style>'+self.css+'</style><main class="container">'+markup+'</main>')
        return page
    def test_mobile_image_above_copy(self):
        for width in [375,499,500]:
            with self.subTest(width=width):
                page = self.page(width,self.with_image)
                try:
                    image = page.locator('.cms-feed-image').bounding_box()
                    copy = page.locator('.cms-feed-copy').bounding_box()
                    self.assertGreaterEqual(copy['y'],image['y']+image['height'])
                    self.assertAlmostEqual(image['height'],220,delta=1)
                    self.assertAlmostEqual(copy['x'],image['x'],delta=1)
                finally:page.close()
    def test_tablet_and_desktop_image_beside_copy(self):
        self.assertIn('sizes="(max-width:500px) 92vw, 240px"',self.with_image)
        for width in [501,525,600,640,760,768,1024,1440]:
            with self.subTest(width=width):
                page = self.page(width,self.with_image)
                try:
                    image = page.locator('.cms-feed-image').bounding_box()
                    copy = page.locator('.cms-feed-copy').bounding_box()
                    self.assertGreaterEqual(copy['x'],image['x']+image['width'])
                    self.assertAlmostEqual(copy['y'],image['y'],delta=1)
                    self.assertAlmostEqual(image['height'],180,delta=1)
                    self.assertAlmostEqual(image['width'],240,delta=1)
                    self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                finally:page.close()
    def test_no_image_copy_uses_full_row(self):
        for width in [375,500,501,640,1440]:
            with self.subTest(width=width):
                page = self.page(width,self.without_image)
                try:
                    row = page.locator('.cms-feed .news-row').bounding_box()
                    copy = page.locator('.cms-feed-copy').bounding_box()
                    self.assertEqual(page.locator('.cms-feed-image').count(),0)
                    self.assertAlmostEqual(copy['width'],row['width'],delta=1)
                finally:page.close()
