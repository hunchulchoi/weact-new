"""Offline client-only native editor presentation and toolbar readiness fences."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class ClientEditorChromeTests(unittest.TestCase):
    def test_native_php_scope_and_settings(self):
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/client-editor-chrome.php'], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Client editor chrome assertions passed:', result.stdout)

    def test_native_javascript_api_and_ready_scoped_css(self):
        result = subprocess.run(['node', 'tests/js/client-editor-chrome.cjs'], cwd=ROOT,
            capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Client editor chrome JS assertions passed', result.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
