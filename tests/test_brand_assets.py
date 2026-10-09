"""The chosen identity must be visible and the browser icon must resolve locally."""
import pathlib
import re
import unittest
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
THEME = ROOT / 'wp-content/themes/weact'

class BrandAssetsTests(unittest.TestCase):
    def test_warm_burgundy_palette(self):
        css = (THEME / 'style.css').read_text()
        self.assertIn('--brand:#713b49', css)
        self.assertNotIn('--green:', css)
        for old in ['#245541', '#20392f', '#497b50', '#183c2c']:
            self.assertNotIn(old, css)

    def test_accessible_brand_contrast(self):
        css = (THEME / 'style.css').read_text()
        hexcolor = re.search(r'--brand:(#[0-9a-f]{6})', css).group(1)
        channels = [int(hexcolor[i:i+2], 16)/255 for i in (1,3,5)]
        linear = [c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in channels]
        luminance = sum(c*w for c,w in zip(linear, (.2126,.7152,.0722)))
        self.assertGreaterEqual(1.05/(luminance+.05), 4.5)

    def test_svg_favicon_and_theme_link(self):
        icon = THEME / 'assets/favicon.svg'
        node = ET.parse(icon).getroot()
        self.assertEqual(node.attrib['viewBox'], '0 0 64 64')
        self.assertIn('#713b49', icon.read_text())
        self.assertIn('rel="icon"', (THEME / 'template.php').read_text())
        self.assertIn('/favicon.svg', (THEME / 'template.php').read_text())

if __name__ == '__main__':
    unittest.main(verbosity=2)
