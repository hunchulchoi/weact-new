"""Release wiring checks for the native public rich-page parser."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class PublicRichPageBootstrapTests(unittest.TestCase):
    def test_parser_is_loaded_before_public_page_bridge(self):
        bootstrap = (ROOT / "wp-content/plugins/weact-core/weact-core.php").read_text()
        classes = re.search(r"foreach \(\[(.*?)\] as \$class\)", bootstrap)
        self.assertIsNotNone(classes)
        names = re.findall(r"'([A-Za-z]+)'", classes.group(1))
        self.assertEqual(names.count("PublicRichBodyParser"), 1)
        self.assertLess(names.index("PublicRichBodyParser"), names.index("PublicPageBridge"))
        self.assertIn("\\Weact\\PublicPageBridge::register();", bootstrap)


if __name__ == "__main__":
    unittest.main()
