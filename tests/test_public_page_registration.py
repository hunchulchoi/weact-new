from pathlib import Path
import unittest

class PublicPageRegistration(unittest.TestCase):
    def test_bootstrap_loads_and_registers_the_page_bridge(self):
        source = Path('wp-content/plugins/weact-core/weact-core.php').read_text()
        self.assertIn("'PublicPageBridge'", source)
        self.assertEqual(source.count('\\Weact\\PublicPageBridge::register();'), 1)

if __name__ == '__main__':
    unittest.main()
