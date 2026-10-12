"""Offline client menu/grid contracts, without account or database changes."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class ClientWorkspaceTests(unittest.TestCase):
    def test_actual_tanstack_state_and_permission_contracts(self):
        result = subprocess.run(['node', str(ROOT / 'tests/client-workspace.test.js')],
                                capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_workspace_markup_and_local_asset_registration(self):
        source = (ROOT / 'wp-content/plugins/weact-core/src/ClientWorkspace.php').read_text()
        for marker in ['weact-workspace', 'wp_create_nonce', 'rest_url', 'esc_attr',
                       'client-workspace.js', 'client-workspace.css', 'tanstack-table-core.js',
                       'cw-resource-nav', 'cw-dashboard', 'cw-table', 'cw-message',
                       'cw-filter', 'cw-prev', 'cw-next', 'cw-placement']:
            self.assertIn(marker, source)
        self.assertNotIn('add_role', source)
        self.assertNotIn('wp_insert_post', source)
        self.assertNotIn('https://cdn', source)
        css = (ROOT / 'wp-content/plugins/weact-core/assets/client-workspace.css').read_text()
        self.assertIn('@media (max-width:760px)', css)
        self.assertIn('min-width:0', css)
        self.assertIn('#weact-workspace', css)


if __name__ == '__main__':
    unittest.main()
