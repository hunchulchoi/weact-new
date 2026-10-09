"""Client-only native Gutenberg settings and safe editing controls, offline."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class CmsSimpleEditorTests(unittest.TestCase):
    def test_scoped_native_settings_and_context(self):
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', IMAGE, '/app/tests/php/cms-simple-editor.php'], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('CMS simple editor assertions passed:', result.stdout)

    def test_safe_controls_preserve_native_block_storage(self):
        result = subprocess.run(['node', str(ROOT / 'tests/cms-simple-editor.test.js')], capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_client_scoped_accessible_styles(self):
        css = (ROOT / 'wp-content/plugins/weact-core/assets/cms-simple-editor.css').read_text()
        for token in ['.weact-simple-editor', '.weact-editor-workspace', ':focus-visible', '@media', 'prefers-reduced-motion']:
            self.assertIn(token, css)
        self.assertNotIn('display:none !important', css)


if __name__ == '__main__': unittest.main(verbosity=2)
