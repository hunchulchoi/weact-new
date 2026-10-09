"""Search UI offline behavior contracts; no stage writes or credentials."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class SearchUiTests(unittest.TestCase):
    def test_offline_accessible_autocomplete(self):
        result = subprocess.run(
            ['node', str(ROOT / 'tests/search-ui.test.js')],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_loading_spinner_and_reduced_motion_styles(self):
        css = (ROOT / 'wp-content/themes/weact/assets/search.css').read_text()
        self.assertIn('[aria-busy="true"]', css)
        self.assertIn('@keyframes search-spin', css)
        self.assertIn('prefers-reduced-motion: reduce', css)
        self.assertIn('visibility:hidden', css)

    def test_responsive_search_styles(self):
        css = (ROOT / 'wp-content/themes/weact/assets/search.css').read_text()
        for selector in ['[data-cms-search]', '.search-popover', '.cms-search-results',
                         '.cms-search-card', '.cms-search-pagination', 'mark',
                         '@media (max-width: 760px)', 'top:100%', 'min-width:0']:
            self.assertIn(selector, css)
        self.assertIn('220px', css)
        self.assertIn('flex-basis:100%', css)


if __name__ == '__main__':
    unittest.main()
