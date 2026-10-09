"""The chosen identity must be visible and the browser icon must resolve locally."""
import pathlib
import hashlib
import json
import re
import unittest
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
THEME = ROOT / 'wp-content/themes/weact'

class BrandAssetsTests(unittest.TestCase):
    def test_official_weact_green_palette(self):
        css = (THEME / 'style.css').read_text()
        for token in ['--brand:#086872', '--brand-hover:#005b69', '--accent:#146d63',
                      '--paper:#fdfdfd', '--surface:#f1f6f4', '--brand-soft:#e5f1ee']:
            self.assertIn(token, css)
        for old in ['#713b49', '#542b36', '#f8f3ec', '#f0e8e3', '#eedcdf', '#dfa479',
                    '#e8ddd7', '#402c35', '#deced1', 'rgba(44,22,32', 'rgba(42,19,29']:
            self.assertNotIn(old, css)
        self.assertIn('name="theme-color" content="#086872"', (THEME / 'template.php').read_text())

    def test_accessible_brand_contrast(self):
        css = (THEME / 'style.css').read_text()
        hexcolor = re.search(r'--brand:(#[0-9a-f]{6})', css).group(1)
        channels = [int(hexcolor[i:i+2], 16)/255 for i in (1,3,5)]
        linear = [c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in channels]
        luminance = sum(c*w for c,w in zip(linear, (.2126,.7152,.0722)))
        self.assertGreaterEqual(1.05/(luminance+.05), 4.5)

    def test_original_official_assets_are_preserved(self):
        expected = {
            'logo_c.svg': 'c2cb8274fcadd332f69efc30f04e95f9a067260b199fea8ff5715c99c727383e',
            'logo_favicon_32x32.ico': '76b56e0fe2df905894c3f3c735b7fc3f2f96179c7995623d4c6f705f76afdb48',
        }
        sources = json.loads((THEME / 'assets/brand-sources.json').read_text())
        for name, digest in expected.items():
            data = (THEME / 'assets' / name).read_bytes()
            self.assertEqual(hashlib.sha256(data).hexdigest(), digest)
            self.assertEqual(sources[name]['sha256'], digest)
            self.assertEqual(sources[name]['source_url'], f'https://weactkorea.org/base/img/{name}')
        node = ET.parse(THEME / 'assets/logo_c.svg').getroot()
        self.assertEqual(node.attrib['viewBox'], '0 0 149.24 80.8')
        self.assertEqual((THEME / 'assets/logo_favicon_32x32.ico').read_bytes()[:4], b'\x00\x00\x01\x00')

    def test_header_footer_and_favicon_use_original_assets(self):
        template = (THEME / 'template.php').read_text()
        self.assertEqual(template.count('/logo_c.svg'), 2)
        self.assertEqual(template.count('class="brand-logo"'), 2)
        self.assertIn('type="image/x-icon"', template)
        self.assertIn('/logo_favicon_32x32.ico', template)
        self.assertNotIn('/favicon.svg', template)
        self.assertFalse((THEME / 'assets/favicon.svg').exists())
        self.assertNotIn('.brand:after', (THEME / 'style.css').read_text())

if __name__ == '__main__':
    unittest.main(verbosity=2)
